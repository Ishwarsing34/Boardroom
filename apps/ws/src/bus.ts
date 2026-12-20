import { createClient, type RedisClientType } from "redis";
import { randomUUID } from "node:crypto";
import type { ServerMessage } from "@repo/common";
import { env } from "./env";

/** Identifies this process, so it can ignore its own echoes if needed. */
export const INSTANCE_ID = randomUUID();

const roomChannel = (roomId: string) => `cc:room:${roomId}`;

export interface Envelope {
  origin: string;
  msg: ServerMessage;
  /** Deliver to everyone in the room except this connection. */
  except?: string;
  /** Deliver only to this connection. */
  to?: string;
}

type Deliver = (roomId: string, env: Envelope) => void;

export const pub = createClient({ url: env.REDIS_URL }) as RedisClientType;
export const sub = pub.duplicate() as RedisClientType;
pub.on("error", (e) => console.error("Redis pub error:", e.message));
sub.on("error", (e) => console.error("Redis sub error:", e.message));

let deliver: Deliver = () => {};
const subscribed = new Set<string>();

export async function connectBus(onDeliver: Deliver) {
  deliver = onDeliver;
  await pub.connect();
  await sub.connect();
}

export const redisReady = () => pub.isReady && sub.isReady;

/** Start receiving a room's events (called when the first local socket joins). */
export async function watchRoom(roomId: string) {
  if (subscribed.has(roomId) || !sub.isReady) return;
  subscribed.add(roomId);
  await sub.subscribe(roomChannel(roomId), (raw) => {
    try {
      deliver(roomId, JSON.parse(raw) as Envelope);
    } catch (err) {
      console.error("Bad bus message:", err);
    }
  });
}

export async function unwatchRoom(roomId: string) {
  if (!subscribed.delete(roomId) || !sub.isReady) return;
  await sub.unsubscribe(roomChannel(roomId));
}

/** Send to every socket in the room, on every instance. Falls back to local delivery without Redis. */
export async function broadcast(roomId: string, msg: ServerMessage, opts: { except?: string; to?: string } = {}) {
  const envelope: Envelope = { origin: INSTANCE_ID, msg, ...opts };
  if (redisReady() && subscribed.has(roomId)) {
    await pub.publish(roomChannel(roomId), JSON.stringify(envelope));
  } else {
    deliver(roomId, envelope);
  }
}

/* -------- Shared room state in Redis hashes (presence, call members) -------- */

const STALE_MS = 90_000;

export async function hashPut(key: string, field: string, value: object) {
  if (!pub.isReady) return;
  await pub.hSet(key, field, JSON.stringify({ ...value, _seen: Date.now() }));
  await pub.expire(key, 24 * 3600);
}

export async function hashDel(key: string, field: string) {
  if (!pub.isReady) return;
  await pub.hDel(key, field);
}

export async function hashAll<T>(key: string): Promise<T[]> {
  if (!pub.isReady) return [];
  const all = await pub.hGetAll(key);
  const now = Date.now();
  const out: T[] = [];
  for (const [field, raw] of Object.entries(all)) {
    try {
      const { _seen, ...value } = JSON.parse(raw) as { _seen: number };
      if (now - _seen < STALE_MS) out.push(value as T);
      else await pub.hDel(key, field);
    } catch {
      await pub.hDel(key, field);
    }
  }
  return out;
}

export const presenceKey = (roomId: string) => `cc:presence:${roomId}`;
export const rtcKey = (roomId: string) => `cc:rtc:${roomId}`;
export const recordingKey = (roomId: string) => `cc:rec:${roomId}`;

/** Single-use check for WebSocket tickets. */
export async function claimTicket(jti: string): Promise<boolean> {
  if (pub.isReady) {
    const ok = await pub.set(`cc:ticket:${jti}`, "1", { NX: true, EX: 120 });
    return ok === "OK";
  }
  return localTickets.claim(jti);
}

const localTickets = {
  used: new Map<string, number>(),
  claim(jti: string) {
    const now = Date.now();
    for (const [k, t] of this.used) if (now - t > 120_000) this.used.delete(k);
    if (this.used.has(jti)) return false;
    this.used.set(jti, now);
    return true;
  },
};
