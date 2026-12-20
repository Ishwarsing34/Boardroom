import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { IdSchema, RoomNameSchema, SetRoleSchema, LIMITS } from "@repo/common";
import { prismaClient } from "@repo/db/db";
import { requireAuth, type AuthedRequest } from "../lib/auth";
import { requireMember, requireOwner } from "../lib/access";
import { HttpError } from "../lib/errors";
import { publishControl } from "../lib/redis";

export const roomsRouter = Router();
roomsRouter.use(requireAuth);

const roomId = (req: AuthedRequest) => IdSchema.parse(req.params.id);

/** Rooms the caller owns or has joined. */
roomsRouter.get("/", async (req: AuthedRequest, res) => {
  const memberships = await prismaClient.roomMember.findMany({
    where: { userId: req.userId! },
    orderBy: { room: { updatedAt: "desc" } },
    select: {
      role: true,
      room: {
        select: {
          id: true,
          name: true,
          createdAt: true,
          updatedAt: true,
          owner: { select: { id: true, username: true } },
          _count: { select: { members: true, elements: true, recordings: true } },
        },
      },
    },
  });
  res.json({
    rooms: memberships.map((m) => ({
      id: m.room.id,
      name: m.room.name,
      role: m.role,
      owner: m.room.owner,
      createdAt: m.room.createdAt,
      updatedAt: m.room.updatedAt,
      members: m.room._count.members,
      elements: m.room._count.elements,
      recordings: m.room._count.recordings,
    })),
  });
});

roomsRouter.post("/", async (req: AuthedRequest, res) => {
  const { name } = RoomNameSchema.parse(req.body);
  const count = await prismaClient.room.count({ where: { ownerId: req.userId! } });
  if (count >= 100) throw new HttpError(429, "Room limit reached", "limit");
  const room = await prismaClient.room.create({
    data: {
      id: randomUUID(),
      name,
      ownerId: req.userId!,
      members: { create: { userId: req.userId!, role: "OWNER" } },
    },
    select: { id: true, name: true, createdAt: true },
  });
  res.status(201).json({ room: { ...room, role: "OWNER" } });
});

/** Anyone with the link can join as a viewer. Owners grant drawing rights. */
roomsRouter.post("/:id/join", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  const room = await prismaClient.room.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!room) throw new HttpError(404, "Room not found", "not_found");
  const member = await prismaClient.roomMember.upsert({
    where: { roomId_userId: { roomId: id, userId: req.userId! } },
    create: { roomId: id, userId: req.userId!, role: "VIEWER" },
    update: {},
    select: { role: true },
  });
  res.json({ room: { ...room, role: member.role } });
});

roomsRouter.get("/:id", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  const role = await requireMember(id, req.userId!);
  const room = await prismaClient.room.findUnique({
    where: { id },
    select: { id: true, name: true, createdAt: true, owner: { select: { id: true, username: true } } },
  });
  res.json({ room: { ...room, role } });
});

roomsRouter.patch("/:id", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  await requireOwner(id, req.userId!);
  const { name } = RoomNameSchema.parse(req.body);
  const room = await prismaClient.room.update({ where: { id }, data: { name }, select: { id: true, name: true } });
  await publishControl({ kind: "renamed", roomId: id, name });
  res.json({ room });
});

roomsRouter.delete("/:id", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  await requireOwner(id, req.userId!);
  await prismaClient.room.delete({ where: { id } });
  await publishControl({ kind: "deleted", roomId: id });
  res.json({ ok: true });
});

roomsRouter.get("/:id/members", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  await requireMember(id, req.userId!);
  const members = await prismaClient.roomMember.findMany({
    where: { roomId: id },
    orderBy: { joinedAt: "asc" },
    select: { role: true, joinedAt: true, user: { select: { id: true, username: true } } },
  });
  res.json({
    members: members.map((m) => ({ ...m.user, role: m.role, joinedAt: m.joinedAt })),
  });
});

roomsRouter.patch("/:id/members/:userId", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  const target = IdSchema.parse(req.params.userId);
  await requireOwner(id, req.userId!);
  if (target === req.userId) throw new HttpError(400, "You cannot change your own role", "bad_request");
  const { role } = SetRoleSchema.parse(req.body);
  const updated = await prismaClient.roomMember.update({
    where: { roomId_userId: { roomId: id, userId: target } },
    data: { role },
    select: { role: true },
  });
  await publishControl({ kind: "role", roomId: id, userId: target, role: updated.role });
  res.json({ userId: target, role: updated.role });
});

/** Owner removes someone, or a member leaves (userId = own id). The owner cannot leave. */
roomsRouter.delete("/:id/members/:userId", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  const target = IdSchema.parse(req.params.userId);
  const callerRole = await requireMember(id, req.userId!);
  if (target !== req.userId && callerRole !== "OWNER")
    throw new HttpError(403, "Only the room owner can remove members", "forbidden");
  const targetRole = await requireMember(id, target);
  if (targetRole === "OWNER") throw new HttpError(400, "The owner cannot be removed", "bad_request");
  await prismaClient.roomMember.delete({ where: { roomId_userId: { roomId: id, userId: target } } });
  await publishControl({ kind: "removed", roomId: id, userId: target });
  res.json({ ok: true });
});

const PageQuery = z.object({
  before: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(LIMITS.messagesOnJoin),
});

roomsRouter.get("/:id/messages", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  await requireMember(id, req.userId!);
  const { before, limit } = PageQuery.parse(req.query);
  const rows = await prismaClient.message.findMany({
    where: { roomId: id, ...(before ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, content: true, createdAt: true, user: { select: { id: true, username: true } } },
  });
  res.json({
    messages: rows.reverse().map((m) => ({
      id: m.id,
      content: m.content,
      createdAt: m.createdAt,
      userId: m.user.id,
      username: m.user.username,
    })),
  });
});

roomsRouter.get("/:id/recordings", async (req: AuthedRequest, res) => {
  const id = roomId(req);
  await requireMember(id, req.userId!);
  const recordings = await prismaClient.recording.findMany({
    where: { roomId: id, endedAt: { not: null } },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      name: true,
      startedAt: true,
      endedAt: true,
      durationMs: true,
      _count: { select: { events: true } },
    },
  });
  res.json({
    recordings: recordings.map(({ _count, ...r }) => ({ ...r, events: _count.events })),
  });
});
