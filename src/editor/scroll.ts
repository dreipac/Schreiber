import type { EditorView } from "@tiptap/pm/view";

/**
 * Weiches Rollen der Schreibfläche: zur neuen Seite nach einem Seitenumbruch und der Schreibmarke nach beim Löschen,
 * statt dass die Ansicht springt.
 */

/** Abstand der neuen Seite zum oberen Rand der Ansicht, unter dem Lineal */
const OFFSET = 4;
/** Dauer in ms: kurz, damit man sofort weiterschreiben kann, aber lang genug, um die Bewegung zu sehen */
const DURATION = 240;

let frame = 0;
let unbind: (() => void) | null = null;
/** Wohin die laufende Bewegung führt; null, wenn nichts rollt */
let target: number | null = null;
/** Die Höhe ist für ein Nachrollen festgehalten, das noch aussteht */
let pending = false;

function stopAnimation(): void {
  cancelAnimationFrame(frame);
  unbind?.();
  unbind = null;
  target = null;
}

function parts(view: EditorView) {
  const surface = view.dom.closest<HTMLElement>(".workspace");
  const box = view.dom.closest<HTMLElement>(".zoom-box");
  const wrap = view.dom.closest<HTMLElement>(".pages-wrap");
  if (!surface || !box || !wrap) return null;
  return { surface, box, wrap, ruler: surface.querySelector<HTMLElement>(".ruler-bar")?.offsetHeight ?? 0 };
}

/**
 * Rollt von der jetzigen Stelle nach `to` und gibt dann die festgehaltene Höhe wieder frei. Wer währenddessen selbst
 * rollt oder klickt, übernimmt sofort.
 */
function animate(surface: HTMLElement, box: HTMLElement, to: number): void {
  stopAnimation();
  pending = false;
  const from = surface.scrollTop;
  const release = () => {
    stopAnimation();
    // Steht schon das nächste Nachrollen an, bleibt die Höhe bis dahin
    if (!pending) box.style.minHeight = "";
  };
  if (Math.abs(to - from) < 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    surface.scrollTop = to;
    release();
    return;
  }

  target = to;
  const takeOver = () => {
    pending = false;
    release();
  };
  const events = ["wheel", "mousedown", "touchstart"] as const;
  events.forEach((e) => surface.addEventListener(e, takeOver, { passive: true }));
  unbind = () => events.forEach((e) => surface.removeEventListener(e, takeOver));
  // Die Zeit läuft ab jetzt: Auch wenn gleich ein neues Ziel kommt (gehaltene Löschtaste), geht es schon beim ersten Bild voran
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, now - start) / DURATION);
    // Sofort losfahren, weich auslaufen
    surface.scrollTop = from + (to - from) * (1 - Math.pow(1 - t, 3));
    if (t < 1) frame = requestAnimationFrame(step);
    else release();
  };
  frame = requestAnimationFrame(step);
}

/**
 * Vor dem neuen Umbrechen beim Löschen: Die Seitenfläche behält vorerst ihre Höhe. Sonst würde die Ansicht hart
 * zurückspringen, sobald eine Seite wegfällt.
 */
export function holdHeight(view: EditorView): void {
  const p = parts(view);
  if (!p) return;
  pending = true;
  p.box.style.minHeight = `${p.box.offsetHeight}px`;
}

/** Rollt zu der Seite, auf der die Schreibmarke steht, sodass deren Oberkante direkt unter dem Lineal liegt */
export function revealPage(view: EditorView): void {
  const p = parts(view);
  if (!p) return;
  const { surface, box, wrap, ruler } = p;
  const caret = view.coordsAtPos(view.state.selection.from);
  const pages = Array.from(wrap.querySelectorAll<HTMLElement>(".page-bg"), (el) => el.getBoundingClientRect());
  const page = pages.find((r) => caret.top >= r.top && caret.top < r.bottom);
  if (!page) return;
  const to = surface.scrollTop + page.top - surface.getBoundingClientRect().top - ruler - OFFSET;
  animate(surface, box, Math.max(0, Math.min(surface.scrollHeight - surface.clientHeight, to)));
}

/**
 * Nach dem Löschen: Ist die Schreibmarke aus der Sicht geraten oder das Dokument kürzer als die Stelle, an der man steht,
 * rollt die Ansicht weich hinterher.
 */
export function followCaret(view: EditorView): void {
  const p = parts(view);
  if (!p) return;
  const { surface, box, ruler } = p;
  // Wie weit man rollen kann, ohne die festgehaltene Höhe mitzuzählen
  const held = Math.max(0, box.offsetHeight - (parseFloat(box.style.height) || box.offsetHeight));
  const max = Math.max(0, surface.scrollHeight - held - surface.clientHeight);

  const caret = view.coordsAtPos(view.state.selection.head);
  const rect = surface.getBoundingClientRect();
  const top = rect.top + ruler;
  const height = rect.bottom - top;
  // Läuft schon eine Bewegung, zählt, wo die Marke an ihrem Ende liegt
  let to = target ?? surface.scrollTop;
  const moved = to - surface.scrollTop;
  // Außer Sicht: oben etwa ein Drittel, unten ein Viertel Abstand, damit man den Zusammenhang sieht
  if (caret.top - moved < top + 8) to += caret.top - moved - (top + height * 0.35);
  else if (caret.bottom - moved > rect.bottom - 8) to += caret.bottom - moved - (rect.bottom - height * 0.25);
  animate(surface, box, Math.max(0, Math.min(max, to)));
}
