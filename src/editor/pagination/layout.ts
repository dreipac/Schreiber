/**
 * Seitenumbruch als reine Rechnung: Aus den gemessenen Zeilen des Dokuments wird bestimmt, wo eine neue Seite beginnt.
 * Kein DOM, keine Bibliothek, damit sich das Verhalten genau testen lässt (layout.test.ts).
 *
 * Die Rechnung folgt Word:
 *  - Eine Seite wird zeilenweise gefüllt; eine Zeile, die nicht mehr passt, beginnt die nächste Seite.
 *  - Schusterjungen und Hurenkinder werden vermieden (Standard in Word, "Absatzkontrolle"): Von einem Absatz bleiben
 *    mindestens zwei Zeilen am Seitenende und mindestens zwei am Anfang der nächsten Seite.
 *  - Überschriften bleiben beim folgenden Absatz ("Absatz nicht trennen") und werden selbst nicht getrennt.
 *  - Der Abstand vor einem Absatz entfällt am Anfang einer Seite.
 *
 * Alle Koordinaten sind natürliche Koordinaten: so, wie der Text ohne jeden Seitenumbruch läge, in px ab der
 * Oberkante der Fläche (also inklusive des oberen Seitenrandes).
 */

/** Eine Zeile des Textes (die Zeilenbox, nicht die Schrift) */
export interface LineBox {
  top: number;
  bottom: number;
  /** Dokumentposition des ersten Zeichens der Zeile (bei leeren Absätzen der Anfang des Inhalts) */
  pos: number;
  /** Die Fußnoten, deren Nummern in dieser Zeile stehen */
  notes?: NoteBox[];
}

/** Eine Fußnote, wie sie unten auf der Seite gesetzt wird */
export interface NoteBox {
  id: string;
  /** Unterkante jeder ihrer Zeilen ab ihrer Oberkante; der letzte Wert ist ihre Höhe */
  lines: number[];
}

/** Das Stück einer Fußnote, das auf einer Seite steht: ab `top` (px in der Fußnote) `height` px hoch */
export interface PageNote {
  id: string;
  top: number;
  height: number;
}

/**
 * Was für ein Block es ist:
 *  - "text": Absatz oder Überschrift, wird zeilenweise umgebrochen;
 *  - "object": ein Bild; eine einzige Zeile, wird nie geteilt;
 *  - "row": eine Zeile einer Tabelle (eine einzige Zeile, wird nie geteilt).
 */
export type BlockKind = "text" | "object" | "row";

/** Ein Absatz, eine Überschrift, ein Bild oder eine Tabellenzeile mit ihren Zeilen */
export interface BlockBox {
  /** Dokumentposition ganz am Ende des Inhalts (hinter dem letzten Zeichen) */
  end: number;
  lines: LineBox[];
  /** Standard: "text" */
  kind?: BlockKind;
  /** Dokumentposition vor dem Block (Anfang des Knotens); für alles außer Text nötig */
  start?: number;
  /** Tabellenzeilen: Position vor der Tabelle, zu der die Zeile gehört */
  table?: number;
  /** Bleibt mit dem nächsten Block auf einer Seite (Überschriften) */
  keepNext?: boolean;
  /** Wird nicht über zwei Seiten getrennt (Überschriften) */
  keepLines?: boolean;
  /** Schusterjungen und Hurenkinder vermeiden; Standard: an */
  widowControl?: boolean;
  /** Beginnt immer oben auf einer Seite ("Seitenumbruch davor", Strg+Eingabe) */
  breakBefore?: boolean;
  /** Darf unten über den Rand ragen, wenn er noch auf der Seite beginnt (leerer Absatz, der nur den Seitenumbruch trägt) */
  mayOverflow?: boolean;
}

export interface PageGeometry {
  /** Höhe einer Seite in px */
  pageHeight: number;
  /** Lücke zwischen zwei Seiten in der Ansicht */
  gap: number;
  marginTop: number;
  marginBottom: number;
  /** Höhe des Trennstrichs über den Fußnoten (eine Zeile der Vorlage Standard) */
  noteSeparator?: number;
  /** Wo der Text samt Abstand nach dem letzten Absatz endet (natürliche Koordinaten); dort beginnen die Endnoten */
  textEnd?: number;
}

/**
 * Ein Seitenumbruch. An `pos` wird ein unsichtbarer Platzhalter eingefügt, der die Zeile davor um `height` verlängert
 * und so den Rest des Textes auf die nächste Seite schiebt (siehe Pagination.ts).
 */
export interface PageBreak {
  /**
   * Wie der Umbruch im Editor aussieht:
   *  - "inline": Platzhalter in der Zeile davor (Text); `pos` ist die Stelle im Text, `height` die neue Höhe der Zeile;
   *  - "margin": zusätzlicher Abstand über dem Block (Bild, Tabelle), wenn davor kein Text steht; `pos` ist der Anfang des
   *    Knotens, `height` der Abstand;
   *  - "row": leere Zeile zwischen zwei Tabellenzeilen; `pos` ist der Anfang der folgenden Zeile, `height` ihre Höhe.
   */
  mode: "inline" | "margin" | "row";
  pos: number;
  /** Ob der Platzhalter vor (-1) oder hinter (1) Text steht, der genau an `pos` getippt wird */
  side: -1 | 1;
  /** Neue Höhe der Zeile, hinter der die Seite endet, in px */
  height: number;
  /** Nummer der Seite, die nach dem Umbruch beginnt (die erste Seite ist 0) */
  page: number;
}

export interface Layout {
  breaks: PageBreak[];
  pages: number;
  /** Wo der Text jeder Seite beginnt (Dokumentposition). Seiten, die nur für Fuß- oder Endnoten dazukommen, fehlen */
  starts: number[];
  /** Die Seite (0 ist die erste), auf der jeder Block beginnt, in der Reihenfolge von `blocks` */
  blockPages: number[];
  /** Die Fußnoten am Fuß jeder Seite, von oben nach unten */
  notes: PageNote[][];
  /** Die Seite, auf der die Nummer jeder Fußnote im Text steht */
  notePages: Record<string, number>;
  /** Die Endnoten hinter dem Text, je Seite; Seiten ohne Endnoten bleiben leer */
  endnotes: (EndPage | undefined)[];
}

/** Die Endnoten auf einer Seite: Trennstrich und darunter die Stücke */
export interface EndPage {
  /** Oberkante des Trennstrichs ab dem oberen Rand des Textbereichs, in px */
  top: number;
  /** Von der vorigen Seite fortgesetzt: der Strich geht über die ganze Breite */
  continued: boolean;
  notes: PageNote[];
}

/** Toleranz gegen Rundungsfehler der Messung, in px */
const EPS = 0.5;

/** Ab so vielen Zeilen darf eine Fußnote auf zwei Seiten verteilt werden: je mindestens zwei (Absatzkontrolle) */
const SPLIT_LINES = 4;

/** Was von einer Fußnote noch zu setzen ist: ab Zeile `from` */
interface Pending {
  note: NoteBox;
  from: number;
}

const offsetOf = (note: NoteBox, line: number) => (line > 0 ? note.lines[line - 1] : 0);
const rest = (p: Pending) => offsetOf(p.note, p.note.lines.length) - offsetOf(p.note, p.from);
const heightOf = (notes: NoteBox[] | undefined) => (notes ?? []).reduce((sum, n) => sum + offsetOf(n, n.lines.length), 0);

/** So viel Höhe braucht die Zeile mindestens für ihre Fußnoten: die letzte darf auf die nächste Seite weiterlaufen */
function leastOf(notes: NoteBox[]): number {
  const last = notes[notes.length - 1];
  return heightOf(notes.slice(0, -1)) + (last.lines.length >= SPLIT_LINES ? last.lines[1] : offsetOf(last, last.lines.length));
}

/**
 * Verteilt Fußnoten (oder Endnoten) auf die freie Höhe einer Seite; zurück kommt, was darauf steht und was weiterläuft.
 * `force`: Passt nichts, steht das erste trotzdem da (auf einer leeren Seite wäre sonst nie Platz).
 */
function fillNotes(queue: Pending[], room: number, force = true): { placed: PageNote[]; carried: Pending[] } {
  const placed: PageNote[] = [];
  let left = room;
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    const top = offsetOf(p.note, p.from);
    const height = rest(p);
    if (height <= left + EPS) {
      placed.push({ id: p.note.id, top, height });
      left -= height;
      continue;
    }
    // Die letzten zwei Zeilen bleiben zusammen
    let to = p.from;
    while (to + 1 <= p.note.lines.length - 2 && offsetOf(p.note, to + 1) - top <= left + EPS) to++;
    if (to - p.from >= 2) {
      placed.push({ id: p.note.id, top, height: offsetOf(p.note, to) - top });
      return { placed, carried: [{ note: p.note, from: to }, ...queue.slice(i + 1)] };
    }
    // Passt auf keine Seite: lieber überstehen als endlos weiterschieben
    if (placed.length === 0 && force) {
      placed.push({ id: p.note.id, top, height });
      return { placed, carried: queue.slice(i + 1) };
    }
    return { placed, carried: queue.slice(i) };
  }
  return { placed, carried: [] };
}

interface Item {
  block: number;
  /** Index der Zeile im Block */
  idx: number;
  line: LineBox;
}

export function paginate(blocks: BlockBox[], g: PageGeometry, endnotes: NoteBox[] = []): Layout {
  const items: Item[] = [];
  const blockFirst: number[] = [];
  blocks.forEach((b, bi) => {
    blockFirst[bi] = items.length;
    b.lines.forEach((line, idx) => items.push({ block: bi, idx, line }));
  });

  const n = items.length;
  const content = g.pageHeight - g.marginTop - g.marginBottom;
  /** Oberkante des Textbereichs der Seite p */
  const pageTop = (p: number) => p * (g.pageHeight + g.gap) + g.marginTop;

  /**
   * Verschiebt einen Umbruch vor Zeile `b0` so, dass die Regeln für Absätze eingehalten werden. Kann eine Regel nur
   * eingehalten werden, indem die Seite leer bleibt (Umbruch vor oder auf der ersten Zeile der Seite), gelten die
   * Regeln nicht, wie in Word.
   */
  const constrain = (b0: number, lowest: number): number => {
    let b = b0;
    for (let guard = 0; guard < n + 5; guard++) {
      const cur = items[b];
      const blk = blocks[cur.block];
      const lines = blk.lines.length;
      let next = b;
      if (cur.idx > 0) {
        // Der Umbruch liegt mitten im Block
        if (blk.keepLines) next = b - cur.idx;
        else if (blk.widowControl !== false) {
          if (cur.idx === 1)
            next = b - 1; // Schusterjunge: nur die erste Zeile bliebe unten
          else if (lines - cur.idx === 1) next = b - 1; // Hurenkind: nur die letzte Zeile käme nach oben
        }
      } else if (b > 0) {
        // Der Umbruch liegt zwischen zwei Blöcken
        const prev = items[b - 1].block;
        if (blocks[prev].keepNext) next = blockFirst[prev];
      }
      if (next === b) return b;
      if (next < lowest) return b0;
      b = next;
    }
    return b0;
  };

  const separator = g.noteSeparator ?? 0;
  const notes: PageNote[][] = [];
  /** Fußnoten, die von der vorigen Seite weiterlaufen */
  let carried: Pending[] = [];
  /** Höhe aller Fußnoten, die auf der Seite bis hierher stehen */
  let used = 0;
  /** Eine Fußnote läuft weiter: vor dieser Zeile endet die Seite */
  let cut = -1;
  /** Setzt die Fußnoten der Seite, die vor Zeile `b` endet */
  const closePage = (b: number) => {
    const queue = [...carried, ...items.slice(first, b).flatMap((it) => (it.line.notes ?? []).map((note) => ({ note, from: 0 })))];
    const text = b > first ? items[b - 1].line.bottom + shift - pageTop(page) : 0;
    const filled = fillNotes(queue, content - text - separator);
    notes[page] = filled.placed;
    carried = filled.carried;
  };

  const breaks: PageBreak[] = [];
  const starts = [0];
  /** Seite jeder Zeile; wird eine Zeile durch einen Umbruch erneut betrachtet, gilt die spätere Seite */
  const itemPage: number[] = new Array(n).fill(0);
  let page = 0;
  /** Um wie viel der Text ab hier gegenüber den natürlichen Koordinaten nach unten geschoben ist */
  let shift = 0;
  /** Index der ersten Zeile der aktuellen Seite */
  let first = 0;
  let i = 0;

  while (i < n) {
    const line = items[i].line;
    // Ein Block mit "Seitenumbruch davor" beginnt eine Seite, auch wenn die Zeile noch passen würde
    const forced = i !== first && items[i].idx === 0 && blocks[items[i].block].breakBefore === true;
    // Die erste Zeile einer Seite bleibt immer, auch wenn sie höher ist als die Seite
    const end = blocks[items[i].block].mayOverflow ? line.top : line.bottom;
    const own = heightOf(line.notes);
    const fits = (noteHeight: number) => end + shift <= pageTop(page) + content - (noteHeight > 0 ? separator + noteHeight : 0) + EPS;
    if (!forced && i !== cut) {
      // Passt die Zeile nur, wenn ihre Fußnote auf der nächsten Seite weiterläuft, endet die Seite hinter ihr
      const split = i !== first && !fits(used + own) && !!line.notes?.length && fits(used + leastOf(line.notes));
      if (i === first || split || fits(used + own)) {
        if (split) cut = i + 1;
        used += own;
        itemPage[i] = page;
        i++;
        continue;
      }
    }

    const b = forced ? i : constrain(i, first + 1);
    const prev = items[b - 1];
    const cur = items[b];
    const wanted = pageTop(page + 1) - cur.line.top;
    const extra = Math.max(0, wanted - shift);
    const sameBlock = prev.block === cur.block;
    const prevBlock = blocks[prev.block];
    const curBlock = blocks[cur.block];

    if (sameBlock || (prevBlock.kind ?? "text") === "text") {
      breaks.push({
        mode: "inline",
        pos: sameBlock ? cur.line.pos : prevBlock.end,
        side: sameBlock ? -1 : 1,
        height: prev.line.bottom - prev.line.top + extra,
        page: page + 1,
      });
    } else if (curBlock.kind === "row" && prevBlock.kind === "row" && prevBlock.table === curBlock.table) {
      // Zwischen zwei Zeilen derselben Tabelle: eine leere Zeile, die den Rest nach unten schiebt
      breaks.push({ mode: "row", pos: curBlock.start ?? 0, side: -1, height: extra, page: page + 1 });
    } else {
      // Davor steht kein Text, in den ein Platzhalter passt: Der Block bekommt oben mehr Abstand
      breaks.push({ mode: "margin", pos: (curBlock.kind === "row" ? curBlock.table : curBlock.start) ?? 0, side: -1, height: extra, page: page + 1 });
    }

    // Beginnt die Seite mit einem Block, zählt dessen Anfang, auch wenn seine erste Zeile später einsetzt
    starts.push(sameBlock ? cur.line.pos : (curBlock.start ?? cur.line.pos));
    closePage(b);
    shift += extra;
    page++;
    first = b;
    i = b;
    used = carried.reduce((sum, p) => sum + rest(p), 0);
    cut = -1;
  }

  const textPages = page;
  closePage(n);
  // Läuft ganz am Ende eine Fußnote weiter, kommen Seiten nur für sie dazu
  while (carried.length) {
    page++;
    const filled = fillNotes(carried, content - separator);
    notes[page] = filled.placed;
    carried = filled.carried;
  }

  const notePages: Record<string, number> = {};
  items.forEach((it, index) => it.line.notes?.forEach((note) => (notePages[note.id] = itemPage[index])));

  // Die Endnoten folgen dem Text wie in Word: unter dem letzten Absatz, über den Fußnoten dieser Seite, und so weit nötig
  // auf weiteren Seiten
  const ends: (EndPage | undefined)[] = [];
  let pending: Pending[] = endnotes.map((note) => ({ note, from: 0 }));
  if (pending.length) {
    // Laufen Fußnoten über den Text hinaus weiter, beginnen die Endnoten erst auf deren letzter Seite
    let at = page;
    const last = n ? items[n - 1].line.bottom : g.marginTop;
    let y = at === textPages ? Math.max(0, (g.textEnd ?? last) + shift - pageTop(textPages)) : 0;
    let continued = false;
    // Eine Seite mehr als Stücke reicht immer
    for (let guard = 0; pending.length && guard < 10000; guard++, at++, y = 0) {
      const foot = (notes[at] ?? []).reduce((sum, note) => sum + note.height, 0);
      const room = content - y - (foot > 0 ? foot + separator : 0) - separator;
      const filled = fillNotes(pending, room, y === 0 && foot === 0);
      pending = filled.carried;
      if (!filled.placed.length) continue;
      ends[at] = { top: y, continued, notes: filled.placed };
      continued = true;
    }
  }

  const pages = Math.max(page + 1, ends.length);
  return { breaks, pages, starts, blockPages: blockFirst.map((first) => (first < n ? itemPage[first] : textPages)), notes, notePages, endnotes: ends };
}
