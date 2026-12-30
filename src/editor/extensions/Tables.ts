import type { Editor, JSONContent } from "@tiptap/core";
import { Table, TableCell, TableRow } from "@tiptap/extension-table";
import { isDarkFill } from "../colors";
import { borderStyle, type CellBorders } from "../table/borders";
import { insertRow } from "../table/newRow";

/**
 * Tabellen wie in Word: Zellen mit Rahmen, Spaltenbreiten in Twips (im Editor in px), verbundene Zellen, Schattierung, Rahmen.
 * Eine Zelle enthält Absätze, Listen und Bilder, keine Überschriften und keine verschachtelten Tabellen. Zellen können
 * ohne Rahmen sein (aus Word übernommen, etwa für nebeneinander stehende Bilder). Eine Tabelle ist nie
 * das Letzte im Dokument: Word verlangt dahinter einen Absatz (siehe useDocumentEditor.ts).
 */

/** Abstände vom Zellrand zum Text in Twips, für alle Zellen der Tabelle (Word: "Standardzellenbegrenzungen") */
export interface CellMargins {
  top: number;
  bottom: number;
  left: number;
  right: number;
}
export const DEFAULT_MARGINS: CellMargins = { top: 0, bottom: 0, left: 108, right: 108 };

const marginStyle = (m: CellMargins) => (["top", "bottom", "left", "right"] as const).map((side) => `--cm-${side}: ${m[side] / 20}pt`).join("; ");

/** Der Rahmen oben gehört zur Höhe der Zeile dazu (0,5 pt in px) */
export const ROW_BORDER = 0.667;

const fromData = <T>(el: HTMLElement, key: string): T | null => {
  try {
    return JSON.parse(el.dataset[key] ?? "null") as T | null;
  } catch {
    return null;
  }
};

export const DocTable = Table.extend({
  // Gilt für die Schaltflächen "Zeile oben/unten" und für Tab in der letzten Zelle
  addCommands() {
    return {
      ...this.parent?.(),
      addRowBefore:
        () =>
        ({ state, dispatch }) =>
          insertRow(state, dispatch, false),
      addRowAfter:
        () =>
        ({ state, dispatch }) =>
          insertRow(state, dispatch, true),
    };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      cellMargins: {
        default: null,
        parseHTML: (el) => fromData<CellMargins>(el as HTMLElement, "margins"),
        renderHTML: (attrs) => (attrs.cellMargins ? { "data-margins": JSON.stringify(attrs.cellMargins), style: marginStyle(attrs.cellMargins as CellMargins) } : {}),
      },
    };
  },
}).configure({
  // Das Ziehen der Spalten macht table/columnDrag.ts (wie in Word gibt die Nachbarspalte den Platz ab)
  resizable: false,
  cellMinWidth: 36,
  allowTableNodeSelection: false,
  renderWrapper: true,
});

export const DocTableRow = TableRow.extend({
  // Das Original erlaubt auch Kopfzellen; die gibt es hier nicht
  content: "tableCell*",

  addAttributes() {
    return {
      ...this.parent?.(),
      /** Mindesthöhe in px wie in Word; null: so hoch wie der Inhalt */
      rowHeight: {
        default: null,
        parseHTML: (el) => fromData<number>(el as HTMLElement, "rowHeight"),
        renderHTML: (attrs) => (attrs.rowHeight ? { "data-row-height": String(attrs.rowHeight), style: `height: ${attrs.rowHeight + ROW_BORDER}px` } : {}),
      },
    };
  },
});

export const DocTableCell = TableCell.extend({
  content: "(paragraph | bulletList | orderedList | image)+",

  addAttributes() {
    return {
      ...this.parent?.(),
      borderless: {
        default: false,
        parseHTML: (el) => (el as HTMLElement).dataset.borderless === "true",
        renderHTML: (attrs) => (attrs.borderless ? { "data-borderless": "true" } : {}),
      },
      background: {
        default: null,
        parseHTML: (el) => (el as HTMLElement).dataset.fill ?? null,
        renderHTML: (attrs) =>
          attrs.background ? { "data-fill": attrs.background, style: `background-color: #${attrs.background}`, ...(isDarkFill(attrs.background) ? { "data-dark": "true" } : {}) } : {},
      },
      /** Senkrechte Ausrichtung des Inhalts: null ist oben */
      valign: {
        default: null,
        parseHTML: (el) => (el as HTMLElement).dataset.valign ?? null,
        renderHTML: (attrs) => (attrs.valign ? { "data-valign": attrs.valign, style: `vertical-align: ${attrs.valign === "center" ? "middle" : "bottom"}` } : {}),
      },
      borders: {
        default: null,
        parseHTML: (el) => {
          try {
            return JSON.parse((el as HTMLElement).dataset.borders ?? "null") as CellBorders | null;
          } catch {
            return null;
          }
        },
        renderHTML: (attrs) => (attrs.borders ? { "data-borders": JSON.stringify(attrs.borders), style: borderStyle(attrs.borders as CellBorders) } : {}),
      },
    };
  },
});

/** Fügt eine Tabelle mit gleich breiten Spalten über die ganze Textbreite ein (Breite in px) */
export function insertTable(editor: Editor, rows: number, cols: number, contentWidthPx: number): boolean {
  // Ganze Twips je Spalte, der Rest geht an die letzte Spalte, damit die Summe genau die Textbreite ist
  const totalTwips = Math.round(contentWidthPx * 15);
  const each = Math.floor(totalTwips / cols);
  const widths = Array.from({ length: cols }, (_, i) => (i === cols - 1 ? totalTwips - each * (cols - 1) : each) / 15);
  const cell = (w: number): JSONContent => ({ type: "tableCell", attrs: { colwidth: [w] }, content: [{ type: "paragraph" }] });
  const table: JSONContent = {
    type: "table",
    content: Array.from({ length: rows }, () => ({ type: "tableRow", content: widths.map(cell) })),
  };
  return editor.chain().focus().insertContent(table).run();
}
