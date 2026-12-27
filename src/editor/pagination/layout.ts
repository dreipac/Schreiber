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
  /** Die Seite (0 ist die erste), auf der jeder Block beginnt, in der Reihenfolge von `blocks` */
  blockPages: number[];
}

/** Toleranz gegen Rundungsfehler der Messung, in px */
const EPS = 0.5;

interface Item {
  block: number;
  /** Index der Zeile im Block */
  idx: number;
  line: LineBox;
}

export function paginate(blocks: BlockBox[], g: PageGeometry): Layout {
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

  const breaks: PageBreak[] = [];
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
    if (!forced && (i === first || end + shift <= pageTop(page) + content + EPS)) {
      itemPage[i] = page;
      i++;
      continue;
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

    shift += extra;
    page++;
    first = b;
    i = b;
  }

  return { breaks, pages: page + 1, blockPages: blockFirst.map((first) => (first < n ? itemPage[first] : page)) };
}
