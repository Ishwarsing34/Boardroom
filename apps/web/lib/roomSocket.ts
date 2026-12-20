"use client";
import type { ClientMessage, ServerMessage } from "@repo/common";
import { api } from "./api";

export type ConnectionState = "connecting" | "open" | "reconnecting" | "closed";

type Listener = (msg: ServerMessage) => void;

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8080";

/**
 * One WebSocket per room page. Fetches a fresh single-use ticket for every
 * (re)connect, reconnects with backoff, and re-joins the room each time.
 */
export class RoomSocket {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private stateListeners = new Set<(s: ConnectionState) => void>();
  private attempts = 0;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  state: ConnectionState = "connecting";
  private lastJoined: ServerMessage | null = null;

  constructor(public roomId: string) {}

  start() {
    this.stopped = false;
    void this.connect();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.ws?.close(1000);
    this.ws = null;
    this.setState("closed");
  }

  send(msg: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    // Late subscribers (e.g. a component that loads lazily) still get the room snapshot.
    const joined = this.lastJoined;
    if (joined) queueMicrotask(() => this.listeners.has(fn) && fn(joined));
    return () => {
      this.listeners.delete(fn);
    };
  }

  onState(fn: (s: ConnectionState) => void) {
    this.stateListeners.add(fn);
    fn(this.state);
    return () => {
      this.stateListeners.delete(fn);
    };
  }

  private setState(s: ConnectionState) {
    this.state = s;
    this.stateListeners.forEach((fn) => fn(s));
  }

  private async connect() {
    if (this.stopped) return;
    this.setState(this.attempts === 0 ? "connecting" : "reconnecting");
    let ticket: string;
    try {
      ({ ticket } = await api.wsTicket());
    } catch (e: any) {
      if (e?.status === 401) {
        window.location.href = `/auth?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }
      return this.scheduleReconnect();
    }
    if (this.stopped) return;
    const ws = new WebSocket(`${WS_URL}?ticket=${encodeURIComponent(ticket)}`);
    this.ws = ws;
    ws.onopen = () => {
      this.attempts = 0;
      this.setState("open");
      ws.send(JSON.stringify({ type: "join", roomId: this.roomId } satisfies ClientMessage));
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.send({ type: "ping" }), 25_000);
    };
    ws.onmessage = (e) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data as string);
      } catch {
        return;
      }
      if (msg.type === "joined") this.lastJoined = msg;
      this.listeners.forEach((fn) => {
        try {
          fn(msg);
        } catch (err) {
          console.error("Listener failed for", msg.type, err);
        }
      });
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (this.stopped) return;
    this.setState("reconnecting");
    const delay = Math.min(10_000, 500 * 2 ** this.attempts) + Math.random() * 300;
    this.attempts++;
    this.timer = setTimeout(() => void this.connect(), delay);
  }
}
