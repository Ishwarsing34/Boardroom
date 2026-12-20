"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, Loader2, MessageCircle, Send, X } from "lucide-react";
import { LIMITS, type ChatMessage } from "@repo/common";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ChatPanelProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[]; // oldest first
  meId: string;
  typingUsers: string[];
  onSend: (content: string) => void;
  onTyping: () => void;
  onLoadOlder?: () => Promise<boolean>;
  colorFor: (userId: string) => string;
}

const GROUP_WINDOW_MS = 5 * 60 * 1000;
const NEAR_BOTTOM_PX = 80;

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function typingLabel(users: string[]): string | null {
  if (users.length === 0) return null;
  if (users.length === 1) return `${users[0]} is typing`;
  if (users.length === 2) return `${users[0]} and ${users[1]} are typing`;
  return "Several people are typing";
}

interface Group {
  key: string;
  userId: string;
  username: string;
  createdAt: string;
  items: ChatMessage[];
}

function groupMessages(messages: ChatMessage[]): Group[] {
  const groups: Group[] = [];
  for (const m of messages) {
    const last = groups[groups.length - 1];
    const lastMsg = last?.items[last.items.length - 1];
    const t = new Date(m.createdAt).getTime();
    const lt = lastMsg ? new Date(lastMsg.createdAt).getTime() : 0;
    if (last && last.userId === m.userId && t - lt <= GROUP_WINDOW_MS && t >= lt) {
      last.items.push(m);
    } else {
      groups.push({ key: m.id, userId: m.userId, username: m.username, createdAt: m.createdAt, items: [m] });
    }
  }
  return groups;
}

export default function ChatPanel({
  open,
  onClose,
  messages,
  meId,
  typingUsers,
  onSend,
  onTyping,
  onLoadOlder,
  colorFor,
}: ChatPanelProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const nearBottomRef = useRef(true);
  const prevCountRef = useRef(0);
  const prevFirstIdRef = useRef<string | null>(null);
  const prevScrollHeightRef = useRef(0);
  const [draft, setDraft] = useState("");
  const [hasNew, setHasNew] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [noMore, setNoMore] = useState(false);

  const groups = useMemo(() => groupMessages(messages), [messages]);
  const label = typingLabel(typingUsers);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setHasNew(false);
  }, []);

  const onScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    nearBottomRef.current = near;
    if (near) setHasNew(false);
  }, []);

  // Handle message list changes: prepend (keep position), append (stick or pill).
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const firstId = messages[0]?.id ?? null;
    const prevFirst = prevFirstIdRef.current;
    const prevCount = prevCountRef.current;
    if (prevCount === 0 && messages.length > 0) {
      el.scrollTop = el.scrollHeight;
      nearBottomRef.current = true;
    } else if (prevFirst !== null && firstId !== prevFirst && messages.length > prevCount) {
      // Older messages were prepended: preserve visual position.
      el.scrollTop += el.scrollHeight - prevScrollHeightRef.current;
    } else if (messages.length > prevCount) {
      const last = messages[messages.length - 1];
      if (nearBottomRef.current || last?.userId === meId) {
        el.scrollTop = el.scrollHeight;
      } else {
        setHasNew(true);
      }
    }
    prevCountRef.current = messages.length;
    prevFirstIdRef.current = firstId;
    prevScrollHeightRef.current = el.scrollHeight;
  }, [messages, meId, open]);

  // Reset scroll tracking when the panel is reopened.
  useEffect(() => {
    if (open) {
      prevCountRef.current = 0;
      const id = requestAnimationFrame(() => {
        scrollToBottom();
        textRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [open, scrollToBottom]);

  // Close on Escape while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && document.activeElement === textRef.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Auto-grow textarea up to 5 lines.
  useLayoutEffect(() => {
    const ta = textRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    const line = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    const max = line * 5;
    ta.style.height = `${Math.min(ta.scrollHeight, max)}px`;
    ta.style.overflowY = ta.scrollHeight > max ? "auto" : "hidden";
  }, [draft, open]);

  const loadOlder = async () => {
    if (!onLoadOlder || loadingOlder) return;
    const el = listRef.current;
    if (el) prevScrollHeightRef.current = el.scrollHeight;
    setLoadingOlder(true);
    try {
      const more = await onLoadOlder();
      if (!more) setNoMore(true);
    } catch {
      /* caller surfaces errors */
    } finally {
      setLoadingOlder(false);
    }
  };

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text.slice(0, LIMITS.chatMaxChars));
    setDraft("");
    nearBottomRef.current = true;
  };

  const used = draft.length;
  const showCounter = used > LIMITS.chatMaxChars * 0.8;
  const empty = draft.trim().length === 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="chat-panel"
          role="complementary"
          aria-label="Chat"
          initial={{ x: "100%", opacity: 0.6 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: "100%", opacity: 0.6 }}
          transition={{ type: "spring", stiffness: 380, damping: 38 }}
          className="flex h-full w-full flex-col overflow-hidden border-l border-white/10 bg-zinc-950/80 text-white backdrop-blur-xl sm:w-[360px]"
        >
          <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide">
              <MessageCircle className="size-4 text-yellow-400" aria-hidden />
              Chat
            </h2>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close chat"
              className="size-8 rounded-full text-white/70 hover:bg-white/10 hover:text-white focus-visible:ring-yellow-400/60"
            >
              <X />
            </Button>
          </header>

          <div className="relative min-h-0 flex-1">
            <div
              ref={listRef}
              onScroll={onScroll}
              className="h-full overflow-y-auto overscroll-contain px-3 py-3"
              role="log"
              aria-live="polite"
              aria-label="Chat messages"
            >
              {onLoadOlder && messages.length > 0 && !noMore && (
                <div className="mb-3 flex justify-center">
                  <button
                    type="button"
                    onClick={loadOlder}
                    disabled={loadingOlder}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60 disabled:opacity-60"
                  >
                    {loadingOlder && <Loader2 className="size-3 animate-spin" aria-hidden />}
                    Load earlier
                  </button>
                </div>
              )}

              {messages.length === 0 ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 text-center">
                  <div className="flex size-14 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
                    <MessageCircle className="size-6 text-yellow-400" aria-hidden />
                  </div>
                  <p className="text-sm text-white/60">No messages yet. Say hi 👋</p>
                </div>
              ) : (
                <ul className="flex flex-col gap-3">
                  {groups.map((g) => {
                    const mine = g.userId === meId;
                    const color = colorFor(g.userId);
                    return (
                      <li key={g.key} className={cn("flex gap-2", mine ? "flex-row-reverse" : "flex-row")}>
                        {!mine && (
                          <span
                            aria-hidden
                            className="mt-5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-black"
                            style={{ backgroundColor: color }}
                          >
                            {(g.username.trim()[0] ?? "?").toUpperCase()}
                          </span>
                        )}
                        <div className={cn("flex min-w-0 max-w-[80%] flex-col gap-1", mine ? "items-end" : "items-start")}>
                          <div className="flex items-baseline gap-2 px-1 text-[11px]">
                            <span className="font-medium" style={{ color: mine ? undefined : color }}>
                              {mine ? "You" : g.username}
                            </span>
                            <time dateTime={g.createdAt} className="text-white/40">
                              {formatTime(g.createdAt)}
                            </time>
                          </div>
                          {g.items.map((m) => (
                            <motion.div
                              key={m.id}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.18 }}
                              className={cn(
                                "whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm leading-snug [overflow-wrap:anywhere]",
                                mine
                                  ? "rounded-br-md bg-yellow-400 text-black"
                                  : "rounded-bl-md bg-white/10 text-white",
                              )}
                            >
                              {m.content}
                            </motion.div>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <AnimatePresence>
              {hasNew && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  onClick={() => scrollToBottom(true)}
                  className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-yellow-400 px-3 py-1 text-xs font-medium text-black shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  New messages <ArrowDown className="size-3" aria-hidden />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <div className="h-5 px-4 text-xs text-white/50" aria-live="polite">
            {label && (
              <span className="inline-flex items-center gap-1">
                {label}
                <span className="inline-flex gap-0.5" aria-hidden>
                  {[0, 1, 2].map((i) => (
                    <motion.span
                      key={i}
                      className="size-1 rounded-full bg-white/60"
                      animate={{ opacity: [0.25, 1, 0.25] }}
                      transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
                    />
                  ))}
                </span>
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="border-t border-white/10 p-3"
          >
            <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-white/5 p-2 focus-within:border-yellow-400/50">
              <label htmlFor="chat-composer" className="sr-only">
                Message
              </label>
              <textarea
                id="chat-composer"
                ref={textRef}
                rows={1}
                value={draft}
                maxLength={LIMITS.chatMaxChars}
                placeholder="Write a message…"
                onChange={(e) => {
                  setDraft(e.target.value);
                  onTyping();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
                className="max-h-40 min-h-6 flex-1 resize-none bg-transparent px-1 py-1 text-sm leading-5 text-white outline-none placeholder:text-white/40"
              />
              <Button
                type="submit"
                size="icon"
                disabled={empty}
                aria-label="Send message"
                className="size-8 shrink-0 rounded-full bg-yellow-400 text-black hover:bg-yellow-300 focus-visible:ring-yellow-400/60"
              >
                <Send />
              </Button>
            </div>
            {showCounter && (
              <p
                className={cn(
                  "mt-1 text-right text-[11px]",
                  used >= LIMITS.chatMaxChars ? "text-red-400" : "text-white/50",
                )}
              >
                {used}/{LIMITS.chatMaxChars}
              </p>
            )}
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
