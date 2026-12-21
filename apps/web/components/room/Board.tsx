"use client";
import { boardBackground, useTheme } from "~/lib/useTheme";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { Canvas as FabricCanvas, FabricObject, TPointerEventInfo, TPointerEvent } from "fabric";
import type { BoardElement, ServerMessage } from "@repo/common";
import type { RoomSocket } from "~/lib/roomSocket";
import {
  adaptAllInk,
  adaptInk,
  applyClear,
  applyDelete,
  applyUpsert,
  arrowPath,
  findById,
  idOf,
  loadElements,
  serialize,
  zoomToFit,
  type BoardObject,
} from "~/lib/boardOps";

export type Tool = "select" | "hand" | "pen" | "rect" | "ellipse" | "line" | "arrow" | "text" | "eraser";

export interface BoardStyle {
  stroke: string;
  /** "" means no fill. */
  fill: string;
  width: number;
}

export interface BoardHandle {
  undo(): void;
  redo(): void;
  clear(): void;
  deleteSelected(): void;
  exportPng(): void;
  zoomBy(factor: number): void;
  resetZoom(): void;
  fit(): void;
}

interface Props {
  socket: RoomSocket;
  roomId: string;
  editable: boolean;
  tool: Tool;
  onToolChange: (t: Tool) => void;
  style: BoardStyle;
  onViewport?: (vt: number[]) => void;
  onHistory?: (h: { canUndo: boolean; canRedo: boolean }) => void;
  onSelection?: (count: number) => void;
}

type HistoryEntry = { id: string; before: BoardElement | null; after: BoardElement | null };

const SHAPE_TOOLS = new Set<Tool>(["rect", "ellipse", "line", "arrow"]);
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 6;
const newId = () => crypto.randomUUID();

const Board = forwardRef<BoardHandle, Props>(function Board(props, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasElRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<FabricCanvas | null>(null);
  const { theme } = useTheme();
  const propsRef = useRef(props);
  propsRef.current = props;

  // Last known state of every element (for undo and change detection).
  const known = useRef(new Map<string, BoardElement>());
  const undoStack = useRef<HistoryEntry[][]>([]);
  const redoStack = useRef<HistoryEntry[][]>([]);
  const apiRef = useRef<BoardHandle | null>(null);

  useImperativeHandle(ref, () => ({
    undo: () => apiRef.current?.undo(),
    redo: () => apiRef.current?.redo(),
    clear: () => apiRef.current?.clear(),
    deleteSelected: () => apiRef.current?.deleteSelected(),
    exportPng: () => apiRef.current?.exportPng(),
    zoomBy: (f) => apiRef.current?.zoomBy(f),
    resetZoom: () => apiRef.current?.resetZoom(),
    fit: () => apiRef.current?.fit(),
  }));

  /* ------------------------------ Setup ------------------------------ */
  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      const fabric = await import("fabric");
      if (disposed || !canvasElRef.current || !containerRef.current) return;
      const { Canvas, Rect, Ellipse, Line, Path, IText, PencilBrush, Point, ActiveSelection } = fabric;

      const container = containerRef.current;
      const canvas = new Canvas(canvasElRef.current, {
        width: container.clientWidth,
        height: container.clientHeight,
        backgroundColor: "",
        preserveObjectStacking: true,
        stopContextMenu: true,
        fireMiddleClick: true,
        selectionColor: "rgba(250, 204, 21, 0.08)",
        selectionBorderColor: "rgba(250, 204, 21, 0.8)",
        selectionLineWidth: 1,
      });
      canvasRef.current = canvas;
      fabric.FabricObject.ownDefaults.borderColor = "#facc15";
      fabric.FabricObject.ownDefaults.cornerColor = "#facc15";
      fabric.FabricObject.ownDefaults.cornerStrokeColor = "#09090b";
      fabric.FabricObject.ownDefaults.cornerStyle = "circle";
      fabric.FabricObject.ownDefaults.transparentCorners = false;
      fabric.FabricObject.ownDefaults.cornerSize = 9;

      const send = propsRef.current.socket.send.bind(propsRef.current.socket);
      const roomId = propsRef.current.roomId;

      /* ---------- helpers ---------- */
      const decorate = (obj: BoardObject) => {
        const editable = propsRef.current.editable;
        obj.selectable = editable;
        obj.evented = editable;
        obj.hoverCursor = editable ? "move" : "default";
      };

      const nextZ = () => {
        let max = 0;
        for (const el of known.current.values()) max = Math.max(max, el.zIndex ?? 0);
        return Math.min(1_000_000, max + 1);
      };

      const notifyHistory = () =>
        propsRef.current.onHistory?.({
          canUndo: undoStack.current.length > 0,
          canRedo: redoStack.current.length > 0,
        });

      const pushHistory = (batch: HistoryEntry[]) => {
        if (batch.length === 0) return;
        undoStack.current.push(batch);
        if (undoStack.current.length > 100) undoStack.current.shift();
        redoStack.current = [];
        notifyHistory();
      };

      /** Send an object's current state if it changed. Returns the history entry. */
      const commit = (obj: BoardObject): HistoryEntry | null => {
        if (!obj.boardId) {
          obj.boardId = newId();
          obj.zIndexValue = nextZ();
        }
        const el = serialize(obj);
        if (!el) return null;
        const before = known.current.get(el.id) ?? null;
        if (before && JSON.stringify(before) === JSON.stringify(el)) return null;
        known.current.set(el.id, el);
        send({ type: "element:upsert", roomId, element: el });
        return { id: el.id, before, after: el };
      };

      const commitDelete = (objs: FabricObject[]): HistoryEntry[] => {
        const ids: string[] = [];
        const entries: HistoryEntry[] = [];
        for (const o of objs) {
          const id = idOf(o);
          if (!id) continue;
          ids.push(id);
          entries.push({ id, before: known.current.get(id) ?? null, after: null });
          known.current.delete(id);
        }
        canvas.discardActiveObject();
        canvas.remove(...objs);
        canvas.requestRenderAll();
        if (ids.length) send({ type: "element:delete", roomId, ids });
        return entries;
      };

      /** Serialize each object of a multi-selection in absolute coordinates. */
      const withAbsoluteCoords = (target: FabricObject, fn: (objs: BoardObject[]) => void) => {
        if (target instanceof ActiveSelection) {
          const objs = target.getObjects() as BoardObject[];
          canvas.discardActiveObject();
          fn(objs);
          const sel = new ActiveSelection(objs, { canvas });
          canvas.setActiveObject(sel);
        } else {
          fn([target as BoardObject]);
        }
        canvas.requestRenderAll();
      };

      const emitViewport = () => {
        const vt = canvas.viewportTransform;
        const zoom = vt[0];
        const size = 24 * zoom;
        container.style.backgroundSize = `${size}px ${size}px`;
        container.style.backgroundPosition = `${vt[4]}px ${vt[5]}px`;
        propsRef.current.onViewport?.([...vt]);
      };

      const applyToolMode = () => {
        const { tool, editable, style } = propsRef.current;
        const t = editable ? tool : "hand";
        canvas.isDrawingMode = t === "pen";
        if (t === "pen") {
          const brush = new PencilBrush(canvas);
          brush.color = style.stroke;
          brush.width = style.width;
          brush.decimate = 2;
          canvas.freeDrawingBrush = brush;
        }
        canvas.selection = t === "select";
        canvas.skipTargetFind = !(t === "select" || t === "eraser" || t === "text");
        canvas.defaultCursor = t === "hand" ? "grab" : SHAPE_TOOLS.has(t) || t === "text" ? "crosshair" : t === "eraser" ? "cell" : "default";
        canvas.forEachObject((o) => {
          o.hoverCursor = t === "eraser" ? "cell" : t === "text" && o instanceof IText ? "text" : editable ? "move" : "default";
        });
        if (t !== "select") canvas.discardActiveObject();
        canvas.requestRenderAll();
      };

      /* ---------- remote events ---------- */
      const onMessage = async (msg: ServerMessage) => {
        switch (msg.type) {
          case "joined":
            known.current = new Map(msg.elements.map((e) => [e.id, e]));
            undoStack.current = [];
            redoStack.current = [];
            notifyHistory();
            await loadElements(canvas, msg.elements, decorate);
            applyToolMode();
            break;
          case "element:upsert": {
            known.current.set(msg.element.id, msg.element);
            const current = findById(canvas, msg.element.id);
            // Don't yank an object out from under the user's hands mid-drag.
            const transforming = (canvas as unknown as { _currentTransform?: { target?: FabricObject } })._currentTransform?.target;
            if (current && transforming && (transforming === current || canvas.getActiveObjects().includes(current))) return;
            if (current instanceof IText && current.isEditing) return;
            await applyUpsert(canvas, msg.element, decorate);
            break;
          }
          case "element:delete":
            msg.ids.forEach((id) => known.current.delete(id));
            applyDelete(canvas, msg.ids);
            break;
          case "board:clear":
            known.current.clear();
            undoStack.current = [];
            redoStack.current = [];
            notifyHistory();
            applyClear(canvas);
            break;
        }
      };
      const offMessage = propsRef.current.socket.on((m) => void onMessage(m));

      /* ---------- pointer handling ---------- */
      let panning: { x: number; y: number } | null = null;
      let draft: { obj: BoardObject; x: number; y: number; tool: Tool } | null = null;
      let erasing = false;
      let lastCursor = 0;
      let spaceDown = false;

      const pointerXY = (e: TPointerEvent) => {
        const p = "touches" in e && e.touches[0] ? e.touches[0] : (e as MouseEvent);
        return { x: p.clientX, y: p.clientY };
      };

      const eraseTarget = (target: FabricObject | undefined) => {
        if (!target || !idOf(target)) return;
        pushHistory(commitDelete([target]));
      };

      canvas.on("mouse:down", (opt: TPointerEventInfo) => {
        const { tool, editable, style } = propsRef.current;
        const e = opt.e as MouseEvent;
        const t = editable ? tool : "hand";
        if (t === "hand" || spaceDown || e.button === 1) {
          panning = pointerXY(opt.e);
          canvas.setCursor("grabbing");
          return;
        }
        const p = opt.scenePoint;
        if (t === "eraser") {
          erasing = true;
          eraseTarget(opt.target);
          return;
        }
        if (t === "text") {
          if (opt.target instanceof IText) {
            propsRef.current.onToolChange("select");
            return;
          }
          const text = new IText("", {
            left: p.x,
            top: p.y,
            fill: style.stroke,
            fontSize: 16 + style.width * 4,
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
            editingBorderColor: "#facc15",
            cursorColor: "#facc15",
          }) as BoardObject & InstanceType<typeof IText>;
          decorate(text);
          canvas.add(text);
          canvas.setActiveObject(text);
          text.enterEditing();
          propsRef.current.onToolChange("select");
          return;
        }
        if (SHAPE_TOOLS.has(t)) {
          const common = {
            stroke: style.stroke,
            strokeWidth: style.width,
            fill: style.fill || "",
            selectable: false,
            evented: false,
            strokeUniform: true,
            strokeLineCap: "round" as const,
            strokeLineJoin: "round" as const,
          };
          let obj: BoardObject;
          if (t === "rect") obj = new Rect({ ...common, left: p.x, top: p.y, width: 1, height: 1, rx: 6, ry: 6 });
          else if (t === "ellipse") obj = new Ellipse({ ...common, left: p.x, top: p.y, rx: 1, ry: 1 });
          else if (t === "line") obj = new Line([p.x, p.y, p.x, p.y], { ...common, fill: "" });
          else obj = new Path(arrowPath(p.x, p.y, p.x + 1, p.y + 1, style.width), { ...common, fill: "" });
          canvas.add(obj);
          draft = { obj, x: p.x, y: p.y, tool: t };
        }
      });

      canvas.on("mouse:move", (opt: TPointerEventInfo) => {
        const now = performance.now();
        if (now - lastCursor > 50) {
          lastCursor = now;
          send({ type: "cursor", roomId, x: opt.scenePoint.x, y: opt.scenePoint.y });
        }
        if (panning) {
          const { x, y } = pointerXY(opt.e);
          canvas.relativePan(new Point(x - panning.x, y - panning.y));
          panning = { x, y };
          emitViewport();
          return;
        }
        if (erasing) {
          eraseTarget(opt.target);
          return;
        }
        if (!draft) return;
        const p = opt.scenePoint;
        const { obj, x, y, tool } = draft;
        const shift = (opt.e as MouseEvent).shiftKey;
        let dx = p.x - x;
        let dy = p.y - y;
        if (tool === "rect" || tool === "ellipse") {
          if (shift) {
            const s = Math.max(Math.abs(dx), Math.abs(dy));
            dx = Math.sign(dx || 1) * s;
            dy = Math.sign(dy || 1) * s;
          }
          const left = Math.min(x, x + dx);
          const top = Math.min(y, y + dy);
          if (tool === "rect") obj.set({ left, top, width: Math.abs(dx), height: Math.abs(dy) });
          else obj.set({ left, top, rx: Math.abs(dx) / 2, ry: Math.abs(dy) / 2 });
        } else if (tool === "line") {
          if (shift) {
            const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
            const len = Math.hypot(dx, dy);
            dx = Math.cos(angle) * len;
            dy = Math.sin(angle) * len;
          }
          (obj as InstanceType<typeof Line>).set({ x2: x + dx, y2: y + dy });
        } else if (tool === "arrow") {
          canvas.remove(obj);
          const style = propsRef.current.style;
          const arrow = new Path(arrowPath(x, y, p.x, p.y, style.width), {
            stroke: style.stroke,
            strokeWidth: style.width,
            fill: "",
            selectable: false,
            evented: false,
            strokeUniform: true,
            strokeLineCap: "round",
            strokeLineJoin: "round",
          }) as BoardObject;
          canvas.add(arrow);
          draft.obj = arrow;
        }
        obj.setCoords();
        canvas.requestRenderAll();
      });

      canvas.on("mouse:up", () => {
        if (panning) {
          panning = null;
          canvas.setCursor(propsRef.current.tool === "hand" ? "grab" : "default");
          return;
        }
        if (erasing) {
          erasing = false;
          return;
        }
        if (!draft) return;
        const { obj } = draft;
        draft = null;
        const b = obj.getBoundingRect();
        if (b.width < 3 && b.height < 3) {
          canvas.remove(obj);
          return;
        }
        decorate(obj);
        obj.setCoords();
        const entry = commit(obj);
        if (entry) pushHistory([entry]);
        propsRef.current.onToolChange("select");
        canvas.setActiveObject(obj);
        canvas.requestRenderAll();
      });

      canvas.on("object:added", ({ target }) => adaptInk(target));
      canvas.on("path:created", ({ path }) => {
        const obj = path as BoardObject;
        decorate(obj);
        const entry = commit(obj);
        if (entry) pushHistory([entry]);
      });

      canvas.on("object:modified", ({ target }) => {
        if (!target) return;
        withAbsoluteCoords(target, (objs) => {
          pushHistory(objs.map(commit).filter(Boolean) as HistoryEntry[]);
        });
      });

      canvas.on("text:editing:exited", ({ target }) => {
        const text = target as BoardObject & { text: string };
        if (!text.text.trim()) {
          if (text.boardId && known.current.has(text.boardId)) pushHistory(commitDelete([text]));
          else canvas.remove(text);
          return;
        }
        const entry = commit(text);
        if (entry) pushHistory([entry]);
      });

      const onSelection = () => propsRef.current.onSelection?.(canvas.getActiveObjects().length);
      canvas.on("selection:created", onSelection);
      canvas.on("selection:updated", onSelection);
      canvas.on("selection:cleared", onSelection);

      canvas.on("mouse:wheel", (opt) => {
        const e = opt.e as WheelEvent;
        e.preventDefault();
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey) {
          let zoom = canvas.getZoom() * 0.999 ** e.deltaY;
          zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
          canvas.zoomToPoint(new Point(e.offsetX, e.offsetY), zoom);
        } else {
          canvas.relativePan(new Point(-e.deltaX, -e.deltaY));
        }
        emitViewport();
      });

      /* ---------- imperative API ---------- */
      const applyEntry = async (el: BoardElement | null, id: string) => {
        if (el) {
          known.current.set(id, el);
          await applyUpsert(canvas, el, decorate);
          send({ type: "element:upsert", roomId, element: el });
        } else {
          known.current.delete(id);
          applyDelete(canvas, [id]);
          send({ type: "element:delete", roomId, ids: [id] });
        }
      };

      const zoomAtCenter = (zoom: number) => {
        canvas.zoomToPoint(new Point(canvas.getWidth() / 2, canvas.getHeight() / 2), Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)));
        emitViewport();
      };

      apiRef.current = {
        async undo() {
          if (!propsRef.current.editable) return;
          const batch = undoStack.current.pop();
          if (!batch) return;
          canvas.discardActiveObject();
          for (const e of [...batch].reverse()) await applyEntry(e.before, e.id);
          redoStack.current.push(batch);
          notifyHistory();
        },
        async redo() {
          if (!propsRef.current.editable) return;
          const batch = redoStack.current.pop();
          if (!batch) return;
          canvas.discardActiveObject();
          for (const e of batch) await applyEntry(e.after, e.id);
          undoStack.current.push(batch);
          notifyHistory();
        },
        clear() {
          send({ type: "board:clear", roomId });
          known.current.clear();
          undoStack.current = [];
          redoStack.current = [];
          notifyHistory();
          applyClear(canvas);
        },
        deleteSelected() {
          if (!propsRef.current.editable) return;
          const objs = canvas.getActiveObjects();
          if (objs.some((o) => o instanceof IText && (o as InstanceType<typeof IText>).isEditing)) return;
          if (objs.length) pushHistory(commitDelete(objs));
        },
        exportPng() {
          const prev = canvas.backgroundColor;
          canvas.backgroundColor = boardBackground();
          canvas.discardActiveObject();
          const vt = [...canvas.viewportTransform] as typeof canvas.viewportTransform;
          zoomToFit(canvas, 40);
          const url = canvas.toDataURL({ format: "png", multiplier: 2 });
          canvas.setViewportTransform(vt);
          canvas.backgroundColor = prev;
          canvas.requestRenderAll();
          const a = document.createElement("a");
          a.href = url;
          a.download = `boardroom-${new Date().toISOString().slice(0, 10)}.png`;
          a.click();
        },
        zoomBy(f) {
          zoomAtCenter(canvas.getZoom() * f);
        },
        resetZoom() {
          zoomAtCenter(1);
        },
        fit() {
          zoomToFit(canvas);
          emitViewport();
        },
      };

      /* ---------- keyboard ---------- */
      const isTyping = () => {
        const el = document.activeElement as HTMLElement | null;
        if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) {
          // Fabric's hidden textarea counts as typing too.
          return true;
        }
        return canvas.getActiveObjects().some((o) => o instanceof IText && (o as InstanceType<typeof IText>).isEditing);
      };
      const toolKeys: Record<string, Tool> = { v: "select", h: "hand", p: "pen", r: "rect", o: "ellipse", l: "line", a: "arrow", t: "text", e: "eraser" };
      const onKeyDown = (e: KeyboardEvent) => {
        if (isTyping()) return;
        const mod = e.ctrlKey || e.metaKey;
        if (e.code === "Space" && !spaceDown) {
          spaceDown = true;
          canvas.defaultCursor = "grab";
          canvas.skipTargetFind = true;
          e.preventDefault();
          return;
        }
        if (mod && e.key.toLowerCase() === "z") {
          e.preventDefault();
          void (e.shiftKey ? apiRef.current?.redo() : apiRef.current?.undo());
        } else if (mod && e.key.toLowerCase() === "y") {
          e.preventDefault();
          void apiRef.current?.redo();
        } else if (e.key === "Delete" || e.key === "Backspace") {
          apiRef.current?.deleteSelected();
        } else if (!mod && !e.altKey && toolKeys[e.key.toLowerCase()] && propsRef.current.editable) {
          propsRef.current.onToolChange(toolKeys[e.key.toLowerCase()]!);
        } else if (e.key === "Escape") {
          canvas.discardActiveObject();
          canvas.requestRenderAll();
        } else if (mod && (e.key === "=" || e.key === "+")) {
          e.preventDefault();
          apiRef.current?.zoomBy(1.2);
        } else if (mod && e.key === "-") {
          e.preventDefault();
          apiRef.current?.zoomBy(1 / 1.2);
        } else if (mod && e.key === "0") {
          e.preventDefault();
          apiRef.current?.resetZoom();
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === "Space") {
          spaceDown = false;
          applyToolMode();
        }
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);

      /* ---------- sizing ---------- */
      const ro = new ResizeObserver(() => {
        canvas.setDimensions({ width: container.clientWidth, height: container.clientHeight });
        canvas.requestRenderAll();
      });
      ro.observe(container);

      // Expose re-apply for prop changes.
      (canvas as unknown as { __applyToolMode: () => void }).__applyToolMode = applyToolMode;
      (canvas as unknown as { __decorateAll: () => void }).__decorateAll = () => {
        canvas.forEachObject((o) => decorate(o as BoardObject));
        applyToolMode();
      };
      applyToolMode();
      emitViewport();

      cleanup = () => {
        offMessage();
        ro.disconnect();
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        apiRef.current = null;
        canvasRef.current = null;
        void canvas.dispose();
      };
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
    // The canvas is created once per room; props are read through propsRef.
  }, [props.roomId]);

  /* -------- react to prop changes -------- */
  useEffect(() => {
    const c = canvasRef.current as unknown as { __applyToolMode?: () => void } | null;
    c?.__applyToolMode?.();
  }, [props.tool, props.style.stroke, props.style.width]);

  useEffect(() => {
    const c = canvasRef.current as unknown as { __decorateAll?: () => void } | null;
    c?.__decorateAll?.();
  }, [props.editable]);

  useEffect(() => {
    if (canvasRef.current) adaptAllInk(canvasRef.current, theme === "light");
  }, [theme]);

  // Restyle the current selection when the style changes.
  const firstStyle = useRef(true);
  useEffect(() => {
    if (firstStyle.current) {
      firstStyle.current = false;
      return;
    }
    const canvas = canvasRef.current;
    // Read through the ref: becoming editable must not restyle the selection.
    if (!canvas || !propsRef.current.editable) return;
    const objs = canvas.getActiveObjects() as BoardObject[];
    if (objs.length === 0) return;
    for (const o of objs) {
      const isText = o.type === "IText" || o.type === "i-text" || o.type === "Textbox";
      if (isText) o.set({ fill: props.style.stroke });
      else {
        o.set({ stroke: props.style.stroke, strokeWidth: props.style.width });
        const t = o.type;
        if (t !== "Line" && t !== "Path" && t !== "line" && t !== "path") o.set({ fill: props.style.fill || "" });
      }
    }
    canvas.fire("object:modified", { target: canvas.getActiveObject()! } as never);
    canvas.requestRenderAll();
  }, [props.style.stroke, props.style.fill, props.style.width]);

  return (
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
  );
});

export default Board;
