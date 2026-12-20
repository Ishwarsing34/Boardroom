"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, LogOut, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { LIMITS, type Role } from "@repo/common";
import { api, ApiError, type Member } from "../../lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface MembersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomId: string;
  roomName: string | null;
  isOwner: boolean;
  meId: string;
  onlineUserIds: Set<string>;
  colorFor: (userId: string) => string;
  /** Bump this number to make the dialog refetch members (e.g. after a live role change). */
  refreshKey?: number;
}

const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong");

const roleLabel: Record<Role, string> = { OWNER: "Owner", EDITOR: "Can draw", VIEWER: "View only" };

export default function MembersDialog({
  open,
  onOpenChange,
  roomId,
  roomName,
  isOwner,
  meId,
  onlineUserIds,
  colorFor,
  refreshKey = 0,
}: MembersDialogProps) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(roomName ?? "");
  const [renaming, setRenaming] = useState(false);
  const [renameMsg, setRenameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const reqRef = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const link = typeof window !== "undefined" ? `${window.location.origin}/room/${roomId}` : `/room/${roomId}`;

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const { members: list } = await api.members(roomId);
      if (req === reqRef.current) setMembers(list);
    } catch (e) {
      if (req === reqRef.current) setLoadError(errMsg(e));
    } finally {
      if (req === reqRef.current) setLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    if (open) void load();
  }, [open, refreshKey, load]);

  useEffect(() => {
    if (open) {
      setName(roomName ?? "");
      setRenameMsg(null);
      setConfirmId(null);
    }
  }, [open, roomName]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const el = document.getElementById("members-share-link") as HTMLInputElement | null;
      el?.select();
      try {
        document.execCommand("copy");
      } catch {
        return;
      }
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  };

  const saveName = async () => {
    const next = name.trim();
    if (next.length < 1 || next.length > LIMITS.roomNameMax) return;
    setRenaming(true);
    setRenameMsg(null);
    try {
      await api.renameRoom(roomId, next);
      setRenameMsg({ ok: true, text: "Saved" });
    } catch (e) {
      setRenameMsg({ ok: false, text: errMsg(e) });
    } finally {
      setRenaming(false);
    }
  };

  const setRowBusy = (id: string, v: boolean) => setBusy((b) => ({ ...b, [id]: v }));
  const setRowErr = (id: string, msg: string | null) =>
    setRowError((r) => {
      const n = { ...r };
      if (msg) n[id] = msg;
      else delete n[id];
      return n;
    });

  const changeRole = async (m: Member, role: "EDITOR" | "VIEWER") => {
    if (m.role === role || busy[m.id]) return;
    const prev = m.role;
    setRowErr(m.id, null);
    setRowBusy(m.id, true);
    setMembers((list) => list?.map((x) => (x.id === m.id ? { ...x, role } : x)) ?? list);
    try {
      await api.setRole(roomId, m.id, role);
    } catch (e) {
      setMembers((list) => list?.map((x) => (x.id === m.id ? { ...x, role: prev } : x)) ?? list);
      setRowErr(m.id, errMsg(e));
    } finally {
      setRowBusy(m.id, false);
    }
  };

  const remove = async (m: Member) => {
    if (busy[m.id]) return;
    setRowErr(m.id, null);
    setRowBusy(m.id, true);
    const snapshot = members;
    setMembers((list) => list?.filter((x) => x.id !== m.id) ?? list);
    setConfirmId(null);
    try {
      await api.removeMember(roomId, m.id);
    } catch (e) {
      setMembers(snapshot);
      setRowErr(m.id, errMsg(e));
    } finally {
      setRowBusy(m.id, false);
    }
  };

  const leave = async () => {
    setRowErr(meId, null);
    setRowBusy(meId, true);
    try {
      await api.removeMember(roomId, meId);
      window.location.assign("/dashboard");
    } catch (e) {
      setRowErr(meId, errMsg(e));
      setRowBusy(meId, false);
    }
  };

  const nameTrim = name.trim();
  const nameValid = nameTrim.length >= 1 && nameTrim.length <= LIMITS.roomNameMax;
  const nameChanged = nameTrim !== (roomName ?? "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] gap-5 overflow-y-auto rounded-2xl border border-white/10 bg-zinc-950/90 p-6 text-white shadow-2xl backdrop-blur-xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-white">Share &amp; members</DialogTitle>
          <DialogDescription className="text-white/60">
            {isOwner
              ? "Anyone with the link can join as a viewer. Only you can give drawing access."
              : "Ask the owner for drawing access."}
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-2">
          <Label htmlFor="members-share-link" className="text-white/80">
            Invite link
          </Label>
          <div className="flex gap-2">
            <Input
              id="members-share-link"
              readOnly
              value={link}
              onFocus={(e) => e.currentTarget.select()}
              className="rounded-xl border-white/10 bg-white/5 text-white focus-visible:ring-yellow-400/40"
            />
            <Button
              type="button"
              onClick={copy}
              className="rounded-xl bg-yellow-400 text-black hover:bg-yellow-300 focus-visible:ring-yellow-400/50"
            >
              {copied ? <Check /> : <Copy />}
              <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>
        </section>

        {isOwner && (
          <section className="space-y-2">
            <Label htmlFor="members-room-name" className="text-white/80">
              Board name
            </Label>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void saveName();
              }}
            >
              <Input
                id="members-room-name"
                value={name}
                maxLength={LIMITS.roomNameMax}
                onChange={(e) => {
                  setName(e.target.value);
                  setRenameMsg(null);
                }}
                className="rounded-xl border-white/10 bg-white/5 text-white focus-visible:ring-yellow-400/40"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={renaming || !nameValid || !nameChanged}
                className="rounded-xl border-white/15 bg-transparent text-white hover:bg-white/10"
              >
                {renaming ? <Loader2 className="animate-spin" /> : <Pencil />}
                Save
              </Button>
            </form>
            {renameMsg && (
              <p role="status" className={cn("text-xs", renameMsg.ok ? "text-emerald-400" : "text-red-400")}>
                {renameMsg.text}
              </p>
            )}
          </section>
        )}

        <section className="space-y-2">
          <h3 className="text-sm font-medium text-white/80">
            Members{members ? ` (${members.length})` : ""}
          </h3>

          {loading && !members && (
            <ul className="space-y-2" aria-busy="true" aria-label="Loading members">
              {[0, 1, 2].map((i) => (
                <li key={i} className="flex animate-pulse items-center gap-3 rounded-xl bg-white/5 p-3">
                  <span className="size-8 rounded-full bg-white/10" />
                  <span className="h-3 w-32 rounded bg-white/10" />
                  <span className="ml-auto h-5 w-16 rounded bg-white/10" />
                </li>
              ))}
            </ul>
          )}

          {loadError && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              <span>{loadError}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void load()}
                className="border-red-400/40 bg-transparent text-red-200 hover:bg-red-500/20"
              >
                <RefreshCw /> Retry
              </Button>
            </div>
          )}

          {members && (
            <ul className="space-y-2">
              {members.map((m) => {
                const isMe = m.id === meId;
                const online = onlineUserIds.has(m.id);
                const isRowOwner = m.role === "OWNER";
                const color = colorFor(m.id);
                const confirming = confirmId === m.id;
                return (
                  <li key={m.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="relative shrink-0">
                        <span
                          aria-hidden
                          className="flex size-8 items-center justify-center rounded-full text-sm font-semibold text-black"
                          style={{ backgroundColor: color }}
                        >
                          {(m.username.trim()[0] ?? "?").toUpperCase()}
                        </span>
                        {online && (
                          <span
                            className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-zinc-950 bg-emerald-400"
                            title="Online"
                          >
                            <span className="sr-only">Online</span>
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {m.username}
                        {isMe && <span className="ml-1 text-white/50">(you)</span>}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "rounded-full border-white/15",
                          isRowOwner
                            ? "border-yellow-400/40 bg-yellow-400/10 text-yellow-300"
                            : m.role === "EDITOR"
                              ? "text-white/80"
                              : "text-white/50",
                        )}
                      >
                        {roleLabel[m.role]}
                      </Badge>
                    </div>

                    {isOwner && !isRowOwner && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <div
                          role="radiogroup"
                          aria-label={`Access for ${m.username}`}
                          className="inline-flex rounded-full border border-white/10 bg-black/40 p-0.5"
                        >
                          {(["EDITOR", "VIEWER"] as const).map((r) => (
                            <button
                              key={r}
                              type="button"
                              role="radio"
                              aria-checked={m.role === r}
                              disabled={busy[m.id]}
                              onClick={() => void changeRole(m, r)}
                              className={cn(
                                "rounded-full px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60 disabled:opacity-60",
                                m.role === r ? "bg-yellow-400 text-black" : "text-white/60 hover:text-white",
                              )}
                            >
                              {roleLabel[r]}
                            </button>
                          ))}
                        </div>

                        <div className="ml-auto flex items-center gap-2">
                          {confirming ? (
                            <>
                              <span className="text-xs text-white/60">Remove {m.username}?</span>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={busy[m.id]}
                                onClick={() => void remove(m)}
                                className="h-7 rounded-full"
                              >
                                Confirm
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmId(null)}
                                className="h-7 rounded-full text-white/70 hover:bg-white/10 hover:text-white"
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy[m.id]}
                              onClick={() => setConfirmId(m.id)}
                              aria-label={`Remove ${m.username}`}
                              className="h-7 rounded-full text-red-300 hover:bg-red-500/15 hover:text-red-200"
                            >
                              <Trash2 /> Remove
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    {!isOwner && isMe && !isRowOwner && (
                      <div className="mt-3 flex justify-end">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy[m.id]}
                          onClick={() => void leave()}
                          className="h-7 rounded-full text-red-300 hover:bg-red-500/15 hover:text-red-200"
                        >
                          {busy[m.id] ? <Loader2 className="animate-spin" /> : <LogOut />}
                          Leave board
                        </Button>
                      </div>
                    )}

                    {rowError[m.id] && (
                      <p role="alert" className="mt-2 text-xs text-red-400">
                        {rowError[m.id]}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
