"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Circle,
  Download,
  Eye,
  MessageSquare,
  MoreHorizontal,
  Phone,
  Share2,
  Square,
  Trash2,
  Loader2,
  PhoneOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { canEdit, colorFor, type ChatMessage, type PresenceUser, type Role, type ServerMessage } from "@repo/common";
import { api, ApiError } from "~/lib/api";
import { RoomSocket, type ConnectionState } from "~/lib/roomSocket";
import { useCall } from "~/lib/useCall";
import { sounds, soundsEnabled, setSoundsEnabled } from "~/lib/sounds";
import Board, { type BoardHandle, type BoardStyle, type Tool } from "./Board";
import Toolbar from "./Toolbar";
import StylePanel from "./StylePanel";
import ZoomControls from "./ZoomControls";
import ThemeToggle from "~/components/theme/ThemeToggle";
import { useTheme } from "~/lib/useTheme";
import PresenceAvatars from "./PresenceAvatars";
import Cursors from "./Cursors";
import ChatPanel from "./ChatPanel";
import MembersDialog from "./MembersDialog";
import CallPanel from "./CallPanel";
import { ToastViewport, useToasts } from "./Toasts";
import { Tooltip } from "./Tooltip";

const glass = "pointer-events-auto rounded-2xl border border-white/10 bg-zinc-900/80 shadow-2xl shadow-black/40 backdrop-blur-xl";
const iconBtn =
  "relative flex h-9 w-9 items-center justify-center rounded-xl text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60";

function Timer({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="tabular-nums">{`${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`}</span>;
}

export default function RoomView({ roomId }: { roomId: string }) {
  const { toasts, push, dismiss } = useToasts();
  const [status, setStatus] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [socket, setSocket] = useState<RoomSocket | null>(null);
  const [conn, setConn] = useState<ConnectionState>("connecting");
  const [roomName, setRoomName] = useState<string | null>(null);
  const [role, setRole] = useState<Role>("VIEWER");
  const [me, setMe] = useState<PresenceUser | null>(null);
  const [presence, setPresence] = useState<Map<string, PresenceUser>>(new Map());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typing, setTyping] = useState<Map<string, { name: string; until: number }>>(new Map());
  const [recording, setRecording] = useState<{ id: string; startedAt: number } | null>(null);

  const [tool, setTool] = useState<Tool>("select");
  const [style, setStyle] = useState<BoardStyle>({ stroke: "#18181b", fill: "", width: 4 });
  const { theme } = useTheme();
  // The default ink follows the theme so it stays visible on the board; a picked colour is kept.
  useEffect(() => {
    const ink = theme === "light" ? "#18181b" : "#fafafa";
    setStyle((s) => (s.stroke === "#fafafa" || s.stroke === "#18181b" ? { ...s, stroke: ink } : s));
  }, [theme]);
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  const [viewport, setViewport] = useState<number[]>([1, 0, 0, 1, 0, 0]);
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [membersOpen, setMembersOpen] = useState(false);
  const [membersRefresh, setMembersRefresh] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const boardRef = useRef<BoardHandle>(null);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const meRef = useRef<PresenceUser | null>(null);
  meRef.current = me;

  const editable = canEdit(role);
  const isOwner = role === "OWNER";
  const call = useCall(socket, roomId, (m) => push(m, "info"));

  /* -------- join over HTTP, then open the socket -------- */
  useEffect(() => {
    let s: RoomSocket | null = null;
    let cancelled = false;
    api
      .joinRoom(roomId)
      .then(({ room }) => {
        if (cancelled) return;
        setRoomName(room.name);
        setRole(room.role);
        s = new RoomSocket(roomId);
        setSocket(s);
        setStatus("ready");
        s.start();
      })
      .catch((e) => {
        if (cancelled) return;
        setStatus(e instanceof ApiError && (e.status === 404 || e.status === 400) ? "notfound" : "error");
      });
    return () => {
      cancelled = true;
      s?.stop();
    };
  }, [roomId]);

  useEffect(() => socket?.onState(setConn), [socket]);

  /* -------- room events -------- */
  useEffect(() => {
    if (!socket) return;
    return socket.on((msg: ServerMessage) => {
      switch (msg.type) {
        case "joined":
          setMe(msg.you);
          setRole(msg.you.role);
          setRoomName(msg.roomName);
          setPresence(new Map(msg.presence.map((p) => [p.connId, p])));
          setMessages(msg.messages);
          setRecording(msg.recording);
          break;
        case "presence:join":
          setPresence((prev) => new Map(prev).set(msg.user.connId, msg.user));
          break;
        case "presence:leave":
          setPresence((prev) => {
            const next = new Map(prev);
            next.delete(msg.connId);
            return next;
          });
          break;
        case "chat:message":
          setMessages((prev) => (prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message]));
          setTyping((prev) => {
            if (!prev.has(msg.message.userId)) return prev;
            const next = new Map(prev);
            next.delete(msg.message.userId);
            return next;
          });
          if (msg.message.userId !== meRef.current?.userId) {
            sounds.message();
            if (!chatOpenRef.current) setUnread((u) => u + 1);
          }
          break;
        case "chat:typing":
          setTyping((prev) => new Map(prev).set(msg.userId, { name: msg.username, until: Date.now() + 3000 }));
          break;
        case "role:changed": {
          setPresence((prev) => {
            const next = new Map(prev);
            next.forEach((p, k) => p.userId === msg.userId && next.set(k, { ...p, role: msg.role }));
            return next;
          });
          if (msg.userId === meRef.current?.userId) {
            setRole(msg.role);
            setMe((m) => (m ? { ...m, role: msg.role } : m));
            push(msg.role === "EDITOR" ? "You can draw on this board now" : "You're now view-only", msg.role === "EDITOR" ? "success" : "info");
            if (msg.role === "VIEWER") setTool("select");
          }
          setMembersRefresh((n) => n + 1);
          break;
        }
        case "member:removed":
          if (msg.userId === meRef.current?.userId) {
            push("You were removed from this board", "error");
            setTimeout(() => window.location.assign("/dashboard"), 1500);
          }
          setMembersRefresh((n) => n + 1);
          break;
        case "room:deleted":
          push("This board was deleted by its owner", "error");
          setTimeout(() => window.location.assign("/dashboard"), 1500);
          break;
        case "room:renamed":
          setRoomName(msg.name);
          break;
        case "recording:started":
          setRecording({ id: msg.id, startedAt: msg.startedAt });
          push("Recording started", "info");
          break;
        case "recording:stopped":
          setRecording(null);
          push("Recording saved. Find it on your dashboard.", "success");
          break;
        case "error":
          if (msg.code !== "rate_limited" && msg.code !== "not_joined") push(msg.message, "error");
          break;
      }
    });
  }, [socket, push]);

  // Expire typing indicators.
  useEffect(() => {
    if (typing.size === 0) return;
    const t = setInterval(() => {
      const now = Date.now();
      setTyping((prev) => {
        const next = new Map([...prev].filter(([, v]) => v.until > now));
        return next.size === prev.size ? prev : next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [typing.size]);

  const everyone = useMemo(() => (me ? [me, ...presence.values()] : [...presence.values()]), [me, presence]);
  const onlineUserIds = useMemo(() => new Set(everyone.map((p) => p.userId)), [everyone]);

  const sendChat = useCallback(
    (content: string) => {
      socket?.send({ type: "chat:send", roomId, content });
      sounds.sent();
    },
    [socket, roomId],
  );
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => setSoundOn(soundsEnabled()), []);
  const sendTyping = useCallback(() => socket?.send({ type: "chat:typing", roomId }), [socket, roomId]);
  const loadOlder = useCallback(async () => {
    const oldest = messages[0];
    if (!oldest) return false;
    const { messages: older } = await api.roomMessages(roomId, oldest.createdAt);
    if (older.length === 0) return false;
    setMessages((prev) => [...older.filter((o) => !prev.some((p) => p.id === o.id)), ...prev]);
    return older.length >= 50;
  }, [messages, roomId]);

  if (status === "loading") {
    return (
      <div className="flex h-screen items-center justify-center bg-zinc-950 text-white/70">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-yellow-400" /> Opening board…
      </div>
    );
  }
  if (status !== "ready" || !socket) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-zinc-950 text-white">
        <h1 className="text-2xl font-semibold">{status === "notfound" ? "Board not found" : "Couldn't open this board"}</h1>
        <p className="text-white/60">{status === "notfound" ? "The link may be wrong, or the board was deleted." : "Check your connection and try again."}</p>
        <Link href="/dashboard" className="rounded-xl bg-yellow-400 px-4 py-2 font-medium text-black hover:bg-yellow-300">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const zoom = viewport[0] ?? 1;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-zinc-950 text-white select-none">
      <Board
        ref={boardRef}
        socket={socket}
        roomId={roomId}
        editable={editable}
        tool={tool}
        onToolChange={setTool}
        style={style}
        onViewport={setViewport}
        onHistory={setHistory}
      />
      <Cursors socket={socket} presence={presence} viewport={viewport} />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3">
        {/* Left: back, name, connection */}
        <div className={`${glass} flex min-w-0 items-center gap-1 p-1.5 pr-3`}>
          <Tooltip label="Dashboard">
            <Link href="/dashboard" className={iconBtn} aria-label="Back to dashboard">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Tooltip>
          <div className="min-w-0">
            <div className="max-w-[180px] truncate text-sm font-medium sm:max-w-[260px]">{roomName || "Untitled board"}</div>
            <div className="flex items-center gap-1.5 text-[11px] text-white/50">
              <span
                className={`h-1.5 w-1.5 rounded-full ${conn === "open" ? "bg-green-400" : conn === "closed" ? "bg-red-400" : "animate-pulse bg-yellow-400"}`}
              />
              {conn === "open" ? (isOwner ? "Owner" : editable ? "Can draw" : "View only") : conn === "closed" ? "Offline" : "Reconnecting…"}
            </div>
          </div>
        </div>

        {/* Centre: tools */}
        <div className="flex items-start gap-2">
          {editable ? (
            <>
              <div className={glass}>
                <Toolbar tool={tool} onToolChange={setTool} />
              </div>
              <div className={glass}>
                <StylePanel style={style} onChange={setStyle} />
              </div>
            </>
          ) : (
            <div className={`${glass} flex items-center gap-2 px-3 py-2 text-sm text-white/70`}>
              <Eye className="h-4 w-4 text-yellow-400" /> View only · ask the owner for drawing access
            </div>
          )}
        </div>

        {/* Right: people and actions */}
        <div className="flex items-start gap-2">
          {me && (
            <div className={`${glass} hidden p-1.5 sm:block`}>
              <PresenceAvatars users={everyone} meConnId={me.connId} />
            </div>
          )}
          <div className={`${glass} flex items-center gap-0.5 p-1.5`}>
            <Tooltip label="Toggle light / dark">
              <ThemeToggle />
            </Tooltip>
            {recording ? (
              <Tooltip label={isOwner ? "Stop recording" : "This board is being recorded"}>
                <button
                  className="flex h-9 items-center gap-1.5 rounded-xl bg-red-500/15 px-2.5 text-xs font-medium text-red-300 hover:bg-red-500/25 disabled:cursor-default"
                  onClick={() => isOwner && socket.send({ type: "recording:stop", roomId })}
                  disabled={!isOwner}
                  aria-label="Stop recording"
                >
                  <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                  <Timer since={recording.startedAt} />
                  {isOwner && <Square className="h-3 w-3 fill-current" />}
                </button>
              </Tooltip>
            ) : (
              isOwner && (
                <Tooltip label="Record this session">
                  <button className={iconBtn} onClick={() => socket.send({ type: "recording:start", roomId })} aria-label="Start recording">
                    <Circle className="h-4 w-4 text-red-400" />
                  </button>
                </Tooltip>
              )
            )}
            <Tooltip label={call.inCall ? "Leave call" : "Join video call"}>
              <button
                className={`${iconBtn} ${call.inCall ? "bg-green-500/20 text-green-300" : ""}`}
                onClick={() => (call.inCall ? call.leave() : void call.join())}
                aria-label={call.inCall ? "Leave call" : "Join video call"}
                disabled={call.joining}
              >
                {call.joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
              </button>
            </Tooltip>
            <Tooltip label="Chat">
              <button
                className={`${iconBtn} ${chatOpen ? "bg-white/10" : ""}`}
                onClick={() => {
                  setChatOpen((o) => !o);
                  setUnread(0);
                }}
                aria-label="Toggle chat"
              >
                <MessageSquare className="h-4 w-4" />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-yellow-400 px-1 text-[10px] font-bold text-black">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </button>
            </Tooltip>
            <button
              className="ml-1 flex h-9 items-center gap-1.5 rounded-xl bg-yellow-400 px-3 text-sm font-medium text-black transition-colors hover:bg-yellow-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60"
              onClick={() => setMembersOpen(true)}
            >
              <Share2 className="h-4 w-4" /> <span className="hidden md:inline">Share</span>
            </button>
            <div className="relative">
              <button className={iconBtn} onClick={() => setMenuOpen((o) => !o)} aria-label="More actions" aria-expanded={menuOpen}>
                <MoreHorizontal className="h-4 w-4" />
              </button>
              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    className={`${glass} absolute right-0 top-11 w-52 p-1.5 text-sm`}
                    onMouseLeave={() => setMenuOpen(false)}
                  >
                    <button
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-white/10"
                      onClick={() => {
                        boardRef.current?.exportPng();
                        setMenuOpen(false);
                      }}
                    >
                      <Download className="h-4 w-4" /> Export as PNG
                    </button>
                    <button
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-white/10"
                      onClick={() => {
                        setSoundsEnabled(!soundOn);
                        setSoundOn(!soundOn);
                      }}
                    >
                      {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />} Sounds {soundOn ? "on" : "off"}
                    </button>
                    {isOwner && (
                      <button
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-red-300 hover:bg-red-500/10"
                        onClick={() => {
                          setMenuOpen(false);
                          if (window.confirm("Clear the whole board for everyone? This can't be undone.")) boardRef.current?.clear();
                        }}
                      >
                        <Trash2 className="h-4 w-4" /> Clear board
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 z-20">
        <div className="pointer-events-auto">
          <ZoomControls
            zoom={zoom}
            onZoomIn={() => boardRef.current?.zoomBy(1.2)}
            onZoomOut={() => boardRef.current?.zoomBy(1 / 1.2)}
            onReset={() => boardRef.current?.resetZoom()}
            onFit={() => boardRef.current?.fit()}
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            onUndo={() => boardRef.current?.undo()}
            onRedo={() => boardRef.current?.redo()}
            showHistory={editable}
          />
        </div>
      </div>

      <AnimatePresence>
        {call.incoming && !call.inCall && (
          <motion.div
            key="incoming-call"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            role="alert"
            className={`${glass} fixed left-1/2 top-20 z-40 flex -translate-x-1/2 items-center gap-3 py-2 pl-3 pr-2 text-sm text-white`}
          >
            <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-green-500/20 text-green-400">
              <span className="absolute inset-0 animate-ping rounded-full bg-green-500/20" />
              <Phone className="h-4 w-4" />
            </span>
            <span>
              <b>{call.incoming}</b> started a call
            </span>
            <button
              className="flex h-8 items-center gap-1.5 rounded-xl bg-green-500 px-3 font-medium text-white hover:bg-green-400"
              onClick={() => void call.join()}
            >
              <Phone className="h-3.5 w-3.5" /> Join
            </button>
            <button
              className="flex h-8 w-8 items-center justify-center rounded-xl text-white/60 hover:bg-white/10 hover:text-white"
              onClick={call.dismissIncoming}
              aria-label="Dismiss call"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {call.inCall && me && (
          <CallPanel
            localStream={call.localStream}
            meName={me.username}
            meColor={me.color}
            audio={call.audio}
            video={call.video}
            screen={call.screen}
            peers={call.peers}
            colorFor={colorFor}
            onToggleAudio={call.toggleAudio}
            onToggleVideo={call.toggleVideo}
            onToggleScreen={() => void call.toggleScreen()}
            onLeave={call.leave}
          />
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute bottom-0 right-0 top-16 z-30 flex w-full justify-end sm:w-[360px]">
        <div className={`h-full w-full ${chatOpen ? "pointer-events-auto" : ""}`}>
          <ChatPanel
            open={chatOpen}
            onClose={() => setChatOpen(false)}
            messages={messages}
            meId={me?.userId ?? ""}
            typingUsers={[...typing.values()].map((t) => t.name)}
            onSend={sendChat}
            onTyping={sendTyping}
            onLoadOlder={loadOlder}
            colorFor={colorFor}
          />
        </div>
      </div>

      {me && (
        <MembersDialog
          open={membersOpen}
          onOpenChange={setMembersOpen}
          roomId={roomId}
          roomName={roomName}
          isOwner={isOwner}
          meId={me.userId}
          onlineUserIds={onlineUserIds}
          colorFor={colorFor}
          refreshKey={membersRefresh}
        />
      )}

      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
