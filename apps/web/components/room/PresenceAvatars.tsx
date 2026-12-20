"use client";

import type { PresenceUser } from "@repo/common";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Tooltip } from "./Tooltip";

export interface PresenceAvatarsProps {
  users: PresenceUser[];
  meConnId: string;
  max?: number;
}

const ROLE_LABEL: Record<string, string> = { OWNER: "Owner", EDITOR: "Can draw", VIEWER: "Viewer" };

function Avatar({ user, isMe, size = 32 }: { user: PresenceUser; isMe: boolean; size?: number }) {
  const label = isMe ? "You" : `${user.username} · ${ROLE_LABEL[user.role] ?? user.role}`;
  return (
    <Tooltip label={label}>
      <span
        role="img"
        aria-label={label}
        tabIndex={0}
        className="flex items-center justify-center rounded-full text-xs font-semibold text-black outline-none ring-2 ring-zinc-900 focus-visible:ring-yellow-400/80"
        style={{ backgroundColor: user.color, width: size, height: size }}
      >
        {(user.username.trim()[0] ?? "?").toUpperCase()}
      </span>
    </Tooltip>
  );
}

export default function PresenceAvatars({ users, meConnId, max = 5 }: PresenceAvatarsProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { me, ordered } = useMemo(() => {
    const meUser = users.find((u) => u.connId === meConnId);
    const seen = new Set<string>();
    const list: PresenceUser[] = [];
    if (meUser) {
      seen.add(meUser.userId);
      list.push(meUser);
    }
    for (const u of users) {
      if (seen.has(u.userId)) continue;
      seen.add(u.userId);
      list.push(u);
    }
    return { me: meUser, ordered: list };
  }, [users, meConnId]);

  const visible = ordered.slice(0, max);
  const rest = ordered.slice(max);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (rest.length === 0) setOpen(false);
  }, [rest.length]);

  return (
    <div ref={ref} className="relative">
      <div
        aria-label={`${ordered.length} participant${ordered.length === 1 ? "" : "s"} in room`}
        className="flex items-center rounded-2xl border border-white/10 bg-zinc-900/80 px-2.5 py-1.5 shadow-2xl shadow-black/40 backdrop-blur-xl"
      >
        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((u, i) => (
            <motion.div
              key={u.userId}
              layout
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              className={i === 0 ? "" : "-ml-2"}
              style={{ zIndex: visible.length - i }}
            >
              <Avatar user={u} isMe={u.userId === me?.userId} />
            </motion.div>
          ))}
          {rest.length > 0 && (
            <motion.button
              key="overflow"
              layout
              type="button"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              aria-label={`Show ${rest.length} more participants`}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full bg-zinc-700 text-xs font-semibold text-white outline-none ring-2 ring-zinc-900 focus-visible:ring-yellow-400/80"
            >
              +{rest.length}
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {open && rest.length > 0 && (
          <motion.ul
            initial={{ opacity: 0, scale: 0.95, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -4 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 top-full z-50 mt-2 max-h-64 w-56 origin-top-right space-y-1 overflow-y-auto rounded-2xl border border-white/10 bg-zinc-900/90 p-2 shadow-2xl shadow-black/40 backdrop-blur-xl"
          >
            {rest.map((u) => (
              <li key={u.userId} className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-sm text-white">
                <span
                  aria-hidden
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-black"
                  style={{ backgroundColor: u.color }}
                >
                  {(u.username.trim()[0] ?? "?").toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate">{u.username}</span>
                <span className="text-[11px] text-white/50">{ROLE_LABEL[u.role] ?? u.role}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
