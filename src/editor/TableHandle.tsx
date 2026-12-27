import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { Move } from "lucide-react";
import { applyTableDrop, planTableDrop, type DropPlan } from "./table/move";

/** Erst ab dieser Strecke gilt es als Ziehen */
const START_DISTANCE = 4;
const SCROLL_EDGE = 56;
const SCROLL_SPEED = 16;
const HIDE_DELAY_MS = 450;
const SIZE = 22;

interface Preview {
  ghost: { top: number; left: number; width: number; height: number };
  plan: DropPlan;
}

/** Position vor der Tabelle, zu der dieses Element gehört */
function tablePos(editor: Editor, el: HTMLElement): number | null {
  const $inside = editor.state.doc.resolve(editor.view.posAtDOM(el.querySelector("td") ?? el, 0));
  for (let depth = $inside.depth; depth > 0; depth--) if ($inside.node(depth).type.name === "table") return $inside.before(depth);
  return null;
}

/** Die Tabelle, in der die Schreibmarke steht */
function tableAtSelection(editor: Editor): HTMLElement | null {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === "table") return editor.view.nodeDOM($from.before(depth)) as HTMLElement | null;
  }
  return null;
}

const lines = (n: number) => `${n} ${n === 1 ? "Zeile" : "Zeilen"}`;

/**
 * Der Griff links oben an einer Tabelle, wie das Fadenkreuz in Word: Er erscheint beim Darüberfahren und solange man in
 * der Tabelle schreibt. Klicken markiert die ganze Tabelle, Ziehen verschiebt sie nach oben oder unten; eine Linie und die
 * Zahl der Zeilen zeigen, wohin.
 */
export function TableHandle({ editor }: { editor: Editor | null }) {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const hovered = useRef<HTMLElement | null>(null);
  const shown = useRef<HTMLElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const moving = useRef(false);
  const cancelDrag = useRef<(() => void) | null>(null);

  const measure = useCallback(() => {
    if (!editor || editor.isDestroyed || moving.current) return;
    const el = hovered.current?.isConnected ? hovered.current : tableAtSelection(editor);
    shown.current = el;
    const surface = editor.view.dom.closest<HTMLElement>(".workspace");
    if (!el || !surface || !editor.isEditable) return setPlace(null);
    const t = el.getBoundingClientRect();
    const s = surface.getBoundingClientRect();
    const top = t.top - SIZE / 2 - 4;
    // Unter dem Lineal oder außerhalb der Fläche ist kein Griff
    if (top < s.top + (surface.querySelector<HTMLElement>(".ruler-bar")?.offsetHeight ?? 0) - 4 || top > s.bottom - SIZE) return setPlace(null);
    const next = { left: t.left - SIZE - 4, top };
    setPlace((p) => (p && p.left === next.left && p.top === next.top ? p : next));
  }, [editor]);

  const leave = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      hovered.current = null;
      measure();
    }, HIDE_DELAY_MS);
  }, [measure]);

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const surface = dom.closest<HTMLElement>(".workspace");
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const onMove = (e: MouseEvent) => {
      const found = (e.target as Element).closest?.(".tableWrapper") as HTMLElement | null;
      if (!found) return leave();
      window.clearTimeout(timer.current);
      hovered.current = found;
      measure();
    };
    dom.addEventListener("mousemove", onMove);
    dom.addEventListener("mouseleave", leave);
    surface?.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    const observer = new ResizeObserver(later);
    observer.observe(dom);
    editor.on("transaction", later);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer.current);
      cancelDrag.current?.();
      observer.disconnect();
      dom.removeEventListener("mousemove", onMove);
      dom.removeEventListener("mouseleave", leave);
      surface?.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      editor.off("transaction", later);
    };
  }, [editor, measure, leave]);

  if (!editor) return null;

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const el = shown.current;
    if (e.button !== 0 || !el) return;
    const from = tablePos(editor, el);
    if (from === null) return;
    e.preventDefault();
    const grip = e.currentTarget;
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {
      /* Zeiger nicht mehr aktiv */
    }

    const { view } = editor;
    const surface = view.dom.closest<HTMLElement>(".workspace");
    const startX = e.clientX;
    const startY = e.clientY;
    const offsetY = startY - el.getBoundingClientRect().top;
    let pointerY = startY;
    let started = false;
    let tick: number | undefined;

    const update = () => {
      const top = pointerY - offsetY;
      const plan = planTableDrop(view, from, top);
      const box = el.getBoundingClientRect();
      if (plan) setPreview({ ghost: { top, left: box.left, width: box.width, height: box.height }, plan });
    };
    // Am oberen oder unteren Rand der Fläche mitrollen, damit man weit ziehen kann
    const autoScroll = () => {
      if (!surface) return;
      const r = surface.getBoundingClientRect();
      const dy = pointerY > r.bottom - SCROLL_EDGE ? SCROLL_SPEED : pointerY < r.top + SCROLL_EDGE + 30 ? -SCROLL_SPEED : 0;
      if (dy) surface.scrollTop += dy;
      update();
    };
    const finish = (apply: boolean) => {
      window.clearInterval(tick);
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      cancelDrag.current = null;
      if (!started) return;
      const plan = apply ? planTableDrop(view, from, pointerY - offsetY) : null;
      moving.current = false;
      hovered.current = null;
      document.body.classList.remove("table-moving");
      el.classList.remove("table-source");
      setPreview(null);
      setPlace(null);
      if (plan) applyTableDrop(view, from, plan);
    };
    const move = (ev: PointerEvent) => {
      pointerY = ev.clientY;
      if (!started) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < START_DISTANCE) return;
        started = true;
        moving.current = true;
        document.body.classList.add("table-moving");
        el.classList.add("table-source");
        tick = window.setInterval(autoScroll, 40);
      }
      update();
    };
    const up = () => {
      // Nur geklickt: die ganze Tabelle markieren
      if (!started) {
        const table = view.state.doc.nodeAt(from)!;
        const map = TableMap.get(table);
        const selection = CellSelection.create(view.state.doc, from + 1 + map.map[0], from + 1 + map.map[map.map.length - 1]);
        view.dispatch(view.state.tr.setSelection(selection));
        view.focus();
      }
      finish(true);
    };
    const cancel = () => finish(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.stopImmediatePropagation();
      finish(false);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    cancelDrag.current = () => finish(false);
  };

  const plan = preview?.plan;
  return createPortal(
    <>
      {place && (
        <button
          type="button"
          className={`table-handle${preview ? " dragging" : ""}`}
          style={{ left: place.left, top: place.top }}
          title="Tabelle verschieben (ziehen) oder markieren (klicken)"
          aria-label="Tabelle verschieben oder markieren"
          onPointerDown={onPointerDown}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => window.clearTimeout(timer.current)}
          onMouseLeave={() => !moving.current && leave()}
        >
          <Move size={14} strokeWidth={1.75} />
        </button>
      )}
      {preview && plan && (
        <div className="table-drop" aria-hidden="true">
          {plan.roomTop !== null && (
            <div className="table-drop-room" style={{ top: plan.roomTop, left: preview.ghost.left, width: preview.ghost.width, height: Math.max(0, plan.lineY - plan.roomTop) }}>
              <span>{lines(plan.rooms)} Platz zum Schreiben</span>
            </div>
          )}
          <div className="table-drop-ghost" style={preview.ghost} />
          <div className="table-drop-line" style={{ top: plan.lineY, left: preview.ghost.left, width: preview.ghost.width }}>
            {plan.lines !== 0 && (
              <span className="table-drop-count">
                {plan.lines > 0 ? "↓" : "↑"} {lines(Math.abs(plan.lines))}
              </span>
            )}
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
