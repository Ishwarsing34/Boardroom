"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Palette,
  Plus,
  LogIn,
  LogOut,
  Search,
  MoreHorizontal,
  Link2,
  Pencil,
  Trash2,
  Users,
  Shapes,
  Video,
  Play,
  Check,
  Loader2,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, ApiError, parseRoomInput, type RoomSummary, type RecordingSummary } from "../lib/api";
import { useUser, logout } from "../lib/useUser";
import ThemeToggle from "~/components/theme/ThemeToggle";

/* ----------------------------- helpers ----------------------------- */

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const s = Math.max(0, Math.floor(diff / 1000));
  if (s < 45) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(m, 1)}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(mo / 12)}y ago`;
}

function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function roleStyle(role: string): { label: string; cls: string } {
  switch (role) {
    case "OWNER":
      return { label: "Owner", cls: "bg-yellow-400/15 text-yellow-300 border-yellow-400/30" };
    case "EDITOR":
      return { label: "Editor", cls: "bg-emerald-400/15 text-emerald-300 border-emerald-400/30" };
    default:
      return { label: "Viewer", cls: "bg-sky-400/15 text-sky-300 border-sky-400/30" };
  }
}

function errMsg(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.status === 429 ? "Too many requests, slow down a moment" : e.message;
  return fallback;
}

/* ----------------------------- dialogs ----------------------------- */

const dialogCls = "bg-zinc-950 border border-white/10 text-white backdrop-blur-xl";
const fieldCls = "bg-white/5 border-white/10 text-white placeholder:text-white/40 focus-visible:ring-yellow-400/40";
const primaryBtn = "bg-gradient-to-r from-yellow-400 to-yellow-500 text-black font-semibold hover:from-yellow-300 hover:to-yellow-400";

function NameDialog(props: {
  open: boolean;
  title: string;
  description: string;
  submitLabel: string;
  initial: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const { open, title, description, submitLabel, initial, onClose, onSubmit } = props;
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setName(initial);
      setError("");
      setBusy(false);
    }
  }, [open, initial]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) {
      setError("Name must be 1–60 characters");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit(trimmed);
    } catch (err) {
      setError(errMsg(err, "Something went wrong"));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={dialogCls}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="text-white">{title}</DialogTitle>
            <DialogDescription className="text-white/60">{description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="board-name" className="text-white/80">
              Board name
            </Label>
            <Input
              id="board-name"
              autoFocus
              maxLength={60}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              placeholder="e.g. Sprint planning"
              className={fieldCls}
            />
            {error && <p className="text-sm text-red-400">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="text-white/70 hover:text-white hover:bg-white/10">
              Cancel
            </Button>
            <Button type="submit" disabled={busy} className={primaryBtn}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function JoinDialog(props: { open: boolean; onClose: () => void; onJoined: (id: string) => void }) {
  const { open, onClose, onJoined } = props;
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setValue("");
      setError("");
      setBusy(false);
    }
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseRoomInput(value);
    if (!id) {
      setError("Enter a valid board link or id");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { room } = await api.joinRoom(id);
      onJoined(room.id);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? "Board not found" : errMsg(err, "Could not join board"));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={dialogCls}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="text-white">Join a board</DialogTitle>
            <DialogDescription className="text-white/60">Paste a board link or its id.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="join-input" className="text-white/80">
              Link or id
            </Label>
            <Input
              id="join-input"
              autoFocus
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError("");
              }}
              placeholder="https://…/room/abc123"
              className={fieldCls}
            />
            {error && <p className="text-sm text-red-400">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy} className="text-white/70 hover:text-white hover:bg-white/10">
              Cancel
            </Button>
            <Button type="submit" disabled={busy} className={primaryBtn}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Join
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog(props: { room: RoomSummary | null; onClose: () => void; onDeleted: (id: string) => void }) {
  const { room, onClose, onDeleted } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setBusy(false);
    setError("");
  }, [room]);

  const confirm = async () => {
    if (!room) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteRoom(room.id);
      onDeleted(room.id);
    } catch (err) {
      setError(errMsg(err, "Could not delete board"));
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!room} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className={dialogCls}>
        <DialogHeader>
          <DialogTitle className="text-white">Delete board?</DialogTitle>
          <DialogDescription className="text-white/60">
            “{room?.name || "Untitled board"}” and all of its recordings will be permanently deleted. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy} className="text-white/70 hover:text-white hover:bg-white/10">
            Cancel
          </Button>
          <Button onClick={confirm} disabled={busy} className="bg-red-500 text-white hover:bg-red-400">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ----------------------------- card ----------------------------- */

function RecordingsList({ roomId }: { roomId: string }) {
  const [items, setItems] = useState<RecordingSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .recordings(roomId)
      .then((r) => !cancelled && setItems(r.recordings))
      .catch((e) => !cancelled && setError(errMsg(e, "Could not load recordings")));
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  if (error) return <p className="text-xs text-red-400 pt-2">{error}</p>;
  if (!items)
    return (
      <div className="flex items-center gap-2 pt-3 text-xs text-white/50">
        <Loader2 className="h-3 w-3 animate-spin" /> Loading recordings…
      </div>
    );
  if (items.length === 0) return <p className="text-xs text-white/50 pt-3">No recordings yet.</p>;
  return (
    <ul className="mt-3 space-y-1.5 border-t border-white/10 pt-3">
      {items.map((r) => (
        <li key={r.id}>
          <a
            href={`/replay/${encodeURIComponent(r.id)}`}
            className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 text-xs hover:bg-yellow-400/10 transition-colors"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Play className="h-3 w-3 shrink-0 text-yellow-400" />
              <span className="truncate text-white/90">{r.name || "Recording"}</span>
            </span>
            <span className="shrink-0 text-white/50">
              {new Date(r.startedAt).toLocaleDateString()} · {fmtDuration(r.durationMs)}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function BoardCard(props: {
  room: RoomSummary;
  currentUserId: string | undefined;
  index: number;
  reduce: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { room, currentUserId, index, reduce, onOpen, onRename, onDelete } = props;
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showRecs, setShowRecs] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const role = roleStyle(room.role);
  const isOwner = room.role === "OWNER";

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${room.id}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
    setMenu(false);
  };

  return (
    <motion.div
      layout={!reduce}
      initial={{ opacity: 0, y: reduce ? 0 : 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: reduce ? 1 : 0.95 }}
      transition={{ duration: 0.4, delay: Math.min(index, 8) * 0.05 }}
      whileHover={reduce ? undefined : { y: -4 }}
      className="group relative rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-md transition-colors hover:border-yellow-400/40 hover:bg-white/[0.07]"
    >
      <div className="flex items-start justify-between gap-3">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/50 rounded-md">
          <h3 className="truncate text-lg font-semibold text-white group-hover:text-yellow-200 transition-colors">
            {room.name || "Untitled board"}
          </h3>
          <p className="mt-1 text-xs text-white/50">
            {room.owner.id !== currentUserId ? `by ${room.owner.username}` : "by you"}
          </p>
        </button>

        <div className="relative flex items-center gap-2" ref={menuRef}>
          <Badge variant="outline" className={`border ${role.cls}`}>
            {role.label}
          </Badge>
          <button
            type="button"
            aria-label="Board actions"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
            className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white transition-colors"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.12 }}
                className="absolute right-0 top-full z-20 mt-2 w-44 overflow-hidden rounded-xl border border-white/10 bg-zinc-950/95 p-1 shadow-2xl backdrop-blur-xl"
              >
                <MenuItem icon={<Link2 className="h-4 w-4" />} label="Copy link" onClick={copy} />
                {isOwner && (
                  <>
                    <MenuItem
                      icon={<Pencil className="h-4 w-4" />}
                      label="Rename"
                      onClick={() => {
                        setMenu(false);
                        onRename();
                      }}
                    />
                    <MenuItem
                      icon={<Trash2 className="h-4 w-4" />}
                      label="Delete"
                      danger
                      onClick={() => {
                        setMenu(false);
                        onDelete();
                      }}
                    />
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/60">
        <span className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" /> {room.members}
        </span>
        <span className="flex items-center gap-1.5">
          <Shapes className="h-3.5 w-3.5" /> {room.elements}
        </span>
        <span className="flex items-center gap-1.5">
          <Video className="h-3.5 w-3.5" /> {room.recordings}
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between text-xs text-white/40">
        <span className="flex items-center gap-1.5">
          <Clock className="h-3 w-3" /> Updated {timeAgo(room.updatedAt)}
        </span>
        {copied && (
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-1 text-emerald-300">
            <Check className="h-3 w-3" /> Link copied
          </motion.span>
        )}
      </div>

      {room.recordings > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowRecs((v) => !v)}
            className="text-xs font-medium text-yellow-400 hover:text-yellow-300 transition-colors"
          >
            {showRecs ? "Hide recordings" : `Recordings (${room.recordings})`}
          </button>
          {showRecs && <RecordingsList roomId={room.id} />}
        </div>
      )}
    </motion.div>
  );
}

function MenuItem(props: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
        props.danger ? "text-red-400 hover:bg-red-500/10" : "text-white/80 hover:bg-white/10 hover:text-white"
      }`}
    >
      {props.icon}
      {props.label}
    </button>
  );
}

/* ----------------------------- page ----------------------------- */

export default function Dashboard() {
  const router = useRouter();
  const reduce = useReducedMotion() ?? false;
  const { user, loading: userLoading } = useUser();

  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [renaming, setRenaming] = useState<RoomSummary | null>(null);
  const [deleting, setDeleting] = useState<RoomSummary | null>(null);

  const load = useCallback(async () => {
    setError("");
    setRooms(null);
    try {
      const { rooms } = await api.rooms();
      setRooms(rooms);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return; // useUser redirects
      setError(errMsg(e, "Could not load your boards"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!rooms) return [];
    const q = query.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter((r) => (r.name || "Untitled board").toLowerCase().includes(q));
  }, [rooms, query]);

  const initial = (user?.username ?? "?").charAt(0).toUpperCase();

  return (
    <div className="relative min-h-screen overflow-hidden bg-black text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(250,204,21,0.12),transparent_55%)]"
      />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/60 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-yellow-400 to-yellow-600 shadow-lg shadow-yellow-500/20">
              <Palette className="h-5 w-5 text-black" />
            </div>
            <span className="bg-gradient-to-r from-white to-yellow-200 bg-clip-text text-xl font-bold text-transparent">
              CanvasCraft
            </span>
          </div>
          <div className="flex items-center gap-3">
            {userLoading ? (
              <div className="h-8 w-28 animate-pulse rounded-full bg-white/10" />
            ) : (
              user && (
                <div className="flex items-center gap-2">
                  <Avatar className="h-8 w-8 border border-yellow-400/40">
                    <AvatarFallback className="bg-yellow-400/20 text-sm font-semibold text-yellow-300">{initial}</AvatarFallback>
                  </Avatar>
                  <span className="hidden text-sm text-white/80 sm:inline">{user.username}</span>
                </div>
              )
            )}
            <ThemeToggle />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void logout()}
              className="text-white/70 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6">
        {/* Title + actions */}
        <motion.div
          initial={{ opacity: 0, y: reduce ? 0 : 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between"
        >
          <div>
            <h1 className="bg-gradient-to-r from-white to-yellow-200 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl">
              Your boards
            </h1>
            <p className="mt-2 text-sm text-white/50">Create, join and revisit your collaborative canvases.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => setShowCreate(true)} className={primaryBtn}>
              <Plus className="h-4 w-4" /> New board
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowJoin(true)}
              className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
            >
              <LogIn className="h-4 w-4" /> Join board
            </Button>
          </div>
        </motion.div>

        {/* Search */}
        <div className="relative mt-8 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search boards…"
            aria-label="Search boards"
            className={`${fieldCls} pl-9`}
          />
        </div>

        {/* Content */}
        <div className="mt-8">
          {error ? (
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-red-500/20 bg-red-500/5 py-16 text-center">
              <AlertTriangle className="h-8 w-8 text-red-400" />
              <p className="text-sm text-white/80">{error}</p>
              <Button variant="outline" onClick={() => void load()} className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white">
                Retry
              </Button>
            </div>
          ) : rooms === null ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-44 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
              ))}
            </div>
          ) : rooms.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, scale: reduce ? 1 : 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] py-20 text-center"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-yellow-400/10">
                <Palette className="h-7 w-7 text-yellow-400" />
              </div>
              <h2 className="text-xl font-semibold">No boards yet</h2>
              <p className="max-w-sm text-sm text-white/50">Create your first board and invite your team, or join one with a link.</p>
              <Button onClick={() => setShowCreate(true)} className={primaryBtn}>
                <Plus className="h-4 w-4" /> Create your first board
              </Button>
            </motion.div>
          ) : filtered.length === 0 ? (
            <p className="py-16 text-center text-sm text-white/50">No boards match “{query}”.</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <AnimatePresence mode="popLayout">
                {filtered.map((room, i) => (
                  <BoardCard
                    key={room.id}
                    room={room}
                    index={i}
                    reduce={reduce}
                    currentUserId={user?.id}
                    onOpen={() => router.push(`/room/${room.id}`)}
                    onRename={() => setRenaming(room)}
                    onDelete={() => setDeleting(room)}
                  />
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </main>

      <NameDialog
        open={showCreate}
        title="New board"
        description="Give your board a name. You can rename it later."
        submitLabel="Create"
        initial=""
        onClose={() => setShowCreate(false)}
        onSubmit={async (name) => {
          const { room } = await api.createRoom(name);
          router.push(`/room/${room.id}`);
        }}
      />
      <NameDialog
        open={!!renaming}
        title="Rename board"
        description="Choose a new name for this board."
        submitLabel="Save"
        initial={renaming?.name ?? ""}
        onClose={() => setRenaming(null)}
        onSubmit={async (name) => {
          if (!renaming) return;
          await api.renameRoom(renaming.id, name);
          setRooms((prev) => prev && prev.map((r) => (r.id === renaming.id ? { ...r, name } : r)));
          setRenaming(null);
        }}
      />
      <JoinDialog open={showJoin} onClose={() => setShowJoin(false)} onJoined={(id) => router.push(`/room/${id}`)} />
      <DeleteDialog
        room={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(id) => {
          setRooms((prev) => prev && prev.filter((r) => r.id !== id));
          setDeleting(null);
        }}
      />
    </div>
  );
}
