import { Extension } from "@tiptap/core";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { cellAround, CellSelection, TableMap } from "@tiptap/pm/tables";
import { Mapping } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
import { buildTable, canSplitColumns, fitColumns, readGrid, splitCellInGrid, type Grid } from "./grid";

/**
 * Was Tabellen über TipTap hinaus können wie in Word: Sie bleiben innerhalb der Seitenränder, Zellen lassen sich teilen,
 * und man kommt mit der Schreibmarke davor und dahinter.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableTools: {
      /** Teilt die Zelle an der Schreibmarke in so viele Spalten und Zeilen */
      splitTableCell: (cols: number, rows: number) => ReturnType;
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

export const TableTools = Extension.create<{ getContentWidth: () => number }>({
  name: "tableTools",
  // Vor den Tasten der Tabelle und der Absätze
  priority: 150,

  addOptions() {
    return { getContentWidth: () => 604 };
  },

  addCommands() {
    return {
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
