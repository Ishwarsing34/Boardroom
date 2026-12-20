import type { BoardElement, Role } from "@repo/common";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public fields?: Record<string, string[]>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data?.code, data?.fields);
  }
  return data as T;
}

export interface User {
  id: string;
  email: string;
  username: string;
}

export interface RoomSummary {
  id: string;
  name: string | null;
  role: Role;
  owner: { id: string; username: string };
  createdAt: string;
  updatedAt: string;
  members: number;
  elements: number;
  recordings: number;
}

export interface RoomInfo {
  id: string;
  name: string | null;
  role: Role;
  createdAt: string;
  owner: { id: string; username: string };
}

export interface Member {
  id: string;
  username: string;
  role: Role;
  joinedAt: string;
}

export interface RecordingSummary {
  id: string;
  name: string | null;
  startedAt: string;
  endedAt: string | null;
  durationMs: number;
  events: number;
}

export interface RecordingEventRow {
  t: number;
  payload:
    | { type: "element:upsert"; element: BoardElement }
    | { type: "element:delete"; ids: string[] }
    | { type: "board:clear" };
}

export interface RecordingFull extends Omit<RecordingSummary, "events"> {
  roomId: string;
  snapshot: BoardElement[];
  room: { name: string | null };
  events: RecordingEventRow[];
}

export const api = {
  signup: (body: { username: string; email: string; password: string }) =>
    request<{ user: User }>("POST", "/auth/signup", body),
  signin: (body: { email: string; password: string }) => request<{ user: User }>("POST", "/auth/signin", body),
  logout: () => request<{ ok: true }>("POST", "/auth/logout"),
  me: () => request<{ user: User }>("GET", "/auth/me"),
  wsTicket: () => request<{ ticket: string }>("GET", "/auth/ws-ticket"),

  rooms: () => request<{ rooms: RoomSummary[] }>("GET", "/rooms"),
  createRoom: (name: string) => request<{ room: { id: string; name: string } }>("POST", "/rooms", { name }),
  joinRoom: (id: string) => request<{ room: { id: string; name: string | null; role: Role } }>("POST", `/rooms/${encodeURIComponent(id)}/join`),
  room: (id: string) => request<{ room: RoomInfo }>("GET", `/rooms/${encodeURIComponent(id)}`),
  renameRoom: (id: string, name: string) => request("PATCH", `/rooms/${encodeURIComponent(id)}`, { name }),
  deleteRoom: (id: string) => request("DELETE", `/rooms/${encodeURIComponent(id)}`),
  members: (id: string) => request<{ members: Member[] }>("GET", `/rooms/${encodeURIComponent(id)}/members`),
  setRole: (id: string, userId: string, role: "EDITOR" | "VIEWER") =>
    request("PATCH", `/rooms/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { role }),
  removeMember: (id: string, userId: string) =>
    request("DELETE", `/rooms/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`),
  roomMessages: (id: string, before?: string) =>
    request<{ messages: import("@repo/common").ChatMessage[] }>(
      "GET",
      `/rooms/${encodeURIComponent(id)}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`,
    ),
  recordings: (id: string) => request<{ recordings: RecordingSummary[] }>("GET", `/rooms/${encodeURIComponent(id)}/recordings`),

  recording: (id: string) => request<{ recording: RecordingFull }>("GET", `/recordings/${encodeURIComponent(id)}`),
  renameRecording: (id: string, name: string) => request("PATCH", `/recordings/${encodeURIComponent(id)}`, { name }),
  deleteRecording: (id: string) => request("DELETE", `/recordings/${encodeURIComponent(id)}`),
};

/** Accepts a full room link or a bare id and returns the id. */
export function parseRoomInput(input: string): string | null {
  const trimmed = input.trim();
  const match = trimmed.match(/\/room\/([A-Za-z0-9_-]{1,64})/) ?? trimmed.match(/^([A-Za-z0-9_-]{1,64})$/);
  return match ? match[1]! : null;
}
