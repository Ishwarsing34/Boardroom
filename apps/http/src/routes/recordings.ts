import { Router } from "express";
import { IdSchema, RecordingNameSchema } from "@repo/common";
import { prismaClient } from "@repo/db/db";
import { requireAuth, type AuthedRequest } from "../lib/auth";
import { requireMember, requireOwner } from "../lib/access";
import { HttpError } from "../lib/errors";

export const recordingsRouter = Router();
recordingsRouter.use(requireAuth);

async function loadRecording(req: AuthedRequest) {
  const id = IdSchema.parse(req.params.id);
  const rec = await prismaClient.recording.findUnique({ where: { id }, select: { id: true, roomId: true } });
  if (!rec) throw new HttpError(404, "Recording not found", "not_found");
  return rec;
}

recordingsRouter.get("/:id", async (req: AuthedRequest, res) => {
  const rec = await loadRecording(req);
  await requireMember(rec.roomId, req.userId!);
  const full = await prismaClient.recording.findUnique({
    where: { id: rec.id },
    select: {
      id: true,
      roomId: true,
      name: true,
      startedAt: true,
      endedAt: true,
      durationMs: true,
      snapshot: true,
      room: { select: { name: true } },
      events: { orderBy: [{ t: "asc" }, { id: "asc" }], select: { t: true, payload: true } },
    },
  });
  res.json({ recording: full });
});

recordingsRouter.patch("/:id", async (req: AuthedRequest, res) => {
  const rec = await loadRecording(req);
  await requireOwner(rec.roomId, req.userId!);
  const { name } = RecordingNameSchema.parse(req.body);
  const updated = await prismaClient.recording.update({ where: { id: rec.id }, data: { name }, select: { id: true, name: true } });
  res.json({ recording: updated });
});

recordingsRouter.delete("/:id", async (req: AuthedRequest, res) => {
  const rec = await loadRecording(req);
  await requireOwner(rec.roomId, req.userId!);
  await prismaClient.recording.delete({ where: { id: rec.id } });
  res.json({ ok: true });
});
