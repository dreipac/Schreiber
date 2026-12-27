import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import { dragColumns, fitColumns, readGrid } from "./grid";

/** So nahe an einer Spaltenlinie kann man sie greifen, in px */
const HANDLE = 5;

interface Hit {
  table: HTMLTableElement;
  tablePos: number;
  boundary: number;
}

/** Die Spaltenlinie unter dem Zeiger */
function boundaryAt(view: EditorView, event: MouseEvent): Hit | null {
  const cell = (event.target as Element).closest?.("td");
  const table = cell?.closest("table");
  if (!cell || !table || !view.dom.contains(table)) return null;
  const rect = cell.getBoundingClientRect();
  const side = event.clientX - rect.left <= HANDLE ? "left" : rect.right - event.clientX <= HANDLE ? "right" : null;
  if (!side) return null;
  const $inside = view.state.doc.resolve(view.posAtDOM(cell, 0));
  for (let depth = $inside.depth; depth > 2; depth--) {
    if ($inside.node(depth).type.name !== "tableCell") continue;
    const map = TableMap.get($inside.node(depth - 2));
    const found = map.findCell($inside.before(depth) - $inside.start(depth - 2));
    const boundary = side === "left" ? found.left : found.right;
    // Die linke Kante der Tabelle bleibt am Textrand
    return boundary ? { table, tablePos: $inside.before(depth - 2), boundary } : null;
  }
  return null;
}

/**
 * Spalten mit der Maus breiter und schmaler ziehen wie in Word. Während des Ziehens ändert sich nur die Anzeige, beim
 * Loslassen entsteht ein einziger Schritt für Rückgängig. Esc bricht ab.
 */
export function columnDrag(getContentWidth: () => number): Plugin {
  let guide: HTMLDivElement | null = null;
  let dragging: (() => void) | null = null;

  const showGuide = (table: HTMLTableElement, x: number) => {
    if (!guide) {
      guide = document.body.appendChild(document.createElement("div"));
      guide.className = "col-guide";
    }
    const r = table.getBoundingClientRect();
    Object.assign(guide.style, { left: `${x - 1}px`, top: `${r.top}px`, height: `${r.height}px` });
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

  const start = (view: EditorView, hit: Hit, startX: number) => {
    const node = view.state.doc.nodeAt(hit.tablePos)!;
    const grid = readGrid(node);
    const widths = fitColumns(grid.widths, getContentWidth(), grid.widths) ?? (grid.widths as number[]);
    const cols = Array.from(hit.table.querySelectorAll<HTMLTableColElement>(":scope > colgroup > col"));
    const before = [hit.table, ...cols].map((el) => el.style.cssText);
    const scale = hit.table.getBoundingClientRect().width / (hit.table.offsetWidth || 1) || 1;
    let next = widths;

    const show = () => {
      cols.forEach((col, i) => (col.style.width = `${next[i]}px`));
      hit.table.style.width = `${next.reduce((a, b) => a + b, 0)}px`;
      hit.table.style.minWidth = "";
      showGuide(hit.table, lineX(hit.table, next, hit.boundary));
    };
    const finish = (apply: boolean) => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      window.removeEventListener("keydown", key, true);
      document.body.classList.remove("col-dragging");
      dragging = null;
      hideGuide(view);
      if (apply && next.some((w, i) => Math.abs(w - widths[i]) > 0.5) && view.state.doc.nodeAt(hit.tablePos) === node) {
        const map = TableMap.get(node);
        const tr = view.state.tr;
        for (const cell of grid.cells) {
          tr.setNodeMarkup(hit.tablePos + 1 + map.map[cell.r0 * map.width + cell.c0], undefined, { ...cell.node.attrs, colwidth: next.slice(cell.c0, cell.c1) });
        }
        view.dispatch(tr);
      } else {
        [hit.table, ...cols].forEach((el, i) => (el.style.cssText = before[i]));
      }
    };
    const move = (e: MouseEvent) => {
      if (!e.buttons) return finish(true);
      next = dragColumns(widths, hit.boundary, (e.clientX - startX) / scale, getContentWidth());
      show();
    };
    const up = () => finish(true);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      finish(false);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    window.addEventListener("keydown", key, true);
    document.body.classList.add("col-dragging");
    dragging = () => finish(false);
  };

  return new Plugin({
    key: new PluginKey("columnDrag"),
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
          const cell = (event.target as Element).closest("td")!.getBoundingClientRect();
          view.dom.style.cursor = "col-resize";
          showGuide(hit.table, event.clientX - cell.left <= HANDLE ? cell.left : cell.right);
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
          start(view, hit, event.clientX);
          return true;
        },
      },
    },
  });
}
