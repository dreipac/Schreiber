import type { Editor, JSONContent } from "@tiptap/core";
import { Table, TableCell, TableRow } from "@tiptap/extension-table";
import { isDarkFill } from "../colors";
import { borderStyle, type CellBorders } from "../table/borders";

/**
 * Tabellen wie in Word: Zellen mit Rahmen, Spaltenbreiten in Twips (im Editor in px), verbundene Zellen, Schattierung, Rahmen.
 * Eine Zelle enthält Absätze, Listen und Bilder, keine Überschriften und keine verschachtelten Tabellen. Zellen können
 * ohne Rahmen sein (aus Word übernommen, etwa für nebeneinander stehende Bilder). Eine Tabelle ist nie
 * das Letzte im Dokument: Word verlangt dahinter einen Absatz (siehe useDocumentEditor.ts).
 */

export const DocTable = Table.configure({
  // Das Ziehen der Spalten macht table/columnDrag.ts (wie in Word gibt die Nachbarspalte den Platz ab)
  resizable: false,
  cellMinWidth: 36,
  allowTableNodeSelection: false,
  renderWrapper: true,
});

export const DocTableRow = TableRow.extend({
  // Das Original erlaubt auch Kopfzellen; die gibt es hier nicht
  content: "tableCell*",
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
