import type { WebSocket } from "ws";
import type { Role, RtcPeerState, ServerMessage } from "@repo/common";

export interface Conn {
  id: string;
  userId: string;
  username: string;
  color: string;
  ws: WebSocket;
  /** Rooms this socket has joined, with the role held there. */
  rooms: Map<string, Role>;
  /** Rooms where this socket is in the video call. */
  rtcRooms: Map<string, RtcPeerState>;
  alive: boolean;
  tokens: number;
  lastRefill: number;
  lastCursor: number;
  lastTyping: number;
  /** Recent chat send times, for the chat flood limit. */
  chatTimes: number[];
  invalid: number;
}

export function send(conn: Conn, msg: ServerMessage) {
  if (conn.ws.readyState === conn.ws.OPEN) conn.ws.send(JSON.stringify(msg));
}
