import { prismaClient, Prisma } from "@repo/db/db";
import type { ServerMessage } from "@repo/common";
import { pub, recordingKey } from "./bus";

export const MAX_RECORDING_MS = 2 * 60 * 60 * 1000;

export interface ActiveRecording {
  id: string;
  startedAt: number;
}

/** Local view of which rooms are recording. `null` = known not recording. */
const active = new Map<string, ActiveRecording | null>();
let buffer: Prisma.RecordingEventCreateManyInput[] = [];

export async function getActive(roomId: string): Promise<ActiveRecording | null> {
  if (active.has(roomId)) return active.get(roomId)!;
  let rec: ActiveRecording | null = null;
  if (pub.isReady) {
    const raw = await pub.get(recordingKey(roomId));
    if (raw) rec = JSON.parse(raw) as ActiveRecording;
  } else {
    const row = await prismaClient.recording.findFirst({
      where: { roomId, endedAt: null },
      orderBy: { startedAt: "desc" },
      select: { id: true, startedAt: true },
    });
    if (row) rec = { id: row.id, startedAt: row.startedAt.getTime() };
  }
  active.set(roomId, rec);
  return rec;
}

/** Keeps the local cache in step with recording:* events seen on the bus. */
export function observe(roomId: string, msg: ServerMessage) {
  if (msg.type === "recording:started") active.set(roomId, { id: msg.id, startedAt: msg.startedAt });
  else if (msg.type === "recording:stopped") active.set(roomId, null);
}

export function forgetRoom(roomId: string) {
  active.delete(roomId);
}

export async function start(roomId: string, userId: string): Promise<ActiveRecording | null> {
  if (await getActive(roomId)) return null;
  const elements = await prismaClient.element.findMany({
    where: { roomId },
    orderBy: [{ zIndex: "asc" }, { updatedAt: "asc" }],
    select: { id: true, type: true, data: true, zIndex: true },
  });
  const rec = await prismaClient.recording.create({
    data: {
      roomId,
      createdBy: userId,
      name: `Recording ${new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`,
      snapshot: elements as unknown as Prisma.InputJsonValue,
    },
    select: { id: true, startedAt: true },
  });
  const value: ActiveRecording = { id: rec.id, startedAt: rec.startedAt.getTime() };
  if (pub.isReady) {
    const ok = await pub.set(recordingKey(roomId), JSON.stringify(value), { NX: true, PX: MAX_RECORDING_MS });
    if (ok !== "OK") {
      // Another instance won the race.
      await prismaClient.recording.delete({ where: { id: rec.id } });
      return null;
    }
  }
  active.set(roomId, value);
  return value;
}

export async function stop(roomId: string): Promise<ActiveRecording | null> {
  const rec = await getActive(roomId);
  if (!rec) return null;
  active.set(roomId, null);
  if (pub.isReady) await pub.del(recordingKey(roomId));
  await flush();
  const durationMs = Math.min(Date.now() - rec.startedAt, MAX_RECORDING_MS);
  await prismaClient.recording.updateMany({
    where: { id: rec.id, endedAt: null },
    data: { endedAt: new Date(), durationMs },
  });
  return rec;
}

/** Queue a board event for the room's active recording, if any. Returns true if the recording timed out. */
export async function capture(roomId: string, msg: ServerMessage): Promise<boolean> {
  const rec = await getActive(roomId);
  if (!rec) return false;
  const t = Date.now() - rec.startedAt;
  if (t > MAX_RECORDING_MS) return true;
  buffer.push({ recordingId: rec.id, t, payload: msg as unknown as Prisma.InputJsonValue });
  if (buffer.length >= 200) await flush();
  return false;
}

export async function flush() {
  if (buffer.length === 0) return;
  const batch = buffer;
  buffer = [];
  try {
    await prismaClient.recordingEvent.createMany({ data: batch });
  } catch (err) {
    // The recording may have been deleted meanwhile; drop the batch.
    console.error("Failed to store recording events:", (err as Error).message);
  }
}

setInterval(() => void flush(), 1000).unref();
