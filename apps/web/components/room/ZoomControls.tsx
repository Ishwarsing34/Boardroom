"use client";

import { Maximize, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { Tooltip } from "./Tooltip";

export interface ZoomControlsProps {
  zoom: number; // 1 = 100%
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onFit: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  showHistory: boolean;
}

const pill =
  "flex items-center gap-0.5 rounded-2xl border border-white/10 bg-zinc-900/80 p-1 shadow-2xl shadow-black/40 backdrop-blur-xl";
const btn =
  "flex h-9 w-9 items-center justify-center rounded-xl text-white/70 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-yellow-400/60 disabled:pointer-events-none disabled:opacity-30";

export default function ZoomControls(p: ZoomControlsProps) {
  return (
    <div className="flex items-center gap-2">
      <div className={pill}>
        <Tooltip label="Zoom out" shortcut="−" side="top">
          <button type="button" aria-label="Zoom out" className={btn} onClick={p.onZoomOut}>
            <Minus className="h-4 w-4" />
          </button>
        </Tooltip>
        <Tooltip label="Reset to 100%" side="top">
          <button
            type="button"
            aria-label={`Zoom ${Math.round(p.zoom * 100)}%, click to reset`}
            onClick={p.onReset}
            className="h-9 min-w-[3.25rem] rounded-xl px-1 text-xs font-medium tabular-nums text-white/80 outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-yellow-400/60"
          >
            {Math.round(p.zoom * 100)}%
          </button>
        </Tooltip>
        <Tooltip label="Zoom in" shortcut="+" side="top">
          <button type="button" aria-label="Zoom in" className={btn} onClick={p.onZoomIn}>
            <Plus className="h-4 w-4" />
          </button>
        </Tooltip>
        <Tooltip label="Fit to content" shortcut="Shift+1" side="top">
          <button type="button" aria-label="Fit to content" className={btn} onClick={p.onFit}>
            <Maximize className="h-4 w-4" />
          </button>
        </Tooltip>
      </div>
      {p.showHistory && (
        <div className={pill}>
          <Tooltip label="Undo" shortcut="Ctrl+Z" side="top">
            <button type="button" aria-label="Undo" className={btn} disabled={!p.canUndo} onClick={p.onUndo}>
              <Undo2 className="h-4 w-4" />
            </button>
          </Tooltip>
          <Tooltip label="Redo" shortcut="Ctrl+Shift+Z" side="top">
            <button type="button" aria-label="Redo" className={btn} disabled={!p.canRedo} onClick={p.onRedo}>
              <Redo2 className="h-4 w-4" />
            </button>
          </Tooltip>
        </div>
      )}
    </div>
  );
}
