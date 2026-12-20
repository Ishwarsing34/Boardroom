import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Limits shared by client and servers                                */
/* ------------------------------------------------------------------ */

export const LIMITS = {
  /** Largest WebSocket frame the server accepts, in bytes. */
  wsMaxPayload: 256 * 1024,
  /** Largest serialized element, in characters. */
  elementMaxChars: 128 * 1024,
  chatMaxChars: 2000,
  roomNameMax: 60,
  usernameMin: 2,
  usernameMax: 32,
  passwordMin: 8,
  passwordMax: 128,
  messagesOnJoin: 50,
  maxElementsPerRoom: 5000,
} as const;

export const ROLES = ["OWNER", "EDITOR", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];
export const canEdit = (role: Role | null | undefined) =>
  role === "OWNER" || role === "EDITOR";

/* ------------------------------------------------------------------ */
/* HTTP bodies                                                        */
/* ------------------------------------------------------------------ */

const email = z.string().trim().toLowerCase().email().max(254);

export const SignupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(LIMITS.usernameMin)
    .max(LIMITS.usernameMax)
    .regex(/^[\p{L}\p{N} _.-]+$/u, "Only letters, numbers, spaces, _ . -"),
  email,
  password: z.string().min(LIMITS.passwordMin).max(LIMITS.passwordMax),
});

export const SigninSchema = z.object({
  email,
  password: z.string().min(1).max(LIMITS.passwordMax),
});

export const RoomNameSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.roomNameMax),
});

export const SetRoleSchema = z.object({
  role: z.enum(["EDITOR", "VIEWER"]),
});

export const RecordingNameSchema = z.object({
  name: z.string().trim().min(1).max(LIMITS.roomNameMax),
});

/** Ids we generate are UUIDs or cuids; keep the accepted alphabet tight. */
export const IdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

/* ------------------------------------------------------------------ */
/* Board elements                                                     */
/* ------------------------------------------------------------------ */

/** Fabric.js class names we allow on a board. */
export const ELEMENT_TYPES = [
  "Rect",
  "Circle",
  "Ellipse",
  "Triangle",
  "Line",
  "Path",
  "IText",
  "Textbox",
  "Polyline",
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

/**
 * Keys that could make a peer's browser load remote content or nest
 * arbitrary objects when the element is rebuilt. They are always removed.
 */
const FORBIDDEN_KEYS = new Set([
  "clipPath",
  "objects",
  "filters",
  "resizeFilter",
  "src",
  "crossOrigin",
  "backgroundImage",
  "overlayImage",
  "__proto__",
  "constructor",
  "prototype",
]);

const COLOR_KEYS = new Set(["fill", "stroke", "backgroundColor", "textBackgroundColor"]);

/**
 * Cleans the Fabric `toObject()` output of one element: drops dangerous keys,
 * forces colours to short strings and the type to the allowed list.
 * Returns null when the element is not acceptable.
 */
export function sanitizeElementData(
  type: string,
  raw: unknown,
): Record<string, unknown> | null {
  if (!(ELEMENT_TYPES as readonly string[]).includes(type)) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, unknown> = Object.create(null);
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (key.length > 40) continue;
    if (COLOR_KEYS.has(key)) {
      if (value === null || value === "") out[key] = value;
      else if (typeof value === "string" && value.length <= 64) out[key] = value;
      continue;
    }
    if (key === "shadow" && value !== null && typeof value !== "string") {
      // Shadows are plain objects in Fabric; keep only primitive fields.
      if (typeof value === "object" && !Array.isArray(value)) {
        const s: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (["string", "number", "boolean"].includes(typeof v)) s[k] = v;
        }
        out[key] = s;
      }
      continue;
    }
    out[key] = value;
  }
  out.type = type;
  const size = JSON.stringify(out).length;
  if (size > LIMITS.elementMaxChars) return null;
  return { ...out };
}

export const ElementSchema = z.object({
  id: IdSchema,
  type: z.enum(ELEMENT_TYPES),
  data: z.record(z.unknown()),
  zIndex: z.number().int().min(0).max(1_000_000).optional(),
});
export type BoardElement = z.infer<typeof ElementSchema>;

/* ------------------------------------------------------------------ */
/* WebSocket: client -> server                                        */
/* ------------------------------------------------------------------ */

const rtcSignal = z.object({
  sdp: z
    .object({ type: z.enum(["offer", "answer"]), sdp: z.string().max(20_000) })
    .optional(),
  candidate: z
    .object({
      candidate: z.string().max(2000),
      sdpMid: z.string().max(64).nullable().optional(),
      sdpMLineIndex: z.number().int().nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type RtcSignal = z.infer<typeof rtcSignal>;

export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ping") }),
  z.object({ type: z.literal("join"), roomId: IdSchema }),
  z.object({ type: z.literal("leave"), roomId: IdSchema }),
  z.object({ type: z.literal("element:upsert"), roomId: IdSchema, element: ElementSchema }),
  z.object({
    type: z.literal("element:delete"),
    roomId: IdSchema,
    ids: z.array(IdSchema).min(1).max(500),
  }),
  z.object({ type: z.literal("board:clear"), roomId: IdSchema }),
  z.object({
    type: z.literal("cursor"),
    roomId: IdSchema,
    x: z.number().finite(),
    y: z.number().finite(),
  }),
  z.object({
    type: z.literal("chat:send"),
    roomId: IdSchema,
    content: z.string().trim().min(1).max(LIMITS.chatMaxChars),
  }),
  z.object({ type: z.literal("chat:typing"), roomId: IdSchema }),
  z.object({ type: z.literal("rtc:join"), roomId: IdSchema }),
  z.object({ type: z.literal("rtc:leave"), roomId: IdSchema }),
  z.object({
    type: z.literal("rtc:signal"),
    roomId: IdSchema,
    to: IdSchema,
    signal: rtcSignal,
  }),
  z.object({
    type: z.literal("rtc:state"),
    roomId: IdSchema,
    audio: z.boolean(),
    video: z.boolean(),
    screen: z.boolean(),
  }),
  z.object({ type: z.literal("recording:start"), roomId: IdSchema }),
  z.object({ type: z.literal("recording:stop"), roomId: IdSchema }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

/* ------------------------------------------------------------------ */
/* WebSocket: server -> client                                        */
/* ------------------------------------------------------------------ */

export interface PresenceUser {
  connId: string;
  userId: string;
  username: string;
  color: string;
  role: Role;
}

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  content: string;
  createdAt: string;
}

export interface RtcPeerState {
  connId: string;
  userId: string;
  username: string;
  audio: boolean;
  video: boolean;
  screen: boolean;
}

export type ServerMessage =
  | { type: "pong" }
  | {
      type: "joined";
      roomId: string;
      roomName: string | null;
      you: PresenceUser;
      elements: BoardElement[];
      presence: PresenceUser[];
      messages: ChatMessage[];
      recording: { id: string; startedAt: number } | null;
    }
  | { type: "element:upsert"; roomId: string; element: BoardElement; by: string }
  | { type: "element:delete"; roomId: string; ids: string[]; by: string }
  | { type: "board:clear"; roomId: string; by: string }
  | { type: "presence:join"; roomId: string; user: PresenceUser }
  | { type: "presence:leave"; roomId: string; connId: string }
  | { type: "cursor"; roomId: string; connId: string; x: number; y: number }
  | { type: "chat:message"; roomId: string; message: ChatMessage }
  | { type: "chat:typing"; roomId: string; userId: string; username: string }
  | { type: "rtc:peers"; roomId: string; peers: RtcPeerState[] }
  | { type: "rtc:peer-joined"; roomId: string; peer: RtcPeerState }
  | { type: "rtc:peer-left"; roomId: string; connId: string }
  | { type: "rtc:signal"; roomId: string; from: string; signal: RtcSignal }
  | { type: "rtc:state"; roomId: string; peer: RtcPeerState }
  | { type: "role:changed"; roomId: string; userId: string; role: Role }
  | { type: "member:removed"; roomId: string; userId: string }
  | { type: "room:deleted"; roomId: string }
  | { type: "room:renamed"; roomId: string; name: string }
  | { type: "recording:started"; roomId: string; id: string; startedAt: number }
  | { type: "recording:stopped"; roomId: string; id: string }
  | { type: "error"; code: string; message: string };

/** Events published by the HTTP server for the WebSocket servers on Redis. */
export const CONTROL_CHANNEL = "cc:control";
export type ControlEvent =
  | { kind: "role"; roomId: string; userId: string; role: Role }
  | { kind: "removed"; roomId: string; userId: string }
  | { kind: "deleted"; roomId: string }
  | { kind: "renamed"; roomId: string; name: string };

/** A stable, readable colour for a user, derived from their id. */
export function colorFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 85% 60%)`;
}
