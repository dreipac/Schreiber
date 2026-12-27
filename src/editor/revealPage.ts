import type { EditorView } from "@tiptap/pm/view";

/** Abstand der neuen Seite zum oberen Rand der Ansicht, unter dem Lineal */
const OFFSET = 4;
const DURATION = 480;

let stop: (() => void) | null = null;

/**
 * Rollt weich zu der Seite, auf der die Schreibmarke steht, sodass deren Oberkante direkt unter dem Lineal liegt. Wer
 * währenddessen selbst rollt oder klickt, übernimmt sofort.
 */
export function revealPage(view: EditorView): void {
  const surface = view.dom.closest<HTMLElement>(".workspace");
  const wrap = view.dom.closest<HTMLElement>(".pages-wrap");
  if (!surface || !wrap) return;
  stop?.();

  const caret = view.coordsAtPos(view.state.selection.from);
  const pages = Array.from(wrap.querySelectorAll<HTMLElement>(".page-bg"), (p) => p.getBoundingClientRect());
  const page = pages.find((r) => caret.top >= r.top && caret.top < r.bottom);
  if (!page) return;
  const ruler = surface.querySelector<HTMLElement>(".ruler-bar")?.offsetHeight ?? 0;
  const from = surface.scrollTop;
  const to = Math.max(0, Math.min(surface.scrollHeight - surface.clientHeight, from + page.top - surface.getBoundingClientRect().top - ruler - OFFSET));
  if (Math.abs(to - from) < 1) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    surface.scrollTop = to;
    return;
  }

  let frame = 0;
  let start: number | null = null;
  const events = ["wheel", "mousedown", "touchstart"] as const;
  const cancel = () => {
    cancelAnimationFrame(frame);
    events.forEach((e) => surface.removeEventListener(e, cancel));
    stop = null;
  };
  const step = (now: number) => {
    start ??= now;
    const t = Math.min(1, (now - start) / DURATION);
    // Sanft anfahren und auslaufen
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    surface.scrollTop = from + (to - from) * eased;
    if (t < 1) frame = requestAnimationFrame(step);
    else cancel();
  };
  events.forEach((e) => surface.addEventListener(e, cancel, { passive: true }));
  stop = cancel;
  frame = requestAnimationFrame(step);
}
