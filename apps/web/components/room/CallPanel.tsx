"use client";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Mic, MicOff, Video, VideoOff, MonitorUp, PhoneOff, Minimize2, Maximize2 } from "lucide-react";
import type { RemotePeer } from "~/lib/useCall";

function Tile({ stream, name, muted, videoOn, audioOn, color, mirrored, speaking }: {
  stream: MediaStream | null;
  name: string;
  muted?: boolean;
  videoOn: boolean;
  audioOn: boolean;
  color: string;
  mirrored?: boolean;
  speaking?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  const hasVideo = videoOn && !!stream?.getVideoTracks().some((t) => t.readyState === "live");
  return (
    <div className={`relative aspect-video overflow-hidden rounded-xl bg-zinc-900 ring-1 ${speaking ? "ring-yellow-400" : "ring-white/10"}`}>
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className={`h-full w-full object-cover ${mirrored ? "-scale-x-100" : ""} ${hasVideo ? "" : "opacity-0"}`}
      />
      {!hasVideo && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full text-lg font-semibold text-black" style={{ background: color }}>
            {name.slice(0, 1).toUpperCase()}
          </div>
        </div>
      )}
      <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] text-white backdrop-blur">
        {!audioOn && <MicOff className="h-3 w-3 text-red-400" aria-label="muted" />}
        <span className="max-w-[110px] truncate">{name}</span>
      </div>
    </div>
  );
}

export interface CallPanelProps {
  localStream: MediaStream | null;
  meName: string;
  meColor: string;
  audio: boolean;
  video: boolean;
  screen: boolean;
  peers: Map<string, RemotePeer>;
  colorFor: (userId: string) => string;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleScreen: () => void;
  onLeave: () => void;
}

export default function CallPanel(p: CallPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const peers = [...p.peers.values()];
  const btn = "flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60";
  return (
    <motion.div
      drag
      dragMomentum={false}
      initial={{ opacity: 0, y: 30, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 30, scale: 0.95 }}
      className="pointer-events-auto absolute bottom-20 right-4 z-30 w-[300px] cursor-grab rounded-2xl border border-white/10 bg-zinc-950/85 p-2 shadow-2xl shadow-black/50 backdrop-blur-xl active:cursor-grabbing"
    >
      <div className="mb-2 flex items-center justify-between px-1 text-xs text-white/60">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 animate-pulse rounded-full bg-green-400" /> In call · {peers.length + 1}
        </span>
        <button className="rounded p-1 hover:bg-white/10" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Expand call" : "Collapse call"}>
          {collapsed ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
        </button>
      </div>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className={`grid max-h-[50vh] gap-2 overflow-y-auto ${peers.length >= 1 ? "grid-cols-2" : "grid-cols-1"}`}>
              <Tile stream={p.localStream} name={`${p.meName} (you)`} muted videoOn={p.video || p.screen} audioOn={p.audio} color={p.meColor} mirrored={!p.screen} />
              {peers.map((peer) => (
                <Tile
                  key={peer.connId}
                  stream={peer.stream}
                  name={peer.connection === "connected" || peer.stream ? peer.username : `${peer.username} · connecting`}
                  videoOn={peer.video || peer.screen}
                  audioOn={peer.audio}
                  color={p.colorFor(peer.userId)}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-2 flex items-center justify-center gap-2" onPointerDownCapture={(e) => e.stopPropagation()}>
        <button className={`${btn} ${p.audio ? "bg-white/10 hover:bg-white/20" : "bg-red-500/90 hover:bg-red-500"}`} onClick={p.onToggleAudio} aria-label={p.audio ? "Mute" : "Unmute"}>
          {p.audio ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
        </button>
        <button className={`${btn} ${p.video ? "bg-white/10 hover:bg-white/20" : "bg-red-500/90 hover:bg-red-500"}`} onClick={p.onToggleVideo} aria-label={p.video ? "Turn camera off" : "Turn camera on"}>
          {p.video ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
        </button>
        <button className={`${btn} ${p.screen ? "bg-yellow-400 text-black" : "bg-white/10 hover:bg-white/20"}`} onClick={p.onToggleScreen} aria-label={p.screen ? "Stop sharing" : "Share screen"}>
          <MonitorUp className="h-4 w-4" />
        </button>
        <button className={`${btn} w-14 bg-red-600 hover:bg-red-500`} onClick={p.onLeave} aria-label="Leave call">
          <PhoneOff className="h-4 w-4" />
        </button>
      </div>
    </motion.div>
  );
}
