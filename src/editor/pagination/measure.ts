import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { BlockBox, LineBox } from "./layout";

/**
 * Misst im Browser, in welchen Zeilen der Text umbricht. Der Browser bricht die Zeilen um; wir lesen nur, wo er es tut.
 *
 * Pro Textblock (Absatz, Überschrift) wird jeder Textknoten mit einem Range abgefragt: `getClientRects()` liefert pro
 * Zeile ein Rechteck. Für den Anfang jeder Zeile (Dokumentposition) wird die Zeichenzahl binär gesucht. Aus dem
 * Rechteck der Schrift und den Maßen der Zeile derselben Schrift (metricsOf) ergibt sich die Zeilenbox. Unveränderte
 * Absätze werden nicht noch einmal gemessen (MeasureCache).
 */

interface Rect {
  top: number;
  bottom: number;
}

/** Zwei Rechtecke liegen auf derselben Zeile, wenn sie sich zu mehr als der Hälfte der kleineren Höhe überdecken */
function sameLine(a: Rect, b: Rect): boolean {
  const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  const smaller = Math.min(a.bottom - a.top, b.bottom - b.top);
  return overlap > smaller * 0.5;
}

/** Fasst die Rechtecke eines Range zu einem je Zeile zusammen */
function lineRects(list: DOMRectList): Rect[] {
  const out: Rect[] = [];
  for (const r of Array.from(list)) {
    if (r.height <= 0) continue;
    const last = out[out.length - 1];
    if (last && sameLine(last, r)) {
      last.top = Math.min(last.top, r.top);
      last.bottom = Math.max(last.bottom, r.bottom);
    } else out.push({ top: r.top, bottom: r.bottom });
  }
  return out;
}

/** Zeichenindizes im Textknoten, an denen jeweils eine neue Zeile beginnt (Index 0 für die erste) */
function lineStarts(text: Text, rects: Rect[]): number[] {
  const starts = [0];
  if (rects.length < 2) return starts;

  const probe = document.createRange();
  const length = text.length;

  /** Zeile (Index in rects), in der das Zeichen `o` steht; -1, wenn der Browser dafür kein Rechteck liefert */
  const lineOf = (o: number): number => {
    probe.setStart(text, o);
    probe.setEnd(text, o + 1);
    const r = Array.from(probe.getClientRects()).find((x) => x.height > 0);
    if (!r) return -1;
    const mid = (r.top + r.bottom) / 2;
    for (let k = 0; k < rects.length; k++) if (mid < rects[k].bottom) return k;
    return rects.length - 1;
  };

  /** Wie lineOf, aber für Zeichen ohne Rechteck gilt das nächste Zeichen mit Rechteck */
  const lineAt = (o: number): number => {
    for (let x = o; x < length; x++) {
      const k = lineOf(x);
      if (k >= 0) return k;
    }
    return rects.length - 1;
  };

  for (let k = 1; k < rects.length; k++) {
    // Kleinster Index o mit lineAt(o) >= k
    let lo = starts[k - 1] + 1;
    let hi = length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (lineAt(mid) >= k) hi = mid;
      else lo = mid + 1;
    }
    starts.push(Math.max(lo, starts[k - 1] + 1));
  }
  return starts;
}

/** Wie eine Zeile einer bestimmten Schrift im Browser gesetzt wird */
interface LineMetrics {
  /** Abstand von der Oberkante der Zeilenbox bis zur Oberkante des Schriftrechtecks */
  lead: number;
  /** Tatsächliche Höhe der Zeilenbox */
  height: number;
  /** Abstand von der Oberkante der Zeilenbox bis zur Grundlinie */
  baseline: number;
}

const metricsByKey = new Map<string, LineMetrics>();
const keyByElement = new Map<Element, LineMetrics>();

/**
 * Die Zeilenbox um ein Schriftrechteck lässt sich nicht berechnen: Browser verteilen den Zeilenabstand nicht gleichmäßig
 * über und unter die Schrift (Blink rundet den oberen Anteil ab) und rechnen mit gerundeten Zeilenhöhen. Deshalb wird
 * eine Zeile derselben Schrift in einem unsichtbaren Probe-Element gesetzt und ausgemessen. Je Schrift einmal pro Rechnung.
 */
function metricsOf(el: Element | null): LineMetrics {
  if (!el) return { lead: 0, height: 0, baseline: 0 };
  const known = keyByElement.get(el);
  if (known) return known;

  const cs = getComputedStyle(el);
  const key = [cs.fontFamily, cs.fontSize, cs.fontStyle, cs.fontWeight, cs.lineHeight].join("|");
  let m = metricsByKey.get(key);
  if (!m) {
    const probe = document.createElement("div");
    const s = probe.style;
    s.position = "absolute";
    s.left = "-10000px";
    s.top = "0";
    s.whiteSpace = "pre";
    s.visibility = "hidden";
    s.margin = s.padding = s.border = "0";
    s.fontFamily = cs.fontFamily;
    s.fontSize = cs.fontSize;
    s.fontStyle = cs.fontStyle;
    s.fontWeight = cs.fontWeight;
    s.lineHeight = cs.lineHeight;
    s.fontKerning = "none";
    s.fontVariantLigatures = "none";
    probe.textContent = "Hg";
    // Ein Element ohne Inhalt sitzt mit seiner Unterkante auf der Grundlinie und zeigt so, wo sie liegt
    const anchor = document.createElement("span");
    anchor.style.display = "inline-block";
    anchor.style.width = "0";
    anchor.style.height = "0";
    probe.appendChild(anchor);
    document.body.appendChild(probe);
    const range = document.createRange();
    range.selectNodeContents(probe.firstChild as Text);
    const glyph = range.getBoundingClientRect();
    const box = probe.getBoundingClientRect();
    m = { lead: glyph.top - box.top, height: box.height, baseline: anchor.getBoundingClientRect().bottom - box.top };
    probe.remove();
    metricsByKey.set(key, m);
  }
  keyByElement.set(el, m);
  return m;
}

/** Die Zeilen eines Textblocks, gemessen ab seiner Oberkante und seiner Dokumentposition, samt dem, wofür das gilt */
interface Measured {
  width: number;
  height: number;
  paddingTop: string;
  paddingBottom: string;
  lines: LineBox[];
}

/**
 * Was zwischen zwei Rechnungen gleich bleibt. Jede Zeile eines Absatzes zu vermessen ist der teure Teil; ein Absatz, an dem
 * sich nichts geändert hat, bricht aber wie zuvor um. Unverändert heißt: derselbe Knoten (ProseMirror ändert Knoten nie,
 * sondern ersetzt sie), gleich breit, gleich hoch und mit denselben Abständen. Ändern sich Formatvorlagen, Seite oder
 * Schriften, muss der Aufrufer neu beginnen (`createMeasureCache`).
 */
export type MeasureCache = WeakMap<PMNode, Measured>;

export const createMeasureCache = (): MeasureCache => new WeakMap();

/** Wie measureLines, aber für unveränderte Absätze aus dem Zwischenspeicher */
function cachedLines(view: EditorView, node: PMNode, el: HTMLElement, blockPos: number, blockEnd: number, rootTop: number, cache: MeasureCache): LineBox[] {
  // Ein Platzhalter im Absatz kann den Umbruch der Zeilen selbst verändern: dann wird immer gemessen
  if (el.querySelector(".pgbrk")) return measureLines(view, el, blockPos, blockEnd, rootTop);
  const box = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const top = box.top - rootTop;
  const known = cache.get(node);
  if (known && Math.abs(known.width - box.width) < 0.01 && Math.abs(known.height - box.height) < 0.01 && known.paddingTop === cs.paddingTop && known.paddingBottom === cs.paddingBottom) {
    return known.lines.map((l) => ({ top: l.top + top, bottom: l.bottom + top, pos: l.pos + blockPos }));
  }
  const lines = measureLines(view, el, blockPos, blockEnd, rootTop);
  cache.set(node, {
    width: box.width,
    height: box.height,
    paddingTop: cs.paddingTop,
    paddingBottom: cs.paddingBottom,
    lines: lines.map((l) => ({ top: l.top - top, bottom: l.bottom - top, pos: l.pos - blockPos })),
  });
  return lines;
}

/** Die Zeilen eines Textblocks, von oben nach unten */
function measureLines(view: EditorView, el: HTMLElement, blockPos: number, blockEnd: number, rootTop: number): LineBox[] {
  /** Ein Stück Text auf einer Zeile: wo die Grundlinie liegt und wie weit seine Zeilenbox darüber und darunter reicht */
  interface Piece {
    pos: number;
    baselineY: number;
    above: number;
    below: number;
  }
  const pieces: Piece[] = [];

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    // Der Platzhalter für den Seitenumbruch enthält keinen Text; was dort steht, gehört nicht zum Dokument
    // Hoch- und Tiefgestelltes und Fußnotenzeichen machen die Zeile nicht höher; mitgezählt ergäben sie eigene "Zeilen"
    acceptNode: (n) => (n.parentElement?.closest(".pgbrk, sup, sub, .fn-ref") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });

  const range = document.createRange();
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (n.length === 0) continue;
    range.selectNodeContents(n);
    const rects = lineRects(range.getClientRects());
    if (rects.length === 0) continue;
    const m = metricsOf(n.parentElement);
    const starts = lineStarts(n, rects);
    for (let k = 0; k < rects.length; k++) {
      const r = rects[k];
      const boxTop = r.top - rootTop - m.lead;
      pieces.push({
        pos: view.posAtDOM(n, starts[k] ?? 0),
        baselineY: boxTop + m.baseline,
        above: m.baseline,
        below: m.height - m.baseline,
      });
    }
  }

  const cs = getComputedStyle(el);
  const box = el.getBoundingClientRect();
  const textTop = box.top - rootTop + (parseFloat(cs.paddingTop) || 0);
  const textBottom = box.bottom - rootTop - (parseFloat(cs.paddingBottom) || 0);

  // Stücke derselben Zeile (z. B. fett und normal, große und kleine Schrift nebeneinander) zu einer Zeile zusammenfassen.
  // Sie teilen sich eine Grundlinie. Die Zeilenbox reicht so weit über und unter sie, wie das größte Stück es verlangt;
  // dazu zählt auch die Grundschrift des Absatzes (der "Strut"), selbst wenn auf der Zeile nur kleinerer Text steht.
  const strut = metricsOf(el);
  const strutAbove = strut.baseline;
  const strutBelow = strut.height - strut.baseline;
  const merged: { pos: number; baselineY: number; above: number; below: number }[] = [];
  for (const p of pieces) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.baselineY - p.baselineY) < 1.5) {
      last.above = Math.max(last.above, p.above);
      last.below = Math.max(last.below, p.below);
    } else merged.push({ ...p });
  }
  const lines: LineBox[] = merged.map((l) => ({
    top: l.baselineY - Math.max(l.above, strutAbove),
    bottom: l.baselineY + Math.max(l.below, strutBelow),
    pos: l.pos,
  }));

  if (lines.length === 0) {
    // Leerer Absatz: eine Zeile in der Höhe des Absatzes (ohne Abstände)
    lines.push({ top: textTop, bottom: textBottom, pos: blockPos + 1 });
  } else {
    // Die Zeilenboxen aus den Schriftrechtecken sind exakt für gleichmäßige Zeilen. Am Rand des Blocks ist die
    // gemessene Kante des Elements verlässlicher: die erste Zeile beginnt an dessen Oberkante, die letzte endet an
    // dessen Unterkante (abzüglich der Abstände).
    lines[0].top = textTop;
    const last = lines[lines.length - 1];
    const lastHeight = last.bottom - last.top;
    if (textBottom - last.bottom > lastHeight * 0.6) {
      // Nach einem weichen Zeilenumbruch am Ende steht noch eine leere Zeile
      lines.push({ top: last.bottom, bottom: textBottom, pos: blockEnd });
    } else {
      last.bottom = textBottom;
    }
  }
  return lines;
}

/** Wie sich ein Block gegenüber dem Seitenumbruch verhält (wie in Word) */
function blockRules(node: PMNode): Pick<BlockBox, "keepNext" | "keepLines" | "breakBefore"> {
  // Überschriften: Absatz nicht trennen, mit dem nächsten zusammenhalten
  const rules: Pick<BlockBox, "keepNext" | "keepLines" | "breakBefore"> = node.type.name === "heading" ? { keepNext: true, keepLines: true } : {};
  if (node.attrs.pageBreakBefore === true) rules.breakBefore = true;
  return rules;
}

/** Ein Block, der nicht in Zeilen zerfällt (Bild, Tabellenzeile): sein ganzes Rechteck ist eine einzige Zeile */
function wholeBox(el: HTMLElement, rootTop: number, pos: number): LineBox {
  const box = el.getBoundingClientRect();
  // Wie bei Text zählt der Abstand nach dem Block (Innenabstand) nicht zur Höhe
  const cs = getComputedStyle(el);
  return { top: box.top - rootTop + (parseFloat(cs.paddingTop) || 0), bottom: box.bottom - rootTop - (parseFloat(cs.paddingBottom) || 0), pos };
}

/**
 * Misst alle Blöcke des Dokuments: Absätze und Überschriften zeilenweise, Bilder und Tabellenzeilen als Ganzes (sie werden
 * nie geteilt). Text in Tabellenzellen wird nicht einzeln gemessen, die Zeile der Tabelle ist so hoch wie ihr Inhalt.
 * Der Aufrufer muss vorher die Platzhalter der Seitenumbrüche auf Höhe 0 gesetzt haben, damit die Koordinaten die des
 * Textes ohne Umbrüche sind ("natürliche" Koordinaten).
 */
export function measureBlocks(view: EditorView, cache: MeasureCache = createMeasureCache(), noteLines?: (footnote: PMNode) => number[]): BlockBox[] {
  metricsByKey.clear();
  keyByElement.clear();
  const rootTop = view.dom.getBoundingClientRect().top;
  const blocks: BlockBox[] = [];

  /** Hängt die Fußnoten aus `node` an die Zeilen, in denen ihre Nummern stehen */
  const withNotes = (lines: LineBox[], node: PMNode, pos: number): LineBox[] => {
    if (!noteLines) return lines;
    let out = lines;
    node.descendants((child, offset) => {
      // Endnoten stehen nicht auf der Seite ihrer Nummer
      if (child.type.name !== "footnote" || child.attrs.end) return true;
      const at = pos + 1 + offset;
      let i = out.length - 1;
      while (i > 0 && out[i].pos > at) i--;
      // Die Zeilen aus dem Zwischenspeicher bleiben, wie sie sind
      out = out.slice();
      out[i] = { ...out[i], notes: [...(out[i].notes ?? []), { id: child.attrs.fid as string, lines: noteLines(child) }] };
      return false;
    });
    return out;
  };

  view.state.doc.descendants((node, pos) => {
    const name = node.type.name;
    if (name === "table") {
      node.forEach((row, offset) => {
        const rowPos = pos + 1 + offset;
        const el = view.nodeDOM(rowPos);
        if (el instanceof HTMLElement) {
          blocks.push({ kind: "row", start: rowPos, table: pos, end: rowPos + row.nodeSize - 1, lines: withNotes([wholeBox(el, rootTop, rowPos + 1)], row, rowPos) });
        }
      });
      return false;
    }
    if (name === "image") {
      const el = view.nodeDOM(pos);
      if (el instanceof HTMLElement) blocks.push({ kind: "object", start: pos, end: pos + node.nodeSize, lines: [wholeBox(el, rootTop, pos)] });
      return false;
    }
    // Das Inhaltsverzeichnis: Titel und Einträge sind jeweils eine Zeile, die nicht geteilt wird (wie Bilder)
    if (name === "tocEntry" || name === "tocTitle") {
      const el = view.nodeDOM(pos);
      if (el instanceof HTMLElement) {
        // Das Verzeichnis kann "Seitenumbruch davor" haben: dann gilt es für seinen Titel
        const breakBefore = name === "tocTitle" && view.state.doc.resolve(pos).parent.attrs.pageBreakBefore === true;
        blocks.push({ kind: "object", start: pos, end: pos + node.nodeSize, lines: [wholeBox(el, rootTop, pos)], ...(name === "tocTitle" ? { keepNext: true } : {}), ...(breakBefore ? { breakBefore } : {}) });
      }
      return false;
    }
    if (!node.isTextblock) return true;
    const el = view.nodeDOM(pos);
    if (el instanceof HTMLElement) {
      const end = pos + node.nodeSize - 1;
      // Ein leerer Absatz unmittelbar vor einem Seitenumbruch trägt in Word nur den Umbruch
      const mayOverflow = node.content.size === 0 && view.state.doc.nodeAt(pos + node.nodeSize)?.attrs.pageBreakBefore === true;
      blocks.push({ kind: "text", start: pos, end, lines: withNotes(cachedLines(view, node, el, pos, end, rootTop, cache), node, pos), ...blockRules(node), ...(mayOverflow ? { mayOverflow } : {}) });
    }
    return false;
  });

  return blocks;
}
