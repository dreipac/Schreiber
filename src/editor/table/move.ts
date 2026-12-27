import { TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { lineStep } from "./TableTools";

/**
 * Eine ganze Tabelle nach oben oder unten ziehen (wie im Wissenszentrum): zwischen zwei Blöcke, oder weiter unten im
 * leeren Text ans Ende, mit leeren Zeilen davor. Alle Höhen sind Fensterkoordinaten.
 */

/** Höchstens so viele leere Zeilen entstehen beim Ziehen ins Leere */
const MAX_ROOMS = 40;

export interface DropPlan {
  /** Position im Dokument, vor der die Tabelle eingefügt wird */
  insertAt: number;
  /** Leere Zeilen, die oberhalb der Tabelle entstehen (nur beim Ablegen hinter dem letzten Inhalt) */
  rooms: number;
  /** Höhe der Ablagekante */
  lineY: number;
  /** Höhe, ab der der neue Platz beginnt; nur bei rooms > 0 */
  roomTop: number | null;
  /** Um wie viele Zeilen die Tabelle wandert: positiv nach unten, negativ nach oben */
  lines: number;
}

/** Die sichtbaren Zeilen eines obersten Blocks */
function lineCount(view: EditorView, pos: number, step: number): number {
  const el = view.nodeDOM(pos) as HTMLElement | null;
  if (!el) return 0;
  const rows = el.querySelectorAll("tr:not(.pgbrk-row)").length;
  if (rows) return rows;
  const texts = el.matches("p, h1, h2, h3") ? [el] : Array.from(el.querySelectorAll<HTMLElement>("p, h1, h2, h3"));
  if (!texts.length) return Math.max(1, Math.round(el.getBoundingClientRect().height / step));
  const range = document.createRange();
  return texts.reduce((sum, text) => {
    range.selectNodeContents(text);
    let lines = 0;
    let bottom = -Infinity;
    for (const r of Array.from(range.getClientRects()).sort((a, b) => a.top - b.top)) {
      // Stücke derselben Zeile überlappen sich; die hohen Platzhalter des Seitenumbruchs zählen nicht
      if (!r.height || r.height > 3 * step || r.top < bottom - r.height / 2) continue;
      lines++;
      bottom = r.bottom;
    }
    return sum + Math.max(1, lines);
  }, 0);
}

/** Wohin kommt die Tabelle, wenn ihre Oberkante auf der Höhe `top` liegt? */
export function planTableDrop(view: EditorView, from: number, top: number): DropPlan | null {
  const { doc } = view.state;
  const table = doc.nodeAt(from);
  const own = (view.nodeDOM(from) as HTMLElement | null)?.getBoundingClientRect();
  if (!table || !own) return null;
  const step = lineStep(view);
  const end = from + table.nodeSize;

  const blocks: { pos: number; size: number; empty: boolean; rect: DOMRect }[] = [];
  doc.forEach((child, pos) => {
    const dom = view.nodeDOM(pos);
    if (pos !== from && dom instanceof HTMLElement) blocks.push({ pos, size: child.nodeSize, empty: child.type.name === "paragraph" && child.content.size === 0, rect: dom.getBoundingClientRect() });
  });
  const linesBetween = (a: number, b: number) => blocks.filter((x) => x.pos >= a && x.pos < b).reduce((sum, x) => sum + lineCount(view, x.pos, step), 0);
  const moved = (insertAt: number) => (insertAt > end ? linesBetween(end, insertAt) : insertAt < from ? -linesBetween(insertAt, from) : 0);

  // Steht hinter der Tabelle nur Leerraum, liegt sie praktisch am Textende: nach unten gezogen entstehen Zeilen davor
  if (blocks.every((b) => b.pos < from || b.empty) && top >= own.top - 2) {
    const rooms = Math.min(MAX_ROOMS, Math.max(0, Math.round((top - own.top) / step)));
    return { insertAt: from, rooms, lineY: own.top + rooms * step, roomTop: rooms > 0 ? own.top : null, lines: rooms };
  }

  // Gemessen wird, als wäre die Tabelle schon weg: Was unter ihr steht, rückt um ihre Höhe nach oben
  const hit = blocks.find((b) => top < b.rect.top - (b.pos > from ? own.height : 0) + b.rect.height / 2);
  if (hit) {
    const same = hit.pos === end || hit.pos === from;
    return { insertAt: hit.pos, rooms: 0, lineY: same ? own.top : hit.rect.top, roomTop: null, lines: moved(hit.pos) };
  }
  const last = blocks[blocks.length - 1];
  if (!last) return { insertAt: from, rooms: 0, lineY: own.top, roomTop: null, lines: 0 };
  const extra = top - (last.rect.bottom - (last.pos > from ? own.height : 0));
  const rooms = extra > step * 0.6 ? Math.min(MAX_ROOMS, Math.round(extra / step)) : 0;
  const insertAt = last.pos + last.size;
  return { insertAt, rooms, lineY: last.rect.bottom + rooms * step, roomTop: rooms > 0 ? last.rect.bottom : null, lines: moved(insertAt) + rooms };
}

/** Führt das Verschieben aus */
export function applyTableDrop(view: EditorView, from: number, plan: DropPlan): void {
  const { state } = view;
  const table = state.doc.nodeAt(from);
  if (!table) return;
  const size = table.nodeSize;
  if (plan.rooms === 0 && (plan.insertAt === from || plan.insertAt === from + size)) return;

  const paragraph = state.schema.nodes.paragraph;
  const tr = state.tr.delete(from, from + size);
  let at = tr.mapping.map(plan.insertAt);
  const rooms = Array.from({ length: plan.rooms }, () => paragraph.create());
  tr.insert(at, [...rooms, table]);
  at += plan.rooms * 2;
  // Zwei Tabellen direkt hintereinander würde Word zu einer verschmelzen: eine Zeile dazwischen
  const isTable = (pos: number) => tr.doc.nodeAt(pos)?.type === table.type;
  const tableBefore = (pos: number) => tr.doc.resolve(pos).nodeBefore?.type === table.type;
  if (isTable(at + size)) tr.insert(at + size, paragraph.create());
  if (tableBefore(at)) {
    tr.insert(at, paragraph.create());
    at += 2;
  }
  // Auch an der alten Stelle können nun zwei aneinanderstoßen
  const gap = tr.mapping.map(from, -1);
  if (gap !== at && isTable(gap) && tableBefore(gap)) {
    tr.insert(gap, paragraph.create());
    if (gap < at) at += 2;
  }
  // Mit neuem Platz steht die Schreibmarke in dessen erster Zeile, sonst in der ersten Zelle
  const caret = plan.rooms > 0 ? at - plan.rooms * 2 + 1 : at + 3;
  tr.setSelection(TextSelection.near(tr.doc.resolve(caret)));
  view.dispatch(tr);
  view.focus();
}
