"use client";
import { sanitizeElementData, type BoardElement, type ElementType } from "@repo/common";
import type { Canvas, FabricObject } from "fabric";

/** Fabric objects carry the board element id here. */
export type BoardObject = FabricObject & { boardId?: string; zIndexValue?: number };

export const BOARD_BG = "#09090b";

/* Default ink is near-black on the light board and near-white on the dark one. Strokes drawn in
   either ink are shown in the viewer's ink, so a board drawn in one theme stays readable in the other. */
const INKS = new Set(["#18181b", "#fafafa", "#09090b", "#000000", "#ffffff", "#000", "#fff"]);
export const isLightTheme = () => typeof document !== "undefined" && !document.documentElement.classList.contains("dark");
export function adaptInk(obj: FabricObject, light = isLightTheme()) {
  const ink = light ? "#18181b" : "#fafafa";
  for (const prop of ["stroke", "fill"] as const) {
    const v = obj[prop];
    if (typeof v === "string" && v !== ink && INKS.has(v.toLowerCase())) obj.set(prop, ink);
  }
}
export function adaptAllInk(canvas: Canvas, light = isLightTheme()) {
  for (const o of canvas.getObjects()) adaptInk(o, light);
  canvas.requestRenderAll();
}

export function idOf(obj: FabricObject): string | undefined {
  return (obj as BoardObject).boardId;
}

export function findById(canvas: Canvas, id: string): BoardObject | undefined {
  return canvas.getObjects().find((o) => idOf(o) === id) as BoardObject | undefined;
}

/** Serialize a Fabric object into the wire format. */
export function serialize(obj: BoardObject): BoardElement | null {
  const id = obj.boardId;
  if (!id) return null;
  const data = obj.toObject() as Record<string, unknown>;
  const type = data.type as ElementType;
  const clean = sanitizeElementData(type, data);
  if (!clean) return null;
  return { id, type, data: clean, zIndex: obj.zIndexValue ?? 0 };
}

/** Build a Fabric object from a (re-sanitized) element. */
export async function materialize(el: BoardElement): Promise<BoardObject | null> {
  const clean = sanitizeElementData(el.type, el.data);
  if (!clean) return null;
  const { util } = await import("fabric");
  try {
    const [obj] = (await util.enlivenObjects([clean])) as BoardObject[];
    if (!obj) return null;
    obj.boardId = el.id;
    obj.zIndexValue = el.zIndex ?? 0;
    return obj;
  } catch (err) {
    console.warn("Could not build element", el.id, err);
    return null;
  }
}

function insertSorted(canvas: Canvas, obj: BoardObject) {
  const objs = canvas.getObjects() as BoardObject[];
  const z = obj.zIndexValue ?? 0;
  let index = objs.length;
  for (let i = 0; i < objs.length; i++) {
    if ((objs[i]!.zIndexValue ?? 0) > z) {
      index = i;
      break;
    }
  }
  canvas.insertAt(index, obj);
}

/**
 * Apply one element upsert. Keeps the object's stacking position and,
 * where possible, updates it in place instead of replacing it.
 */
export async function applyUpsert(
  canvas: Canvas,
  el: BoardElement,
  decorate?: (obj: BoardObject) => void,
): Promise<void> {
  const existing = findById(canvas, el.id);
  const obj = await materialize(el);
  if (!obj) return;
  decorate?.(obj);
  // The element may have been changed or removed while we were building it.
  const current = findById(canvas, el.id);
  if (current) {
    const index = canvas.getObjects().indexOf(current);
    const wasActive = canvas.getActiveObjects().includes(current);
    if (wasActive) canvas.discardActiveObject();
    canvas.remove(current);
    canvas.insertAt(index, obj);
  } else if (!existing) {
    insertSorted(canvas, obj);
  } else {
    insertSorted(canvas, obj);
  }
  canvas.requestRenderAll();
}

export function applyDelete(canvas: Canvas, ids: string[]) {
  const set = new Set(ids);
  const doomed = canvas.getObjects().filter((o) => set.has(idOf(o) ?? ""));
  if (doomed.some((o) => canvas.getActiveObjects().includes(o))) canvas.discardActiveObject();
  canvas.remove(...doomed);
  canvas.requestRenderAll();
}

export function applyClear(canvas: Canvas) {
  canvas.discardActiveObject();
  canvas.remove(...canvas.getObjects());
  canvas.requestRenderAll();
}

/** Replace the whole board with these elements (in z order). */
export async function loadElements(
  canvas: Canvas,
  elements: BoardElement[],
  decorate?: (obj: BoardObject) => void,
) {
  const built = (await Promise.all(elements.map(materialize))).filter(Boolean) as BoardObject[];
  canvas.discardActiveObject();
  canvas.remove(...canvas.getObjects());
  built.sort((a, b) => (a.zIndexValue ?? 0) - (b.zIndexValue ?? 0));
  for (const obj of built) {
    decorate?.(obj);
    canvas.add(obj);
  }
  canvas.requestRenderAll();
}

/** Arrow as one Path: a shaft plus a two-stroke head at (x2, y2). */
export function arrowPath(x1: number, y1: number, x2: number, y2: number, width: number) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.max(12, width * 4);
  const a1 = angle + Math.PI - Math.PI / 7;
  const a2 = angle + Math.PI + Math.PI / 7;
  const hx1 = x2 + head * Math.cos(a1);
  const hy1 = y2 + head * Math.sin(a1);
  const hx2 = x2 + head * Math.cos(a2);
  const hy2 = y2 + head * Math.sin(a2);
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M ${r(x1)} ${r(y1)} L ${r(x2)} ${r(y2)} M ${r(hx1)} ${r(hy1)} L ${r(x2)} ${r(y2)} L ${r(hx2)} ${r(hy2)}`;
}

/** Fit all content in view (used by replay and "zoom to fit"). */
export function zoomToFit(canvas: Canvas, padding = 80) {
  const objs = canvas.getObjects();
  if (objs.length === 0) {
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    return;
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const o of objs) {
    const b = o.getBoundingRect();
    // getBoundingRect is in viewport space; undo the current transform.
    const vt = canvas.viewportTransform;
    const z = vt[0];
    const x = (b.left - vt[4]) / z;
    const y = (b.top - vt[5]) / z;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + b.width / z);
    maxY = Math.max(maxY, y + b.height / z);
  }
  const w = canvas.getWidth();
  const h = canvas.getHeight();
  const zoom = Math.min(2, Math.max(0.1, Math.min((w - padding * 2) / (maxX - minX || 1), (h - padding * 2) / (maxY - minY || 1))));
  const tx = (w - (maxX - minX) * zoom) / 2 - minX * zoom;
  const ty = (h - (maxY - minY) * zoom) / 2 - minY * zoom;
  canvas.setViewportTransform([zoom, 0, 0, zoom, tx, ty]);
  canvas.requestRenderAll();
}
