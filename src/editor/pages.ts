import { Fragment, type Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { removeRow, TableMap } from "@tiptap/pm/tables";

/**
 * Ganze Seiten löschen (Seitenübersicht). Eine Seite ist kein Ding im Dokument, sondern das Stück Text zwischen ihrem
 * Anfang und dem der nächsten; die Anfänge rechnet der Seitenumbruch (pagination/layout.ts, `starts`). Eine Seite zu
 * löschen ist deshalb dasselbe wie in Word: ihren Text markieren und entfernen. Ein Absatz, der über die Seitengrenze
 * läuft, verliert nur den Teil auf der gelöschten Seite; Tabellen verlieren ganze Zeilen.
 */

/**
 * Macht aus der ersten Zeile einer Seite die Stelle vor allem, was mit ihr beginnt: vor dem Absatz, der Liste oder der
 * Tabelle, wenn sie oben auf der Seite anfangen. Mitten im Absatz bleibt die Stelle, wie sie ist.
 */
function boundary(doc: PMNode, pos: number): number {
  let $pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
  // Das Inhaltsverzeichnis wird nie zerschnitten: Es gehört zu der Seite, auf der es beginnt
  for (let d = 1; d <= $pos.depth; d++) {
    if ($pos.node(d).type.name === "tableOfContents" && $pos.pos > $pos.start(d)) return $pos.after(d);
  }
  while ($pos.depth > 0 && $pos.parentOffset === 0) $pos = doc.resolve($pos.before());
  return $pos.pos;
}

/** Die gewählten Seiten (ab 0) als Stücke des Dokuments; benachbarte Seiten sind ein Stück */
export function pageRanges(doc: PMNode, starts: number[], chosen: Iterable<number>): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (const page of [...new Set(chosen)].sort((a, b) => a - b)) {
    if (page < 0 || page >= starts.length) continue;
    const from = page === 0 ? 0 : boundary(doc, starts[page]);
    const to = page + 1 < starts.length ? boundary(doc, starts[page + 1]) : doc.content.size;
    const last = out[out.length - 1];
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else if (to > from) out.push({ from, to });
  }
  return out;
}

/** Entfernt die Zeilen `first` bis vor `end` der Tabelle bei `pos`; bleibt keine übrig, die ganze Tabelle */
function removeRows(tr: Transaction, pos: number, first: number, end: number) {
  const table = tr.doc.nodeAt(pos);
  if (!table) return;
  const last = Math.min(end, table.childCount);
  if (first <= 0 && last === table.childCount) {
    tr.delete(pos, pos + table.nodeSize);
    return;
  }
  for (let row = last - 1; row >= first; row--) {
    const current = tr.doc.nodeAt(pos);
    if (!current) return;
    const map = TableMap.get(current);
    removeRow(tr, { map, table: current, tableStart: pos + 1, left: 0, right: map.width, top: row, bottom: row + 1 }, row);
  }
}

function removeRange(tr: Transaction, from: number, to: number) {
  const $from = tr.doc.resolve(from);
  const $to = tr.doc.resolve(to);
  // Eine Grenze zwischen zwei Zeilen: Die Stelle liegt unmittelbar in der Tabelle
  const head = $from.parent.type.name === "table" ? { pos: $from.before(), row: $from.index(), after: $from.after() } : null;
  const tail = $to.parent.type.name === "table" ? { pos: $to.before(), row: $to.index() } : null;
  if (head && tail && head.pos === tail.pos) {
    removeRows(tr, head.pos, head.row, tail.row);
    return;
  }
  // Von hinten nach vorn, damit die früheren Stellen gültig bleiben
  if (tail) removeRows(tr, tail.pos, 0, tail.row);
  const start = head ? head.after : from;
  const end = tail ? tail.pos : to;
  if (end > start) {
    // Nur ganze Blöcke: Sie werden entfernt, nicht mit den Nachbarn verschmolzen
    if (tr.doc.resolve(start).depth === 0 && tr.doc.resolve(end).depth === 0 && !(start === 0 && end === tr.doc.content.size)) tr.replaceWith(start, end, Fragment.empty);
    else tr.delete(start, end);
  }
  if (head) removeRows(tr, head.pos, head.row, Infinity);
}

/** Löscht die gewählten Seiten in `tr`. Gibt zurück, ob sich etwas geändert hat. */
export function deletePages(tr: Transaction, starts: number[], chosen: Iterable<number>): boolean {
  const before = tr.doc;
  for (const { from, to } of pageRanges(before, starts, chosen).reverse()) {
    // Begann das Gelöschte mit "Seitenumbruch davor", behält das, was nachrückt, den Umbruch: Die Seiten davor und danach
    // waren getrennt und bleiben es
    const $from = tr.doc.resolve(from);
    const broke = from > 0 && $from.depth === 0 && $from.nodeAfter?.attrs.pageBreakBefore === true && to < tr.doc.content.size;
    const steps = tr.steps.length;
    removeRange(tr, from, to);
    if (!broke) continue;
    const at = tr.mapping.slice(steps).map(from);
    const next = tr.doc.nodeAt(at);
    if (next?.isTextblock && tr.doc.resolve(at).depth === 0 && next.attrs.pageBreakBefore === false) tr.setNodeMarkup(at, undefined, { ...next.attrs, pageBreakBefore: true });
  }
  return !tr.doc.eq(before);
}
