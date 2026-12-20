"use client";
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Canvas } from "fabric";
import type { BoardElement } from "@repo/common";
import type { RecordingEventRow } from "~/lib/api";
import { applyClear, applyDelete, applyUpsert, loadElements, type BoardObject } from "~/lib/boardOps";

export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

/** Fabric objects in replay are display-only. */
export const decorateReadOnly = (obj: BoardObject) => {
  obj.selectable = false;
  obj.evented = false;
};

/** Board state at time `t`, folded in memory from the snapshot. */
function stateAt(snapshot: BoardElement[], events: RecordingEventRow[], t: number): { elements: BoardElement[]; next: number } {
  const map = new Map<string, BoardElement>(snapshot.map((e) => [e.id, e]));
  let i = 0;
  for (; i < events.length && events[i]!.t <= t; i++) {
    const p = events[i]!.payload;
    if (p.type === "element:upsert") map.set(p.element.id, p.element);
    else if (p.type === "element:delete") p.ids.forEach((id) => map.delete(id));
    else if (p.type === "board:clear") map.clear();
  }
  const elements = [...map.values()].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  return { elements, next: i };
}

interface Options {
  canvasRef: MutableRefObject<Canvas | null>;
  snapshot: BoardElement[];
  events: RecordingEventRow[];
  durationMs: number;
}

export function usePlayback({ canvasRef, snapshot, events, durationMs }: Options) {
  const duration = Math.max(durationMs, events.length ? events[events.length - 1]!.t : 0);

  const [time, setTime] = useState(0);
  const [playing, setPlayingState] = useState(false);
  const [speed, setSpeedState] = useState<Speed>(1);

  const timeRef = useRef(0);
  const playingRef = useRef(false);
  const speedRef = useRef<Speed>(1);
  const idxRef = useRef(0);
  const epochRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const rafRef = useRef(0);
  const dataRef = useRef({ snapshot, events, duration });
  dataRef.current = { snapshot, events, duration };

  const enqueue = useCallback((task: () => Promise<void> | void) => {
    const epoch = epochRef.current;
    queueRef.current = queueRef.current
      .then(async () => {
        if (epoch !== epochRef.current) return;
        await task();
      })
      .catch((err) => console.warn("Replay step failed", err));
  }, []);

  const setPlaying = useCallback((p: boolean) => {
    playingRef.current = p;
    setPlayingState(p);
  }, []);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    setPlaying(false);
  }, [setPlaying]);

  const seek = useCallback(
    (ms: number) => {
      const { snapshot, events, duration } = dataRef.current;
      const t = Math.min(duration, Math.max(0, ms));
      timeRef.current = t;
      setTime(t);
      epochRef.current++;
      const { elements, next } = stateAt(snapshot, events, t);
      idxRef.current = next;
      // Queue after any in-flight work (which is invalidated by the new epoch).
      enqueue(async () => {
        const canvas = canvasRef.current;
        if (canvas) await loadElements(canvas, elements, decorateReadOnly);
      });
    },
    [canvasRef, enqueue],
  );

  const tick = useRef<(now: number) => void>(() => {});
  const last = useRef(0);
  tick.current = (now: number) => {
    if (!playingRef.current) return;
    const { events, duration } = dataRef.current;
    const dt = now - last.current;
    last.current = now;
    const t = Math.min(duration, timeRef.current + dt * speedRef.current);
    timeRef.current = t;
    while (idxRef.current < events.length && events[idxRef.current]!.t <= t) {
      const p = events[idxRef.current]!.payload;
      idxRef.current++;
      enqueue(async () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        if (p.type === "element:upsert") await applyUpsert(canvas, p.element, decorateReadOnly);
        else if (p.type === "element:delete") applyDelete(canvas, p.ids);
        else if (p.type === "board:clear") applyClear(canvas);
      });
    }
    setTime(t);
    if (t >= duration) {
      stop();
      return;
    }
    rafRef.current = requestAnimationFrame((n) => tick.current(n));
  };

  const play = useCallback(() => {
    if (playingRef.current) return;
    if (timeRef.current >= dataRef.current.duration) seek(0);
    setPlaying(true);
    last.current = performance.now();
    rafRef.current = requestAnimationFrame((n) => tick.current(n));
  }, [seek, setPlaying]);

  const pause = useCallback(() => stop(), [stop]);
  const toggle = useCallback(() => (playingRef.current ? stop() : play()), [play, stop]);

  const setSpeed = useCallback((s: Speed) => {
    speedRef.current = s;
    setSpeedState(s);
  }, []);

  /** Reset to the start with the snapshot (call once the canvas is ready). */
  const reset = useCallback(async () => {
    stop();
    seek(0);
    await queueRef.current;
  }, [seek, stop]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      epochRef.current++;
    },
    [],
  );

  return { time, duration, playing, speed, play, pause, toggle, seek, setSpeed, reset };
}
