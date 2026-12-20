import {
  canEdit,
  LIMITS,
  sanitizeElementData,
  type BoardElement,
  type ClientMessage,
  type PresenceUser,
  type Role,
  type RtcPeerState,
} from "@repo/common";
import { prismaClient, Prisma } from "@repo/db/db";
import {
  broadcast,
  hashAll,
  hashDel,
  hashPut,
  presenceKey,
  rtcKey,
  unwatchRoom,
  watchRoom,
} from "./bus";
import * as recording from "./recording";
import { send, type Conn } from "./types";

const MAX_CALL_SIZE = 6;
const CURSOR_INTERVAL_MS = 40;
const TYPING_INTERVAL_MS = 1500;

/** Local sockets per room. */
export const roomConns = new Map<string, Set<Conn>>();

const presenceOf = (conn: Conn, role: Role): PresenceUser => ({
  connId: conn.id,
  userId: conn.userId,
  username: conn.username,
  color: conn.color,
  role,
});

const rtcOf = (conn: Conn, state: Partial<RtcPeerState> = {}): RtcPeerState => ({
  connId: conn.id,
  userId: conn.userId,
  username: conn.username,
  audio: true,
  video: true,
  screen: false,
  ...state,
});

function err(conn: Conn, code: string, message: string) {
  send(conn, { type: "error", code, message });
}

/** Role for a room this socket has joined, or null (and an error sent) if it has not. */
function roleIn(conn: Conn, roomId: string): Role | null {
  const role = conn.rooms.get(roomId);
  if (!role) {
    err(conn, "not_joined", "Join the room first");
    return null;
  }
  return role;
}

const lastTouch = new Map<string, number>();
/** Bumps the room's updatedAt (used to sort the dashboard), at most every 15 s. */
function touchRoom(roomId: string) {
  const now = Date.now();
  if (now - (lastTouch.get(roomId) ?? 0) < 15_000) return;
  lastTouch.set(roomId, now);
  prismaClient.room
    .update({ where: { id: roomId }, data: { updatedAt: new Date() } })
    .catch(() => {});
}

async function stopRecordingIfExpired(roomId: string, expired: boolean) {
  if (!expired) return;
  const rec = await recording.stop(roomId);
  if (rec) await broadcast(roomId, { type: "recording:stopped", roomId, id: rec.id });
}

export async function handleMessage(conn: Conn, msg: ClientMessage) {
  switch (msg.type) {
    case "ping":
      send(conn, { type: "pong" });
      return;

    case "join":
      return join(conn, msg.roomId);

    case "leave":
      return leaveRoom(conn, msg.roomId);

    case "element:upsert": {
      const role = roleIn(conn, msg.roomId);
      if (!role) return;
      if (!canEdit(role)) return err(conn, "forbidden", "You don't have drawing access in this room");
      const data = sanitizeElementData(msg.element.type, msg.element.data);
      if (!data) return err(conn, "invalid_element", "Element rejected");
      const exists = await prismaClient.element.findUnique({
        where: { roomId_id: { roomId: msg.roomId, id: msg.element.id } },
        select: { id: true },
      });
      if (!exists) {
        const count = await prismaClient.element.count({ where: { roomId: msg.roomId } });
        if (count >= LIMITS.maxElementsPerRoom) return err(conn, "limit", "This board is full");
      }
      const element: BoardElement = {
        id: msg.element.id,
        type: msg.element.type,
        data,
        zIndex: msg.element.zIndex ?? 0,
      };
      await prismaClient.element.upsert({
        where: { roomId_id: { roomId: msg.roomId, id: element.id } },
        create: {
          roomId: msg.roomId,
          id: element.id,
          type: element.type,
          data: data as Prisma.InputJsonValue,
          zIndex: element.zIndex,
          createdBy: conn.userId,
        },
        update: { type: element.type, data: data as Prisma.InputJsonValue, zIndex: element.zIndex },
      });
      const out = { type: "element:upsert" as const, roomId: msg.roomId, element, by: conn.id };
      await broadcast(msg.roomId, out, { except: conn.id });
      await stopRecordingIfExpired(msg.roomId, await recording.capture(msg.roomId, out));
      touchRoom(msg.roomId);
      return;
    }

    case "element:delete": {
      const role = roleIn(conn, msg.roomId);
      if (!role) return;
      if (!canEdit(role)) return err(conn, "forbidden", "You don't have drawing access in this room");
      await prismaClient.element.deleteMany({ where: { roomId: msg.roomId, id: { in: msg.ids } } });
      const out = { type: "element:delete" as const, roomId: msg.roomId, ids: msg.ids, by: conn.id };
      await broadcast(msg.roomId, out, { except: conn.id });
      await stopRecordingIfExpired(msg.roomId, await recording.capture(msg.roomId, out));
      touchRoom(msg.roomId);
      return;
    }

    case "board:clear": {
      const role = roleIn(conn, msg.roomId);
      if (!role) return;
      if (role !== "OWNER") return err(conn, "forbidden", "Only the owner can clear the board");
      await prismaClient.element.deleteMany({ where: { roomId: msg.roomId } });
      const out = { type: "board:clear" as const, roomId: msg.roomId, by: conn.id };
      await broadcast(msg.roomId, out, { except: conn.id });
      await stopRecordingIfExpired(msg.roomId, await recording.capture(msg.roomId, out));
      touchRoom(msg.roomId);
      return;
    }

    case "cursor": {
      if (!conn.rooms.has(msg.roomId)) return;
      const now = Date.now();
      if (now - conn.lastCursor < CURSOR_INTERVAL_MS) return;
      conn.lastCursor = now;
      const clamp = (v: number) => Math.max(-1e6, Math.min(1e6, v));
      await broadcast(
        msg.roomId,
        { type: "cursor", roomId: msg.roomId, connId: conn.id, x: clamp(msg.x), y: clamp(msg.y) },
        { except: conn.id },
      );
      return;
    }

    case "chat:send": {
      if (!roleIn(conn, msg.roomId)) return;
      // Anyone with the link can chat, so keep it to 5 messages per 5 seconds per socket.
      const now = Date.now();
      conn.chatTimes = conn.chatTimes.filter((t) => now - t < 5000);
      if (conn.chatTimes.length >= 5) return err(conn, "chat_rate_limited", "You're sending messages too fast");
      conn.chatTimes.push(now);
      const saved = await prismaClient.message.create({
        data: { roomId: msg.roomId, userId: conn.userId, content: msg.content },
        select: { id: true, content: true, createdAt: true },
      });
      await broadcast(msg.roomId, {
        type: "chat:message",
        roomId: msg.roomId,
        message: {
          id: saved.id,
          userId: conn.userId,
          username: conn.username,
          content: saved.content,
          createdAt: saved.createdAt.toISOString(),
        },
      });
      return;
    }

    case "chat:typing": {
      if (!conn.rooms.has(msg.roomId)) return;
      const now = Date.now();
      if (now - conn.lastTyping < TYPING_INTERVAL_MS) return;
      conn.lastTyping = now;
      await broadcast(
        msg.roomId,
        { type: "chat:typing", roomId: msg.roomId, userId: conn.userId, username: conn.username },
        { except: conn.id },
      );
      return;
    }

    case "rtc:join": {
      if (!roleIn(conn, msg.roomId)) return;
      if (conn.rtcRooms.has(msg.roomId)) return;
      const peers = (await hashAll<RtcPeerState>(rtcKey(msg.roomId))).filter((p) => p.connId !== conn.id);
      if (peers.length >= MAX_CALL_SIZE) return err(conn, "call_full", `Calls are limited to ${MAX_CALL_SIZE} people`);
      const me = rtcOf(conn);
      conn.rtcRooms.set(msg.roomId, me);
      await hashPut(rtcKey(msg.roomId), conn.id, me);
      send(conn, { type: "rtc:peers", roomId: msg.roomId, peers });
      await broadcast(msg.roomId, { type: "rtc:peer-joined", roomId: msg.roomId, peer: me }, { except: conn.id });
      return;
    }

    case "rtc:leave":
      return leaveCall(conn, msg.roomId);

    case "rtc:signal": {
      if (!conn.rtcRooms.has(msg.roomId)) return err(conn, "not_in_call", "Join the call first");
      const peers = await hashAll<RtcPeerState>(rtcKey(msg.roomId));
      // Only relay to someone who is actually in this room's call.
      if (!peers.some((p) => p.connId === msg.to)) return;
      await broadcast(
        msg.roomId,
        { type: "rtc:signal", roomId: msg.roomId, from: conn.id, signal: msg.signal },
        { to: msg.to },
      );
      return;
    }

    case "rtc:state": {
      if (!conn.rtcRooms.has(msg.roomId)) return;
      const peer = rtcOf(conn, { audio: msg.audio, video: msg.video, screen: msg.screen });
      conn.rtcRooms.set(msg.roomId, peer);
      await hashPut(rtcKey(msg.roomId), conn.id, peer);
      await broadcast(msg.roomId, { type: "rtc:state", roomId: msg.roomId, peer }, { except: conn.id });
      return;
    }

    case "recording:start": {
      const role = roleIn(conn, msg.roomId);
      if (!role) return;
      if (role !== "OWNER") return err(conn, "forbidden", "Only the owner can record");
      const rec = await recording.start(msg.roomId, conn.userId);
      if (!rec) return err(conn, "already_recording", "This room is already recording");
      await broadcast(msg.roomId, {
        type: "recording:started",
        roomId: msg.roomId,
        id: rec.id,
        startedAt: rec.startedAt,
      });
      return;
    }

    case "recording:stop": {
      const role = roleIn(conn, msg.roomId);
      if (!role) return;
      if (role !== "OWNER") return err(conn, "forbidden", "Only the owner can record");
      const rec = await recording.stop(msg.roomId);
      if (rec) await broadcast(msg.roomId, { type: "recording:stopped", roomId: msg.roomId, id: rec.id });
      return;
    }
  }
}

async function join(conn: Conn, roomId: string) {
  // Membership is created over HTTP (POST /rooms/:id/join); the socket only checks it.
  const member = await prismaClient.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId: conn.userId } },
    select: { role: true, room: { select: { name: true } } },
  });
  if (!member) return err(conn, "not_member", "You are not a member of this room");
  if (conn.rooms.size >= 10 && !conn.rooms.has(roomId)) return err(conn, "limit", "Too many rooms open");

  conn.rooms.set(roomId, member.role);
  let set = roomConns.get(roomId);
  if (!set) {
    set = new Set();
    roomConns.set(roomId, set);
  }
  set.add(conn);
  await watchRoom(roomId);

  const me = presenceOf(conn, member.role);
  await hashPut(presenceKey(roomId), conn.id, me);

  const [elements, presence, messages, rec] = await Promise.all([
    prismaClient.element.findMany({
      where: { roomId },
      orderBy: [{ zIndex: "asc" }, { updatedAt: "asc" }],
      select: { id: true, type: true, data: true, zIndex: true },
    }),
    hashAll<PresenceUser>(presenceKey(roomId)),
    prismaClient.message.findMany({
      where: { roomId },
      orderBy: { createdAt: "desc" },
      take: LIMITS.messagesOnJoin,
      select: { id: true, content: true, createdAt: true, user: { select: { id: true, username: true } } },
    }),
    recording.getActive(roomId),
  ]);

  // Without Redis, presence comes from local sockets.
  const people = presence.length
    ? presence
    : [...set].map((c) => presenceOf(c, c.rooms.get(roomId) ?? "VIEWER"));

  send(conn, {
    type: "joined",
    roomId,
    roomName: member.room.name,
    you: me,
    elements: elements as unknown as BoardElement[],
    presence: people.filter((p) => p.connId !== conn.id),
    messages: messages.reverse().map((m) => ({
      id: m.id,
      userId: m.user.id,
      username: m.user.username,
      content: m.content,
      createdAt: m.createdAt.toISOString(),
    })),
    recording: rec,
  });
  await broadcast(roomId, { type: "presence:join", roomId, user: me }, { except: conn.id });
}

async function leaveCall(conn: Conn, roomId: string) {
  if (!conn.rtcRooms.delete(roomId)) return;
  await hashDel(rtcKey(roomId), conn.id);
  await broadcast(roomId, { type: "rtc:peer-left", roomId, connId: conn.id }, { except: conn.id });
}

export async function leaveRoom(conn: Conn, roomId: string) {
  // Revoke access synchronously first, so no queued message slips through while we clean up.
  if (!conn.rooms.delete(roomId)) return;
  await leaveCall(conn, roomId);
  await hashDel(presenceKey(roomId), conn.id);
  await broadcast(roomId, { type: "presence:leave", roomId, connId: conn.id }, { except: conn.id });
  const set = roomConns.get(roomId);
  set?.delete(conn);
  if (set && set.size === 0) {
    roomConns.delete(roomId);
    recording.forgetRoom(roomId);
    await unwatchRoom(roomId);
  }
}

export async function disconnect(conn: Conn) {
  for (const roomId of [...conn.rooms.keys()]) {
    await leaveRoom(conn, roomId).catch((e) => console.error("leaveRoom failed:", e));
  }
}

/** Re-announce presence and call membership so Redis entries don't go stale. */
export async function refreshPresence(conn: Conn) {
  for (const [roomId, role] of conn.rooms) {
    await hashPut(presenceKey(roomId), conn.id, presenceOf(conn, role));
  }
  for (const [roomId, state] of conn.rtcRooms) {
    await hashPut(rtcKey(roomId), conn.id, state);
  }
}
