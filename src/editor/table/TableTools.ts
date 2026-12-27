import { Extension } from "@tiptap/core";
import { DEFAULT_MARGINS, ROW_BORDER, type CellMargins } from "../extensions/Tables";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { cellAround, CellSelection, isInTable, selectedRect, TableMap } from "@tiptap/pm/tables";
import { Mapping } from "@tiptap/pm/transform";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { borderAttrs, edgesFor, presetActive, sideOf, SIDES, type Border, type Line, type Preset, type Side } from "./borders";
import { tableDrag } from "./tableDrag";
import { buildTable, canSplitColumns, distributeColumns, fitColumns, readGrid, setColumnWidths, splitCellInGrid, type Grid } from "./grid";

/**
 * Was Tabellen über TipTap hinaus können wie in Word: Sie bleiben innerhalb der Seitenränder, Zellen lassen sich teilen,
 * und man kommt mit der Schreibmarke davor und dahinter.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableTools: {
      /** Teilt die Zelle an der Schreibmarke in so viele Spalten und Zeilen */
      splitTableCell: (cols: number, rows: number) => ReturnType;
      /** Rahmen der markierten Zellen (oder der Zelle an der Schreibmarke) wie im Menü "Rahmen" von Word */
      setTableBorders: (preset: Preset, pen: Line) => ReturnType;
      /** Abstände vom Zellrand zum Text für die ganze Tabelle (Twips) */
      setCellMargins: (margins: CellMargins) => ReturnType;
      /** Wie die neun Felder "Ausrichtung" in Word: senkrecht an der Zelle, waagrecht an ihren Absätzen */
      setCellAlignment: (horizontal: "left" | "center" | "right", vertical: "top" | "center" | "bottom") => ReturnType;
      /** Mindesthöhe (px) der markierten Zeilen; null: so hoch wie der Inhalt */
      setRowHeight: (height: number | null) => ReturnType;
      /** Breite (px) der markierten Spalten */
      setColumnWidth: (width: number) => ReturnType;
      distributeRows: () => ReturnType;
      distributeColumns: () => ReturnType;
    };
  }
}

/** Die eine Zelle an der Schreibmarke, mit ihrer Tabelle; null außerhalb oder bei mehreren markierten Zellen */
export function cellAtSelection(state: EditorState) {
  const { selection } = state;
  if (selection instanceof CellSelection && selection.$anchorCell.pos !== selection.$headCell.pos) return null;
  const $cell = selection instanceof CellSelection ? selection.$anchorCell : cellAround(selection.$from);
  if (!$cell) return null;
  const table = $cell.node(-1);
  const tableStart = $cell.start(-1);
  const rect = TableMap.get(table).findCell($cell.pos - tableStart);
  const grid = readGrid(table);
  const index = grid.cells.findIndex((c) => c.r0 === rect.top && c.c0 === rect.left);
  return { table, tableStart, grid, index };
}

/** Ob die Zelle an der Schreibmarke sich in `cols` Spalten teilen lässt */
export function canSplitCell(state: EditorState, cols: number): boolean {
  const found = cellAtSelection(state);
  return !!found && canSplitColumns(found.grid, found.grid.cells[found.index], cols);
}

/** Die markierten Zellen als Rechteck im Raster der Tabelle */
function selectedCells(state: EditorState) {
  if (!isInTable(state)) return null;
  const rect = selectedRect(state);
  return { rect, grid: readGrid(rect.table) };
}

/** Die Höhe jeder Zeile im Fenster, ohne Rahmen, in px des Dokuments */
function rowHeights(view: EditorView, table: PMNode, tableStart: number): number[] {
  const out: number[] = [];
  table.forEach((_, offset) => {
    const dom = view.nodeDOM(tableStart + offset) as HTMLElement | null;
    out.push(dom ? dom.offsetHeight - ROW_BORDER : 0);
  });
  return out;
}

/** Höhe und Breite der Zelle an der Schreibmarke in px */
export function cellSize(view: EditorView): { height: number; width: number } | null {
  const found = selectedCells(view.state);
  if (!found) return null;
  const { rect, grid } = found;
  const measured = rowHeights(view, rect.table, rect.tableStart)[rect.top];
  // Gemessen wird in ganzen Pixeln; gilt die eingestellte Höhe, wird diese genannt
  const set = Number(rect.table.child(rect.top).attrs.rowHeight) || 0;
  return { height: set && measured <= set + 1 ? set : measured, width: grid.widths[rect.left] ?? 0 };
}

/** Schreibt neue Spaltenbreiten in alle Zellen */
function writeWidths(tr: Transaction, rect: ReturnType<typeof selectedRect>, grid: Grid, widths: number[]): void {
  for (const cell of grid.cells) {
    tr.setNodeMarkup(rect.tableStart + rect.map.map[cell.r0 * rect.map.width + cell.c0], undefined, { ...cell.node.attrs, colwidth: widths.slice(cell.c0, cell.c1) });
  }
}

/** Setzt die Höhe der Zeilen `from` bis `to` */
function writeHeights(tr: Transaction, table: PMNode, tableStart: number, from: number, to: number, height: number | null): void {
  table.forEach((row, offset, index) => {
    if (index >= from && index < to) tr.setNodeMarkup(tableStart + offset, undefined, { ...row.attrs, rowHeight: height });
  });
}

/** Welche Schaltflächen im Menü "Rahmen" gedrückt sind, und welche hier etwas bewirken können */
export function borderState(state: EditorState, pen: Line, presets: Preset[]): { active: Preset[]; possible: Preset[] } {
  const found = selectedCells(state);
  if (!found) return { active: [], possible: [] };
  const { rect, grid } = found;
  return {
    active: presets.filter((p) => presetActive(grid.cells, rect, p, pen)),
    possible: presets.filter((p) => edgesFor(grid.cells, rect, p).some((e) => !e.neighbour)),
  };
}

/** Unterste und rechte Zellen bekommen Klassen für die Zeichnung der Rahmen */
function cellClasses(state: EditorState): DecorationSet {
  const out: Decoration[] = [];
  state.doc.descendants((table, pos) => {
    if (table.type.name !== "table") return true;
    const map = TableMap.get(table);
    for (const offset of new Set(map.map)) {
      const cell = table.nodeAt(offset)!;
      const rect = map.findCell(offset);
      const names = [rect.right === map.width && "tc-right", rect.bottom === map.height && "tc-bottom"].filter(Boolean).join(" ");
      if (names) out.push(Decoration.node(pos + 1 + offset, pos + 1 + offset + cell.nodeSize, { class: names }));
    }
    return false;
  });
  return DecorationSet.create(state.doc, out);
}

/** Legt eine leere Zeile an `pos` an und setzt die Schreibmarke hinein */
function paragraphAt(view: EditorView, pos: number, count = 1): void {
  const paragraph = view.state.schema.nodes.paragraph;
  const tr = view.state.tr.insert(pos, Array.from({ length: count }, () => paragraph.create()));
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 2 * count - 1)).scrollIntoView());
  view.focus();
}

/** Die obersten Blöcke mit ihrer Lage im Dokument */
function topBlocks(doc: PMNode): { node: PMNode; pos: number }[] {
  const out: { node: PMNode; pos: number }[] = [];
  doc.forEach((node, pos) => out.push({ node, pos }));
  return out;
}

/** Die Höhe einer leeren Zeile im Text, in Fenster-px */
export function lineStep(view: EditorView): number {
  const p = view.dom.querySelector<HTMLElement>(":scope > p") ?? view.dom;
  const css = getComputedStyle(p);
  const size = parseFloat(css.fontSize) || 15;
  const raw = parseFloat(css.lineHeight);
  const line = Number.isFinite(raw) ? (raw < 5 ? raw * size : raw) : size * 1.2;
  const zoom = view.dom.getBoundingClientRect().width / (view.dom.offsetWidth || 1) || 1;
  return (line + (parseFloat(css.paddingBottom) || 0)) * zoom;
}

/** So weit über einer Tabelle zählt ein Klick noch als "davor schreiben", in px */
const ABOVE = 24;

export const TableTools = Extension.create<{ getContentWidth: () => number; getContentHeight: () => number }>({
  name: "tableTools",
  // Vor den Tasten der Tabelle und der Absätze
  priority: 150,

  addOptions() {
    return { getContentWidth: () => 604, getContentHeight: () => 933 };
  },

  addCommands() {
    return {
      setTableBorders:
        (preset, pen) =>
        ({ state, tr, dispatch }) => {
          const found = selectedCells(state);
          if (!found) return false;
          const { rect, grid } = found;
          const edges = edgesFor(grid.cells, rect, preset);
          if (!edges.some((e) => !e.neighbour)) return false;
          if (dispatch) {
            // Ein zweiter Klick auf eine gedrückte Schaltfläche nimmt die Linien wieder weg
            const value: Border = preset === "none" || presetActive(grid.cells, rect, preset, pen) ? "none" : pen;
            const changed = new Map<number, Record<Side, Border>>();
            for (const { index, side } of edges) {
              const attrs = grid.cells[index].node.attrs;
              const sides = changed.get(index) ?? (Object.fromEntries(SIDES.map((s) => [s, sideOf(attrs, s)])) as Record<Side, Border>);
              sides[side] = value;
              changed.set(index, sides);
            }
            for (const [index, sides] of changed) {
              const cell = grid.cells[index];
              const at = rect.tableStart + rect.map.map[cell.r0 * rect.map.width + cell.c0];
              tr.setNodeMarkup(at, undefined, { ...cell.node.attrs, ...borderAttrs(sides) });
            }
            // setNodeMarkup verschiebt nichts, die Markierung bleibt
            dispatch(tr);
          }
          return true;
        },
      setCellMargins:
        (margins) =>
        ({ state, tr, dispatch }) => {
          const found = selectedCells(state);
          if (!found) return false;
          const { rect } = found;
          const usual = (Object.keys(DEFAULT_MARGINS) as (keyof CellMargins)[]).every((side) => margins[side] === DEFAULT_MARGINS[side]);
          if (dispatch) dispatch(tr.setNodeMarkup(rect.tableStart - 1, undefined, { ...rect.table.attrs, cellMargins: usual ? null : margins }));
          return true;
        },
      setCellAlignment:
        (horizontal, vertical) =>
        ({ state, tr, dispatch }) => {
          const found = selectedCells(state);
          if (!found) return false;
          const { rect, grid } = found;
          if (dispatch) {
            for (const cell of grid.cells) {
              if (cell.r0 >= rect.bottom || cell.r1 <= rect.top || cell.c0 >= rect.right || cell.c1 <= rect.left) continue;
              const at = rect.tableStart + rect.map.map[cell.r0 * rect.map.width + cell.c0];
              tr.setNodeMarkup(at, undefined, { ...cell.node.attrs, valign: vertical === "top" ? null : vertical });
              cell.node.descendants((node, offset) => {
                if (node.type.name === "paragraph" || node.type.name === "image") tr.setNodeMarkup(at + 1 + offset, undefined, { ...node.attrs, textAlign: horizontal });
                return true;
              });
            }
            dispatch(tr);
          }
          return true;
        },
      setRowHeight:
        (height) =>
        ({ state, tr, dispatch }) => {
          const found = selectedCells(state);
          if (!found) return false;
          const { rect } = found;
          if (dispatch) {
            writeHeights(tr, rect.table, rect.tableStart, rect.top, rect.bottom, height);
            dispatch(tr);
          }
          return true;
        },
      setColumnWidth:
        (width) =>
        ({ state, tr, dispatch }) => {
          const found = selectedCells(state);
          if (!found) return false;
          const { rect, grid } = found;
          const content = this.options.getContentWidth();
          const widths = fitColumns(grid.widths, content, grid.widths) ?? (grid.widths as number[]);
          if (dispatch) {
            writeWidths(tr, rect, grid, setColumnWidths(widths, rect.left, rect.right, width, content));
            dispatch(tr);
          }
          return true;
        },
      // Wie in Word: die markierten, ohne Markierung mehrerer alle
      distributeRows:
        () =>
        ({ state, tr, view, dispatch }) => {
          const found = selectedCells(state);
          if (!found) return false;
          const { rect } = found;
          const [from, to] = rect.bottom - rect.top > 1 ? [rect.top, rect.bottom] : [0, rect.map.height];
          if (to - from < 2) return false;
          if (dispatch) {
            const heights = rowHeights(view, rect.table, rect.tableStart).slice(from, to);
            const each = Math.round((heights.reduce((a, b) => a + b, 0) / heights.length) * 15) / 15;
            writeHeights(tr, rect.table, rect.tableStart, from, to, each);
            dispatch(tr);
          }
          return true;
        },
      distributeColumns:
        () =>
        ({ state, tr, dispatch }) => {
          const found = selectedCells(state);
          if (!found) return false;
          const { rect, grid } = found;
          const [from, to] = rect.right - rect.left > 1 ? [rect.left, rect.right] : [0, rect.map.width];
          if (to - from < 2) return false;
          if (dispatch) {
            const widths = fitColumns(grid.widths, this.options.getContentWidth(), grid.widths) ?? (grid.widths as number[]);
            writeWidths(tr, rect, grid, distributeColumns(widths, from, to));
            dispatch(tr);
          }
          return true;
        },
      splitTableCell:
        (cols, rows) =>
        ({ state, tr, dispatch }) => {
          const found = cellAtSelection(state);
          if (!found || cols * rows < 2) return false;
          const { table, tableStart, grid, index } = found;
          if (!canSplitColumns(grid, grid.cells[index], cols)) return false;
          if (dispatch) {
            const widths = fitColumns(grid.widths, this.options.getContentWidth(), grid.widths) ?? (grid.widths as number[]);
            const split = splitCellInGrid({ ...grid, widths }, index, cols, rows);
            const next = buildTable(table, split);
            tr.replaceWith(tableStart - 1, tableStart - 1 + table.nodeSize, next);
            const first = TableMap.get(next).positionAt(split.first.r0, split.first.c0, next);
            tr.setSelection(TextSelection.near(tr.doc.resolve(tableStart + first + 1)));
            dispatch(tr.scrollIntoView());
          }
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Wie in Word: Eingabe ganz am Anfang der ersten Zelle schiebt eine Zeile vor die Tabelle, wenn davor keine ist
      Enter: () => {
        const { state, view } = this.editor;
        const { $from, empty } = state.selection;
        if (!empty || $from.parentOffset !== 0 || $from.depth < 4 || $from.node(1).type.name !== "table") return false;
        if ($from.index(1) !== 0 || $from.index(2) !== 0 || $from.index(3) !== 0) return false;
        const before = $from.index(0) === 0 ? null : state.doc.child($from.index(0) - 1);
        if (before && before.type.name !== "table") return false;
        paragraphAt(view, $from.before(1));
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      tableDrag(options.getContentWidth, options.getContentHeight),
      new Plugin({
        key: new PluginKey("tableTools"),
        // Nach jeder Änderung an einer Tabelle (Spalte eingefügt, Breite gezogen, eingefügt aus der Ablage): im Rand bleiben
        appendTransaction(transactions, oldState, state) {
          // Rückgängig und Wiederholen stellen einen früheren Stand genau so her, wie er war
          if (!transactions.some((t) => t.docChanged) || transactions.some(isHistoryTransaction)) return null;
          const unchanged = new Set<PMNode>();
          oldState.doc.descendants((node) => {
            if (node.type.name === "table") unchanged.add(node);
          });
          const mapping = new Mapping();
          transactions.forEach((t) => mapping.appendMapping(t.mapping));
          const tr = state.tr;
          state.doc.descendants((node, pos) => {
            if (node.type.name !== "table") return true;
            if (unchanged.has(node)) return false;
            const old = oldState.doc.nodeAt(mapping.invert().map(pos));
            const before: Grid["widths"] | null = old?.type === node.type ? readGrid(old).widths : null;
            const grid = readGrid(node);
            // Nur Inhalt geändert: die Breiten bleiben, wie sie sind (auch die aus einer Word-Datei)
            if (before && before.length === grid.widths.length && before.every((w, i) => w === grid.widths[i])) return false;
            const widths = fitColumns(grid.widths, options.getContentWidth(), before);
            if (!widths) return false;
            const map = TableMap.get(node);
            for (const cell of grid.cells) {
              const at = pos + 1 + map.map[cell.r0 * map.width + cell.c0];
              tr.setNodeMarkup(at, undefined, { ...cell.node.attrs, colwidth: widths.slice(cell.c0, cell.c1) });
            }
            return false;
          });
          return tr.docChanged ? tr : null;
        },
        props: {
          decorations: cellClasses,
          handleDOMEvents: {
            // Klick knapp über eine Tabelle, vor der keine Zeile steht: dort eine anlegen
            mousedown: (view, event) => {
              if (event.button !== 0 || event.target !== view.dom) return false;
              const blocks = topBlocks(view.state.doc);
              for (let i = 0; i < blocks.length; i++) {
                if (blocks[i].node.type.name !== "table" || (i > 0 && blocks[i - 1].node.type.name !== "table")) continue;
                const rect = (view.nodeDOM(blocks[i].pos) as HTMLElement | null)?.getBoundingClientRect();
                if (!rect || event.clientY >= rect.top || event.clientY < rect.top - ABOVE) continue;
                event.preventDefault();
                paragraphAt(view, blocks[i].pos);
                return true;
              }
              return false;
            },
            // "Klicken und Eingeben" wie in Word: Doppelklick ins Leere unter dem Text füllt bis dorthin mit leeren Zeilen
            dblclick: (view, event) => {
              if (event.target !== view.dom) return false;
              const last = view.dom.lastElementChild;
              if (!last) return false;
              const step = lineStep(view);
              const count = Math.round((event.clientY - last.getBoundingClientRect().bottom) / step);
              if (count < 1 || count > 60) return false;
              paragraphAt(view, view.state.doc.content.size, count);
              return true;
            },
          },
        },
      }),
    ];
  },
});
