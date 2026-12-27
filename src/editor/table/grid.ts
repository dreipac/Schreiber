import type { Node as PMNode } from "@tiptap/pm/model";
import { TableMap } from "@tiptap/pm/tables";

/**
 * Eine Tabelle als Raster: Spaltenbreiten, Zahl der Zeilen und jede Zelle mit dem Rechteck, das sie belegt. Damit lässt
 * sich rechnen (Breiten begrenzen, Zellen teilen), ohne mit verbundenen Zellen in den Knoten hantieren zu müssen.
 */

export interface GridCell {
  node: PMNode;
  /** Zeilen r0 bis r1 und Spalten c0 bis c1, das Ende zählt nicht mit */
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

export interface Grid {
  /** Breite je Spalte in px; null, wenn keine Zelle eine angibt */
  widths: (number | null)[];
  rows: number;
  /** Eigenschaften je Zeile (z. B. die Höhe) */
  rowAttrs: Record<string, unknown>[];
  cells: GridCell[];
}

/** Ein Raster, in dem jede Spalte eine Breite hat */
export type SizedGrid = Omit<Grid, "widths"> & { widths: number[] };

/** Schmaler wird keine Spalte beim Teilen und Ziehen (Text braucht neben dem Innenabstand etwas Platz) */
export const MIN_COL_WIDTH = 24;
/** So viel darf eine Tabelle breiter sein als der Text: Word lässt den Zellabstand (2 × 0,19 cm) in den Rand ragen */
export const OVERHANG = 15;

export function readGrid(table: PMNode): Grid {
  const map = TableMap.get(table);
  const widths: (number | null)[] = Array.from({ length: map.width }, () => null);
  const cells: GridCell[] = [];
  const seen = new Set<number>();
  for (const pos of map.map) {
    if (seen.has(pos)) continue;
    seen.add(pos);
    const node = table.nodeAt(pos)!;
    const { left, right, top, bottom } = map.findCell(pos);
    const colwidth = node.attrs.colwidth as number[] | null;
    for (let i = 0; i < right - left; i++) if (!widths[left + i] && colwidth?.[i]) widths[left + i] = colwidth[i];
    cells.push({ node, r0: top, r1: bottom, c0: left, c1: right });
  }
  return { widths, rows: map.height, rowAttrs: Array.from({ length: map.height }, (_, r) => table.child(r).attrs), cells };
}

export function buildTable(table: PMNode, grid: SizedGrid): PMNode {
  const rowType = table.child(0).type;
  const rows = Array.from({ length: grid.rows }, (_, r) =>
    rowType.create(
      grid.rowAttrs[r],
      grid.cells
        .filter((c) => c.r0 === r)
        .sort((a, b) => a.c0 - b.c0)
        .map((c) => c.node.type.create({ ...c.node.attrs, colspan: c.c1 - c.c0, rowspan: c.r1 - c.r0, colwidth: grid.widths.slice(c.c0, c.c1) }, c.node.content)),
    ),
  );
  return table.type.create(table.attrs, rows);
}

/** Auf ganze Twips (1/15 px), damit die Werte in Word genau so ankommen */
const twips = (px: number) => Math.round(px * 15) / 15;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/**
 * Die Spaltenbreiten so, dass die Tabelle im Text bleibt. Passt sie nicht, rücken alle Spalten im Verhältnis zusammen,
 * wie in Word beim Einfügen einer Spalte. `before` sind die Breiten vor der Änderung. Gibt null zurück, wenn nichts zu
 * ändern ist.
 */
export function fitColumns(widths: (number | null)[], contentWidth: number, before: (number | null)[] | null): number[] | null {
  const known = widths.filter((w): w is number => !!w);
  // Eine neue Spalte bekommt so viel wie die anderen im Schnitt
  const fill = known.length ? sum(known) / known.length : contentWidth / widths.length;
  const out = widths.map((w) => w || fill);
  const total = sum(out);
  if (total <= contentWidth + OVERHANG) return known.length === widths.length ? null : out.map(twips);

  const oldTotal = before && before.every((w) => !!w) ? sum(before as number[]) : 0;
  // Ragte die Tabelle schon vorher ein wenig in den Rand (aus Word), bleibt das so
  const limit = oldTotal >= contentWidth && oldTotal <= contentWidth + OVERHANG ? oldTotal : contentWidth;
  const scaled = out.map((w) => twips((w * limit) / total));
  scaled[scaled.length - 1] = twips(scaled[scaled.length - 1] + limit - sum(scaled));
  return scaled;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Eine Spaltenlinie um `delta` px ziehen wie in Word: Zwischen zwei Spalten gibt die eine ab, was die andere bekommt,
 * die Tabelle bleibt gleich breit. Am rechten Rand wird die Tabelle breiter (höchstens bis zum Seitenrand) oder
 * schmaler. `boundary` zählt die Linien ab 1 (rechts neben der ersten Spalte).
 */
export function dragColumns(widths: number[], boundary: number, delta: number, contentWidth: number): number[] {
  const out = [...widths];
  const left = widths[boundary - 1];
  const low = Math.min(0, MIN_COL_WIDTH - left);
  if (boundary < widths.length) {
    const right = widths[boundary];
    out[boundary - 1] = twips(left + clamp(delta, low, Math.max(0, right - MIN_COL_WIDTH)));
    out[boundary] = twips(left + right - out[boundary - 1]);
  } else {
    const total = sum(widths);
    const limit = total <= contentWidth + OVERHANG ? Math.max(contentWidth, total) : contentWidth;
    out[boundary - 1] = twips(left + clamp(delta, low, Math.max(0, limit - total)));
  }
  return out;
}

/**
 * Setzt die Spalten `from` bis `to` (ohne `to`) auf die Breite `value`. Eine einzelne Spalte verhält sich wie beim
 * Ziehen ihrer rechten Linie. Bei mehreren gibt zuerst der Rest der Tabelle Platz ab, wenn sie sonst zu breit würde.
 */
export function setColumnWidths(widths: number[], from: number, to: number, value: number, contentWidth: number): number[] {
  const want = Math.max(MIN_COL_WIDTH, value);
  if (to - from === 1) return dragColumns(widths, to, want - widths[from], contentWidth);
  const out = widths.map((w, i) => (i >= from && i < to ? want : w));
  const limit = Math.max(contentWidth, Math.min(sum(widths), contentWidth + OVERHANG));
  const others = out.map((_, i) => i).filter((i) => i < from || i >= to);
  const room = sum(others.map((i) => out[i] - MIN_COL_WIDTH));
  const excess = sum(out) - limit;
  if (excess > 0 && room > 0) for (const i of others) out[i] -= Math.min(excess, room) * ((out[i] - MIN_COL_WIDTH) / room);
  const still = sum(out) - limit;
  if (still > 0.01) for (let i = from; i < to; i++) out[i] -= still / (to - from);
  return out.map(twips);
}

/** Die Spalten `from` bis `to` (ohne `to`) gleich breit, zusammen so breit wie vorher */
export function distributeColumns(widths: number[], from: number, to: number): number[] {
  const total = sum(widths.slice(from, to));
  const each = twips(total / (to - from));
  return widths.map((w, i) => (i < from || i >= to ? w : i === to - 1 ? twips(total - each * (to - from - 1)) : each));
}

/** Ob sich die Zelle in so viele Spalten teilen lässt, ohne dass sie zu schmal werden */
export const canSplitColumns = (grid: Grid, cell: GridCell, cols: number) => sum(grid.widths.slice(cell.c0, cell.c1).map((w) => w ?? 0)) / cols >= MIN_COL_WIDTH || cols <= cell.c1 - cell.c0;

/**
 * Teilt eine Zelle wie "Zellen teilen" in Word in `cols` Spalten und `rows` Zeilen. Die anderen Zellen behalten ihre
 * Größe: Neue Rasterlinien überspannen sie. Der Inhalt bleibt in der ersten Teilzelle. `grid` braucht alle Breiten.
 */
export function splitCellInGrid(grid: SizedGrid, index: number, cols: number, rows: number): SizedGrid & { first: GridCell } {
  const target = grid.cells[index];
  const xs = grid.widths.reduce<number[]>((all, w) => [...all, all[all.length - 1] + w], [0]);
  const x0 = xs[target.c0];
  const x1 = xs[target.c1];
  const pieces = cols === target.c1 - target.c0 ? xs.slice(target.c0, target.c1 + 1) : Array.from({ length: cols + 1 }, (_, i) => x0 + ((x1 - x0) * i) / cols);
  const lines = [...xs];
  for (const x of pieces) if (!lines.some((l) => Math.abs(l - x) < 1)) lines.push(x);
  lines.sort((a, b) => a - b);
  const column = (x: number) => lines.findIndex((l) => Math.abs(l - x) < 1);
  const widths = lines.slice(1).map((l, i) => twips(l - lines[i]));

  const height = target.r1 - target.r0;
  // Mehr Zeilen als die Zelle belegt: Unter ihrer letzten Zeile entstehen neue; Nachbarn dort werden höher
  const extra = Math.max(0, rows - height);
  const shift = (row: number) => (row >= target.r1 ? row + extra : row);
  const others = grid.cells
    .filter((_, i) => i !== index)
    .map((c) => ({ node: c.node, r0: shift(c.r0), r1: shift(c.r1), c0: column(xs[c.c0]), c1: column(xs[c.c1]) }));

  const rowStart = (j: number) => target.r0 + Math.floor((j * (height + extra)) / rows);
  const split: GridCell[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const node = i === 0 && j === 0 ? target.node : target.node.type.createAndFill(target.node.attrs)!;
      split.push({ node, r0: rowStart(j), r1: rowStart(j + 1), c0: column(pieces[i]), c1: column(pieces[i + 1]) });
    }
  }
  // Neue Zeilen sind so hoch wie ihr Inhalt
  const rowAttrs = [...grid.rowAttrs.slice(0, target.r1), ...Array.from({ length: extra }, () => ({})), ...grid.rowAttrs.slice(target.r1)];
  return { widths, rows: grid.rows + extra, rowAttrs, cells: [...others, ...split], first: split[0] };
}
