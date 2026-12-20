import { prismaClient, type Role } from "@repo/db/db";
import { HttpError } from "./errors";

/** Returns the caller's role in a room, or throws 404 (we do not reveal whether the room exists). */
export async function requireMember(roomId: string, userId: string): Promise<Role> {
  const member = await prismaClient.roomMember.findUnique({
    where: { roomId_userId: { roomId, userId } },
    select: { role: true },
  });
  if (!member) throw new HttpError(404, "Room not found", "not_found");
  return member.role;
}

export async function requireOwner(roomId: string, userId: string) {
  const role = await requireMember(roomId, userId);
  if (role !== "OWNER") throw new HttpError(403, "Only the room owner can do this", "forbidden");
}
