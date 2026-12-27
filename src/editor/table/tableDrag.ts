import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import { ROW_BORDER } from "../extensions/Tables";
import { dragColumns, fitColumns, readGrid } from "./grid";

/** So nahe an einer Linie kann man sie greifen, in px; bei Zeilen knapper, sie sind niedrig und man will in den Text klicken */
const HANDLE = 5;
const ROW_HANDLE = 4;

interface Hit {
  axis: "col" | "row";
  table: HTMLTableElement;
  tablePos: number;
  /** Die Linie, ab 1 gezählt: rechts neben bzw. unter der Spalte oder Zeile mit dieser Nummer */
  boundary: number;
  /** Lage der Linie im Fenster */
  at: number;
}

/** Die Spalten- oder Zeilenlinie unter dem Zeiger */
function boundaryAt(view: EditorView, event: MouseEvent): Hit | null {
  const cell = (event.target as Element).closest?.("td");
  const table = cell?.closest("table");
  if (!cell || !table || !view.dom.contains(table)) return null;
  const rect = cell.getBoundingClientRect();
  const col = event.clientX - rect.left <= HANDLE ? "left" : rect.right - event.clientX <= HANDLE ? "right" : null;
  const row = event.clientY - rect.top <= ROW_HANDLE ? "top" : rect.bottom - event.clientY <= ROW_HANDLE ? "bottom" : null;
  if (!col && !row) return null;
  const $inside = view.state.doc.resolve(view.posAtDOM(cell, 0));
  for (let depth = $inside.depth; depth > 2; depth--) {
    if ($inside.node(depth).type.name !== "tableCell") continue;
    const map = TableMap.get($inside.node(depth - 2));
    const found = map.findCell($inside.before(depth) - $inside.start(depth - 2));
    const tablePos = $inside.before(depth - 2);
    // Die linke und die obere Kante der Tabelle bleiben, wo sie sind
    const across = col === "left" ? found.left : col === "right" ? found.right : 0;
    if (col && across) return { axis: "col", table, tablePos, boundary: across, at: col === "left" ? rect.left : rect.right };
    const down = row === "top" ? found.top : row === "bottom" ? found.bottom : 0;
    if (row && down) return { axis: "row", table, tablePos, boundary: down, at: row === "top" ? rect.top : rect.bottom };
    return null;
  }
  return null;
}

/** Die Zeilen der Tabelle im Fenster, ohne die Abstandszeilen des Seitenumbruchs */
const rowElements = (table: HTMLTableElement) => Array.from(table.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr:not(.pgbrk-row)"));

/**
 * Spalten und Zeilen mit der Maus ziehen wie in Word. Während des Ziehens ändert sich nur die Anzeige, beim Loslassen
 * entsteht ein einziger Schritt für Rückgängig. Esc bricht ab.
 */
export function tableDrag(getContentWidth: () => number, getContentHeight: () => number): Plugin {
  let guide: HTMLDivElement | null = null;
  let dragging: (() => void) | null = null;

  const showGuide = (table: HTMLTableElement, axis: Hit["axis"], at: number) => {
    if (!guide) guide = document.body.appendChild(document.createElement("div"));
    guide.className = "table-guide";
    const r = table.getBoundingClientRect();
    Object.assign(
      guide.style,
      axis === "col" ? { left: `${at - 1}px`, top: `${r.top}px`, width: "2px", height: `${r.height}px` } : { left: `${r.left}px`, top: `${at - 1}px`, width: `${r.width}px`, height: "2px" },
    );
  };
  /** Gemeinsames Ende eines Zugs: Ereignisse abmelden; `commit` schreibt das Ergebnis, sonst stellt `restore` wieder her */
  const track = (view: EditorView, cursor: string, move: (e: MouseEvent) => void, commit: () => boolean, restore: () => void) => {
    const finish = (apply: boolean) => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", up);
      window.removeEventListener("keydown", key, true);
      document.body.classList.remove(cursor);
      dragging = null;
      hideGuide(view);
      if (!apply || !commit()) restore();
    };
    const onMove = (e: MouseEvent) => (e.buttons ? move(e) : finish(true));
    const up = () => finish(true);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      finish(false);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", up);
    window.addEventListener("keydown", key, true);
    document.body.classList.add(cursor);
    dragging = () => finish(false);
  };
  const hideGuide = (view: EditorView) => {
    guide?.remove();
    guide = null;
    view.dom.style.cursor = "";
  };
  /** Lage der Linie, aus den Breiten der Spalten */
  const lineX = (table: HTMLTableElement, widths: number[], boundary: number) => {
    const r = table.getBoundingClientRect();
    const total = widths.reduce((a, b) => a + b, 0);
    return r.left + (r.width * widths.slice(0, boundary).reduce((a, b) => a + b, 0)) / total;
  };

  const startColumn = (view: EditorView, hit: Hit, startX: number) => {
    const node = view.state.doc.nodeAt(hit.tablePos)!;
    const grid = readGrid(node);
    const widths = fitColumns(grid.widths, getContentWidth(), grid.widths) ?? (grid.widths as number[]);
    const cols = Array.from(hit.table.querySelectorAll<HTMLTableColElement>(":scope > colgroup > col"));
    const before = [hit.table, ...cols].map((el) => el.style.cssText);
    const scale = hit.table.getBoundingClientRect().width / (hit.table.offsetWidth || 1) || 1;
    let next = widths;

    const move = (e: MouseEvent) => {
      next = dragColumns(widths, hit.boundary, (e.clientX - startX) / scale, getContentWidth());
      cols.forEach((col, i) => (col.style.width = `${next[i]}px`));
      hit.table.style.width = `${next.reduce((a, b) => a + b, 0)}px`;
      hit.table.style.minWidth = "";
      showGuide(hit.table, "col", lineX(hit.table, next, hit.boundary));
    };
    const commit = () => {
      if (!next.some((w, i) => Math.abs(w - widths[i]) > 0.5) || view.state.doc.nodeAt(hit.tablePos) !== node) return false;
      const map = TableMap.get(node);
      const tr = view.state.tr;
      for (const cell of grid.cells) {
        tr.setNodeMarkup(hit.tablePos + 1 + map.map[cell.r0 * map.width + cell.c0], undefined, { ...cell.node.attrs, colwidth: next.slice(cell.c0, cell.c1) });
      }
      view.dispatch(tr);
      return true;
    };
    track(view, "col-dragging", move, commit, () => [hit.table, ...cols].forEach((el, i) => (el.style.cssText = before[i])));
  };

  const startRow = (view: EditorView, hit: Hit, startY: number) => {
    const node = view.state.doc.nodeAt(hit.tablePos)!;
    const row = hit.boundary - 1;
    const tr = rowElements(hit.table)[row];
    if (!tr) return;
    const scale = hit.table.getBoundingClientRect().width / (hit.table.offsetWidth || 1) || 1;
    const height = () => tr.getBoundingClientRect().height / scale - ROW_BORDER;
    const start = height();
    // Die Vorschau läuft über eine eigene Regel: Änderungen an der Zeile selbst würde der Editor sofort zurücknehmen
    const rule = document.head.appendChild(document.createElement("style"));
    hit.table.dataset.rowDrag = "true";
    const preview = (px: number) => {
      rule.textContent = `.doc table[data-row-drag] > tbody > tr:nth-child(${Array.from(tr.parentElement!.children).indexOf(tr) + 1}) { height: ${px}px !important; }`;
    };
    preview(0);
    // Niedriger als ihr Inhalt wird eine Zeile nicht
    const natural = height();
    preview(start + ROW_BORDER);
    let next = start;

    const move = (e: MouseEvent) => {
      next = Math.min(getContentHeight() - 20, Math.max(natural, start + (e.clientY - startY) / scale));
      preview(next + ROW_BORDER);
      showGuide(hit.table, "row", tr.getBoundingClientRect().bottom);
    };
    const restore = () => {
      rule.remove();
      delete hit.table.dataset.rowDrag;
    };
    const commit = () => {
      if (Math.abs(next - start) <= 0.5 || view.state.doc.nodeAt(hit.tablePos) !== node) return false;
      let pos = hit.tablePos + 1;
      for (let r = 0; r < row; r++) pos += node.child(r).nodeSize;
      const rowHeight = next > natural + 0.5 ? Math.round(next * 15) / 15 : null;
      restore();
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.child(row).attrs, rowHeight }));
      return true;
    };
    track(view, "row-dragging", move, commit, restore);
  };

  return new Plugin({
    key: new PluginKey("tableDrag"),
    view: (view) => ({
      destroy: () => {
        dragging?.();
        hideGuide(view);
      },
    }),
    props: {
      handleDOMEvents: {
        mousemove: (view, event) => {
          if (dragging || !view.editable) return false;
          const hit = event.buttons ? null : boundaryAt(view, event);
          if (!hit) {
            hideGuide(view);
            return false;
          }
          view.dom.style.cursor = hit.axis === "col" ? "col-resize" : "row-resize";
          showGuide(hit.table, hit.axis, hit.at);
          return false;
        },
        mouseleave: (view) => {
          if (!dragging) hideGuide(view);
          return false;
        },
        mousedown: (view, event) => {
          if (event.button !== 0 || !view.editable) return false;
          const hit = boundaryAt(view, event);
          if (!hit) return false;
          event.preventDefault();
          if (hit.axis === "col") startColumn(view, hit, event.clientX);
          else startRow(view, hit, event.clientY);
          return true;
        },
      },
    },
  });
}
