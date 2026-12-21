import { createServer, type IncomingMessage, type RequestListener } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import jwt from "jsonwebtoken";
import {
  ClientMessageSchema,
  colorFor,
  CONTROL_CHANNEL,
  LIMITS,
  type ControlEvent,
} from "@repo/common";
import { prismaClient } from "@repo/db/db";
import { allowedOrigins, env } from "./env";
import { claimTicket, connectBus, sub, type Envelope } from "./bus";
import { disconnect, handleMessage, leaveRoom, refreshPresence, roomConns } from "./handlers";
import * as recording from "./recording";
import { send, type Conn } from "./types";

const MAX_CONNS_PER_USER = 8;
const BUCKET_SIZE = 120; // messages
const REFILL_PER_SEC = 60;
const MAX_INVALID = 20;

const conns = new Set<Conn>();
const connsByUser = new Map<string, Set<Conn>>();

/* ---------------- Delivery of bus messages to local sockets ---------------- */

function deliver(roomId: string, envelope: Envelope) {
  recording.observe(roomId, envelope.msg);
  const set = roomConns.get(roomId);
  if (!set) return;
  const payload = JSON.stringify(envelope.msg);
  for (const conn of set) {
    if (envelope.to && conn.id !== envelope.to) continue;
    if (envelope.except && conn.id === envelope.except) continue;
    if (conn.ws.readyState === conn.ws.OPEN) conn.ws.send(payload);
  }
}

/** Membership changes made over HTTP arrive here. */
async function onControl(raw: string) {
  let event: ControlEvent;
  try {
    event = JSON.parse(raw) as ControlEvent;
  } catch {
    return;
  }
  const set = roomConns.get(event.roomId);
  if (!set) return;
  for (const conn of [...set]) {
    switch (event.kind) {
      case "role":
        if (conn.userId === event.userId) conn.rooms.set(event.roomId, event.role);
        send(conn, { type: "role:changed", roomId: event.roomId, userId: event.userId, role: event.role });
        break;
      case "removed":
        send(conn, { type: "member:removed", roomId: event.roomId, userId: event.userId });
        if (conn.userId === event.userId) await leaveRoom(conn, event.roomId);
        break;
      case "deleted":
        send(conn, { type: "room:deleted", roomId: event.roomId });
        await leaveRoom(conn, event.roomId);
        break;
      case "renamed":
        send(conn, { type: "room:renamed", roomId: event.roomId, name: event.name });
        break;
    }
  }
}

/* ---------------- Authentication of the upgrade request ---------------- */

async function authenticate(req: IncomingMessage): Promise<string | null> {
  const origin = req.headers.origin;
  // Browsers always send Origin; reject other sites (cross-site WebSocket hijacking).
  if (origin && !allowedOrigins.includes(origin)) return null;
  const url = new URL(req.url ?? "/", "http://localhost");
  const ticket = url.searchParams.get("ticket");
  if (!ticket || ticket.length > 2048) return null;
  try {
    const payload = jwt.verify(ticket, env.JWT_SECRET, {
      algorithms: ["HS256"],
      audience: "ws",
    }) as jwt.JwtPayload;
    if (typeof payload.sub !== "string" || typeof payload.jti !== "string") return null;
    if (!(await claimTicket(payload.jti))) return null;
    return payload.sub;
  } catch {
    return null;
  }
}

/* ---------------- Server ---------------- */

/** Plain HTTP requests go to `fallback` (the Express API when running combined), else get 426. */
let fallback: RequestListener | undefined;
const server = createServer((req, res) => {
  if (req.url === "/healthcheck") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, connections: conns.size }));
    return;
  }
  if (fallback) return fallback(req, res);
  res.writeHead(426).end();
});

const wss = new WebSocketServer({ noServer: true, maxPayload: LIMITS.wsMaxPayload });

server.on("upgrade", (req, socket, head) => {
  socket.on("error", () => socket.destroy());
  authenticate(req)
    .then(async (userId) => {
      if (!userId) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        return socket.destroy();
      }
      const existing = connsByUser.get(userId)?.size ?? 0;
      if (existing >= MAX_CONNS_PER_USER) {
        socket.write("HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n");
        return socket.destroy();
      }
      const user = await prismaClient.user.findUnique({ where: { id: userId }, select: { username: true } });
      if (!user) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        return socket.destroy();
      }
      wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, userId, user.username));
    })
    .catch((e) => {
      console.error("Upgrade failed:", e);
      socket.destroy();
    });
});

function takeToken(conn: Conn): boolean {
  const now = Date.now();
  conn.tokens = Math.min(BUCKET_SIZE, conn.tokens + ((now - conn.lastRefill) / 1000) * REFILL_PER_SEC);
  conn.lastRefill = now;
  if (conn.tokens < 1) return false;
  conn.tokens -= 1;
  return true;
}

function onConnection(ws: WebSocket, userId: string, username: string) {
  const conn: Conn = {
    id: randomUUID(),
    userId,
    username,
    color: colorFor(userId),
    ws,
    rooms: new Map(),
    rtcRooms: new Map(),
    alive: true,
    tokens: BUCKET_SIZE,
    lastRefill: Date.now(),
    lastCursor: 0,
    lastTyping: 0,
    chatTimes: [],
    invalid: 0,
  };
  conns.add(conn);
  let mine = connsByUser.get(userId);
  if (!mine) connsByUser.set(userId, (mine = new Set()));
  mine.add(conn);

  // Messages from one socket are handled strictly in order.
  let queue = Promise.resolve();

  ws.on("pong", () => (conn.alive = true));
  ws.on("message", (raw, isBinary) => {
    if (isBinary) return ws.close(1003, "Text only");
    if (!takeToken(conn)) {
      send(conn, { type: "error", code: "rate_limited", message: "Slow down" });
      return;
    }
    let parsed;
    try {
      parsed = ClientMessageSchema.safeParse(JSON.parse(raw.toString()));
    } catch {
      parsed = null;
    }
    if (!parsed?.success) {
      conn.invalid++;
      send(conn, { type: "error", code: "bad_message", message: "Invalid message" });
      if (conn.invalid > MAX_INVALID) ws.close(1008, "Too many invalid messages");
      return;
    }
    const msg = parsed.data;
    queue = queue
      .then(() => handleMessage(conn, msg))
      .catch((e) => {
        console.error(`Error handling ${msg.type}:`, e);
        send(conn, { type: "error", code: "server_error", message: "Something went wrong" });
      });
  });
  ws.on("close", () => {
    conns.delete(conn);
    mine!.delete(conn);
    if (mine!.size === 0) connsByUser.delete(userId);
    queue = queue.then(() => disconnect(conn)).catch((e) => console.error("Disconnect cleanup failed:", e));
  });
  ws.on("error", (e) => console.error("Socket error:", e.message));
}

// Drop dead sockets and keep presence entries fresh.
setInterval(() => {
  for (const conn of conns) {
    if (!conn.alive) {
      conn.ws.terminate();
      continue;
    }
    conn.alive = false;
    conn.ws.ping();
    refreshPresence(conn).catch(() => {});
  }
}, 30_000).unref();

process.on("unhandledRejection", (e) => console.error("Unhandled rejection:", e));
process.on("uncaughtException", (e) => console.error("Uncaught exception:", e));

async function shutdown() {
  await recording.flush();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

/** Connects the Redis bus, then listens. Pass an HTTP handler to serve it on the same port. */
export function start(httpHandler?: RequestListener) {
  fallback = httpHandler;
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("timed out connecting to Redis")), 5000).unref(),
  );
  Promise.race([connectBus(deliver), timeout])
    .then(() => sub.subscribe(CONTROL_CHANNEL, (raw) => void onControl(raw)))
    .catch((e) => console.error("Redis unavailable, running single-instance:", e.message))
    .finally(() => {
      server.listen(env.PORT, () =>
        console.log(`${httpHandler ? "API + WebSocket" : "WebSocket"} server listening on :${env.PORT}`),
      );
    });
}
