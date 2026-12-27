import type { Editor, JSONContent } from "@tiptap/core";
import { Table, TableCell, TableRow } from "@tiptap/extension-table";

/**
 * Tabellen wie in Word: Zellen mit Rahmen, Spaltenbreiten in Twips (im Editor in px), verbundene Zellen, Zellenfarbe.
 * Eine Zelle enthält Absätze, Listen und Bilder, keine Überschriften und keine verschachtelten Tabellen. Zellen können
 * ohne Rahmen sein (aus Word übernommen, etwa für nebeneinander stehende Bilder). Eine Tabelle ist nie
 * das Letzte im Dokument: Word verlangt dahinter einen Absatz (siehe useDocumentEditor.ts).
 */

/** Die Zellenfarben im Menü, so wie Word sie in der Palette anbietet (Hex ohne #, wie in der .docx) */
export const CELL_COLORS: { id: string | null; label: string }[] = [
  { id: null, label: "Keine Füllung" },
  { id: "F2F2F2", label: "Hellgrau" },
  { id: "D9D9D9", label: "Grau" },
  { id: "DEEAF6", label: "Hellblau" },
  { id: "E2EFDA", label: "Hellgrün" },
  { id: "FFF2CC", label: "Hellgelb" },
  { id: "FBE4D5", label: "Hellorange" },
];

export const DocTable = Table.configure({
  resizable: true,
  cellMinWidth: 36,
  lastColumnResizable: true,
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
        renderHTML: (attrs) => (attrs.background ? { "data-fill": attrs.background, style: `background-color: #${attrs.background}` } : {}),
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
