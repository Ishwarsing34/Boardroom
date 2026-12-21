"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Maximize, Pause, Play } from "lucide-react";
import type { Canvas as FabricCanvas } from "fabric";
import { api, ApiError, type RecordingFull } from "~/lib/api";
import ThemeToggle from "~/components/theme/ThemeToggle";
import { useTheme } from "~/lib/useTheme";
import { adaptAllInk, adaptInk, zoomToFit } from "~/lib/boardOps";
import { SPEEDS, usePlayback } from "./usePlayback";

const GLASS = "bg-zinc-900/80 backdrop-blur-xl border border-white/10 rounded-2xl";
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 6;
const MAX_TICKS = 300;

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function ReplayView({ recordingId }: { recordingId: string }) {
  const [recording, setRecording] = useState<RecordingFull | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setRecording(null);
    api
      .recording(recordingId)
      .then((r) => !cancelled && setRecording(r.recording))
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError) setError({ status: err.status, message: err.message });
        else setError({ status: 0, message: err instanceof Error ? err.message : "Something went wrong" });
      });
    return () => {
      cancelled = true;
    };
  }, [recordingId, attempt]);

  if (error) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-zinc-950 text-zinc-200">
        {error.status === 404 ? (
          <>
            <p className="text-lg font-medium">Recording not found</p>
            <Link href="/dashboard" className="rounded-xl bg-yellow-400 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-yellow-300">
              Back to dashboard
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm text-zinc-400">{error.message}</p>
            <button
              onClick={() => setAttempt((a) => a + 1)}
              className="rounded-xl bg-yellow-400 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-yellow-300"
            >
              Retry
            </button>
          </>
        )}
      </div>
    );
  }

  if (!recording) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-zinc-950">
        <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
      </div>
    );
  }

  return <Player recording={recording} />;
}

function Player({ recording }: { recording: RecordingFull }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasElRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<FabricCanvas | null>(null);
  const { theme } = useTheme();
  useEffect(() => {
    if (canvasRef.current) adaptAllInk(canvasRef.current, theme === "light");
  }, [theme]);
  const [canvasReady, setCanvasReady] = useState(false);

  const pb = usePlayback({
    canvasRef,
    snapshot: recording.snapshot,
    events: recording.events,
    durationMs: recording.durationMs,
  });
  const pbRef = useRef(pb);
  pbRef.current = pb;

  /* ---- canvas setup ---- */
  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      const { Canvas, Point } = await import("fabric");
      if (disposed || !canvasElRef.current || !containerRef.current) return;
      const container = containerRef.current;
      const canvas = new Canvas(canvasElRef.current, {
        width: container.clientWidth,
        height: container.clientHeight,
        backgroundColor: "",
        selection: false,
        skipTargetFind: true,
        renderOnAddRemove: false,
        preserveObjectStacking: true,
        stopContextMenu: true,
      });
      canvas.defaultCursor = "default";
      canvasRef.current = canvas;

      const syncGrid = () => {
        const vt = canvas.viewportTransform;
        const size = 24 * vt[0];
        container.style.backgroundSize = `${size}px ${size}px`;
        container.style.backgroundPosition = `${vt[4]}px ${vt[5]}px`;
      };

      canvas.on("object:added", ({ target }) => adaptInk(target));
      canvas.on("mouse:wheel", (opt) => {
        const e = opt.e as WheelEvent;
        e.preventDefault();
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey) {
          const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, canvas.getZoom() * 0.999 ** e.deltaY));
          canvas.zoomToPoint(new Point(e.offsetX, e.offsetY), zoom);
        } else {
          canvas.relativePan(new Point(-e.deltaX, -e.deltaY));
        }
        syncGrid();
      });

      const ro = new ResizeObserver(() => {
        canvas.setDimensions({ width: container.clientWidth, height: container.clientHeight });
        canvas.requestRenderAll();
      });
      ro.observe(container);

      (canvas as unknown as { __syncGrid: () => void }).__syncGrid = syncGrid;
      setCanvasReady(true);

      cleanup = () => {
        ro.disconnect();
        canvasRef.current = null;
        void canvas.dispose();
      };
    })();

    return () => {
      disposed = true;
      setCanvasReady(false);
      cleanup?.();
    };
  }, []);

  const fit = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    zoomToFit(canvas);
    (canvas as unknown as { __syncGrid?: () => void }).__syncGrid?.();
  }, []);

  /* ---- first load: snapshot + fit ---- */
  useEffect(() => {
    if (!canvasReady) return;
    let cancelled = false;
    void pbRef.current.reset().then(() => {
      if (!cancelled) fit();
    });
    return () => {
      cancelled = true;
    };
  }, [canvasReady, fit]);

  /* ---- keyboard ---- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && (el as HTMLInputElement).type !== "range"))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const p = pbRef.current;
      if (e.code === "Space") {
        e.preventDefault();
        p.toggle();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        p.seek(p.time - 5000);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        p.seek(p.time + 5000);
      } else if (e.key === "Home") {
        e.preventDefault();
        p.seek(0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ticks = useMemo(() => {
    const ev = recording.events;
    if (pb.duration <= 0 || ev.length === 0) return [];
    const step = Math.max(1, Math.ceil(ev.length / MAX_TICKS));
    const out: number[] = [];
    for (let i = 0; i < ev.length; i += step) out.push((ev[i]!.t / pb.duration) * 100);
    return out;
  }, [recording.events, pb.duration]);

  const pct = pb.duration > 0 ? (pb.time / pb.duration) * 100 : 0;
  const started = new Date(recording.startedAt);
  const startedLabel = Number.isNaN(started.getTime()) ? "" : started.toLocaleString();
  const subtitle = [recording.room?.name, startedLabel].filter(Boolean).join(" · ");

  const cycleSpeed = () => {
    const i = SPEEDS.indexOf(pb.speed);
    pb.setSpeed(SPEEDS[(i + 1) % SPEEDS.length]!);
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-zinc-950 text-zinc-200">
      <div
        ref={containerRef}
        className="absolute inset-0 overflow-hidden"
        style={{
          backgroundColor: "var(--board-bg)",
          backgroundImage: "radial-gradient(circle, var(--board-dot) 1px, transparent 1.2px)",
          backgroundSize: "24px 24px",
          touchAction: "none",
        }}
      >
        <canvas ref={canvasElRef} />
      </div>

      {/* Top-left pill */}
      <div className={`absolute left-4 top-4 flex items-center gap-3 px-3 py-2 ${GLASS}`}>
        <Link
          href="/dashboard"
          aria-label="Back to dashboard"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 pr-2">
          <p className="max-w-[60vw] truncate text-sm font-medium text-white">{recording.name || "Recording"}</p>
          {subtitle && <p className="max-w-[60vw] truncate text-xs text-zinc-400">{subtitle}</p>}
        </div>
        <ThemeToggle className="h-8 w-8 rounded-lg" />
      </div>

      {recording.events.length === 0 && (
        <div className={`absolute left-1/2 top-4 -translate-x-1/2 px-4 py-2 text-xs text-zinc-300 ${GLASS}`}>
          Nothing changed during this recording
        </div>
      )}

      {/* Controls */}
      <div className={`absolute bottom-6 left-1/2 flex w-[min(720px,calc(100vw-2rem))] -translate-x-1/2 items-center gap-3 px-4 py-3 ${GLASS}`}>
        <button
          onClick={pb.toggle}
          aria-label={pb.playing ? "Pause" : "Play"}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
            pb.playing ? "bg-yellow-400 text-zinc-900 hover:bg-yellow-300" : "bg-white/10 text-white hover:bg-white/20"
          }`}
        >
          {pb.playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
        </button>

        <span className="w-[5.5rem] shrink-0 text-center font-mono text-xs tabular-nums text-zinc-300">
          {fmt(pb.time)} / {fmt(pb.duration)}
        </span>

        <div className="relative flex-1 pt-3">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-2">
            {ticks.map((left, i) => (
              <span key={i} className="absolute top-0 h-1.5 w-px bg-white/30" style={{ left: `${left}%` }} />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(1, pb.duration)}
            step={1}
            value={Math.min(pb.time, Math.max(1, pb.duration))}
            onChange={(e) => pb.seek(Number(e.target.value))}
            aria-label="Timeline"
            className="block h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-yellow-400 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-yellow-400 [&::-webkit-slider-thumb]:shadow-[0_0_0_4px_rgba(250,204,21,0.2)]"
            style={{
              background: `linear-gradient(to right, #facc15 ${pct}%, rgba(255,255,255,0.15) ${pct}%)`,
            }}
          />
        </div>

        <button
          onClick={cycleSpeed}
          aria-label="Playback speed"
          className="w-12 shrink-0 rounded-lg bg-white/10 py-1.5 text-xs font-medium tabular-nums text-white transition hover:bg-white/20"
        >
          {pb.speed}×
        </button>
        <button
          onClick={fit}
          aria-label="Fit to screen"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Maximize className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
