"use client";
import { useEffect, useRef, useState } from "react";
import type { PresenceUser, ServerMessage } from "@repo/common";
import type { RoomSocket } from "~/lib/roomSocket";

interface CursorPos {
  x: number;
  y: number;
  at: number;
}

/** Renders other people's cursors. Positions are in board space and follow the local pan/zoom. */
export default function Cursors({ socket, presence, viewport }: {
  socket: RoomSocket;
  presence: Map<string, PresenceUser>;
  viewport: number[];
}) {
  const [cursors, setCursors] = useState<Map<string, CursorPos>>(new Map());
  const pending = useRef(new Map<string, CursorPos>());
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const off = socket.on((msg: ServerMessage) => {
      if (msg.type === "cursor") {
        pending.current.set(msg.connId, { x: msg.x, y: msg.y, at: Date.now() });
        if (frame.current === null) {
          frame.current = requestAnimationFrame(() => {
            frame.current = null;
            const updates = pending.current;
            pending.current = new Map();
            setCursors((prev) => {
              const next = new Map(prev);
              updates.forEach((v, k) => next.set(k, v));
              return next;
            });
          });
        }
      } else if (msg.type === "presence:leave") {
        setCursors((prev) => {
          const next = new Map(prev);
          next.delete(msg.connId);
          return next;
        });
      }
    });
    // Hide cursors that stopped moving.
    const sweep = setInterval(() => {
      const now = Date.now();
      setCursors((prev) => {
        let changed = false;
        const next = new Map(prev);
        next.forEach((v, k) => {
          if (now - v.at > 10_000) {
            next.delete(k);
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }, 2000);
    return () => {
      off();
      clearInterval(sweep);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [socket]);

  const [a = 1, , , d = 1, e = 0, f = 0] = viewport;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {[...cursors].map(([connId, c]) => {
        const user = presence.get(connId);
        if (!user) return null;
        const x = c.x * a + e;
        const y = c.y * d + f;
        return (
          <div
            key={connId}
            className="absolute left-0 top-0 transition-transform duration-75 ease-linear will-change-transform"
            style={{ transform: `translate(${x}px, ${y}px)` }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" className="drop-shadow" style={{ color: user.color }}>
              <path d="M3 2l7.5 19 2.5-8 8-2.5z" fill="currentColor" stroke="#09090b" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            <span className="ml-3 mt-0.5 inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium text-black shadow" style={{ background: user.color }}>
              {user.username}
            </span>
          </div>
        );
      })}
    </div>
  );
}
