"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import type { BoardStyle } from "./Board";
import { Tooltip } from "./Tooltip";

export interface StylePanelProps {
  style: BoardStyle;
  onChange: (s: BoardStyle) => void;
}

const COLORS = ["#fafafa", "#18181b", "#facc15", "#f97316", "#ef4444", "#ec4899", "#a855f7", "#3b82f6", "#22c55e"];
const FILLS = COLORS.map((c) => `${c}4d`);
const WIDTHS: { value: number; label: string }[] = [
  { value: 2, label: "Thin" },
  { value: 4, label: "Medium" },
  { value: 8, label: "Bold" },
];

const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60";

function Swatch({
  color,
  active,
  label,
  onClick,
  none,
}: {
  color: string;
  active: boolean;
  label: string;
  onClick: () => void;
  none?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`relative h-7 w-7 overflow-hidden rounded-lg border transition-transform hover:scale-110 ${focusRing} ${
        active ? "border-yellow-400 ring-2 ring-yellow-400/50" : "border-white/20"
      }`}
      style={
        none
          ? { backgroundImage: "repeating-conic-gradient(#52525b 0% 25%, #27272a 0% 50%)", backgroundSize: "8px 8px" }
          : { backgroundColor: color }
      }
    >
      {none && <span aria-hidden className="absolute left-0 top-1/2 h-px w-full -rotate-45 bg-red-500" />}
    </button>
  );
}

export default function StylePanel({ style, onChange }: StylePanelProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const customValue = /^#[0-9a-f]{6}$/i.test(style.stroke) ? style.stroke : "#ffffff";

  return (
    <div ref={ref} className="relative">
      <Tooltip label="Style">
        <button
          type="button"
          aria-label="Stroke and fill style"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className={`flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-zinc-900/80 shadow-2xl shadow-black/40 backdrop-blur-xl transition-colors hover:bg-zinc-800/80 ${focusRing}`}
        >
          <span
            className="h-6 w-6 rounded-full border border-white/30"
            style={{ backgroundColor: style.fill || "transparent", boxShadow: `inset 0 0 0 3px ${style.stroke}` }}
          />
        </button>
      </Tooltip>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Style options"
            initial={{ opacity: 0, scale: 0.95, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 6 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="absolute left-0 top-full z-50 mt-2 w-64 origin-top-left space-y-4 rounded-2xl border border-white/10 bg-zinc-900/90 p-4 shadow-2xl shadow-black/40 backdrop-blur-xl"
          >
            <section>
              <h3 className="mb-2 text-xs font-medium text-white/60">Stroke</h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {COLORS.map((c) => (
                  <Swatch
                    key={c}
                    color={c}
                    label={`Stroke ${c}`}
                    active={style.stroke.toLowerCase() === c}
                    onClick={() => onChange({ ...style, stroke: c })}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom stroke colour"
                  value={customValue}
                  onChange={(e) => onChange({ ...style, stroke: e.target.value })}
                  className={`h-7 w-7 cursor-pointer rounded-lg border border-white/20 bg-transparent p-0 ${focusRing}`}
                />
              </div>
            </section>
            <section>
              <h3 className="mb-2 text-xs font-medium text-white/60">Fill</h3>
              <div className="flex flex-wrap gap-1.5">
                <Swatch
                  none
                  color=""
                  label="No fill"
                  active={style.fill === ""}
                  onClick={() => onChange({ ...style, fill: "" })}
                />
                {FILLS.map((c) => (
                  <Swatch
                    key={c}
                    color={c}
                    label={`Fill ${c}`}
                    active={style.fill.toLowerCase() === c}
                    onClick={() => onChange({ ...style, fill: c })}
                  />
                ))}
              </div>
            </section>
            <section>
              <h3 className="mb-2 text-xs font-medium text-white/60">Stroke width</h3>
              <div role="group" aria-label="Stroke width" className="grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1">
                {WIDTHS.map((w) => {
                  const active = style.width === w.value;
                  return (
                    <button
                      key={w.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange({ ...style, width: w.value })}
                      className={`flex flex-col items-center gap-1.5 rounded-lg px-1 py-1.5 text-[11px] transition-colors ${focusRing} ${
                        active ? "bg-yellow-400 text-black" : "text-white/60 hover:bg-white/10"
                      }`}
                    >
                      <span
                        aria-hidden
                        className="w-8 rounded-full bg-current"
                        style={{ height: w.value }}
                      />
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
