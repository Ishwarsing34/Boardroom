"use client";

import { motion } from "framer-motion";
import {
  Circle,
  Eraser,
  Hand,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Square,
  Type,
  type LucideIcon,
} from "lucide-react";
import { Fragment } from "react";
import type { Tool } from "./Board";
import { Tooltip } from "./Tooltip";

export interface ToolbarProps {
  tool: Tool;
  onToolChange: (t: Tool) => void;
}

interface ToolDef {
  id: Tool;
  label: string;
  key: string;
  Icon: LucideIcon;
  rotate?: number;
}

const GROUPS: ToolDef[][] = [
  [
    { id: "select", label: "Select", key: "V", Icon: MousePointer2 },
    { id: "hand", label: "Hand", key: "H", Icon: Hand },
  ],
  [{ id: "pen", label: "Pen", key: "P", Icon: Pencil }],
  [
    { id: "rect", label: "Rectangle", key: "R", Icon: Square },
    { id: "ellipse", label: "Ellipse", key: "O", Icon: Circle },
    { id: "line", label: "Line", key: "L", Icon: Minus, rotate: -45 },
    { id: "arrow", label: "Arrow", key: "A", Icon: MoveUpRight },
  ],
  [{ id: "text", label: "Text", key: "T", Icon: Type }],
  [{ id: "eraser", label: "Eraser", key: "E", Icon: Eraser }],
];

export default function Toolbar({ tool, onToolChange }: ToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className="flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/80 p-1.5 shadow-2xl shadow-black/40 backdrop-blur-xl [scrollbar-width:none]"
    >
      {GROUPS.map((group, gi) => (
        <Fragment key={gi}>
          {gi > 0 && <span aria-hidden className="mx-0.5 h-6 w-px shrink-0 bg-white/10" />}
          {group.map(({ id, label, key, Icon, rotate }) => {
            const active = tool === id;
            return (
              <Tooltip key={id} label={label} shortcut={key}>
                <button
                  type="button"
                  aria-label={`${label} (${key})`}
                  aria-pressed={active}
                  onClick={() => onToolChange(id)}
                  className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-yellow-400/60 ${
                    active ? "text-black" : "text-white/60 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="toolbar-active"
                      className="absolute inset-0 rounded-xl bg-yellow-400"
                      transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    />
                  )}
                  <Icon
                    className="relative h-[18px] w-[18px]"
                    style={rotate ? { transform: `rotate(${rotate}deg)` } : undefined}
                  />
                  <span
                    aria-hidden
                    className={`absolute bottom-0.5 right-1 hidden text-[9px] font-medium leading-none md:block ${
                      active ? "text-black/60" : "text-white/30"
                    }`}
                  >
                    {key}
                  </span>
                </button>
              </Tooltip>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}
