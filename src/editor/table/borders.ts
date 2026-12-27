import type { GridCell } from "./grid";

/**
 * Rahmen wie in Word: Jede Zelle hat vier Seiten, jede mit Stil, Stärke (in Achtelpunkt, wie `w:sz`) und Farbe oder ohne
 * Linie. Eine Kante zwischen zwei Zellen gehört beiden; wer sie ändert, ändert beide Seiten. Ohne eigene Angabe gilt der
 * einfache schwarze Rahmen 0,5 pt, bei Zellen ohne Rahmen (`borderless`) keiner.
 */

export type Side = "top" | "right" | "bottom" | "left";
export type LineStyle = "single" | "dashed" | "dotted" | "double";
export interface Line {
  style: LineStyle;
  size: number;
  color: string;
}
export type Border = Line | "none";
export type CellBorders = Partial<Record<Side, Border>>;

export const SIDES: Side[] = ["top", "right", "bottom", "left"];
export const DEFAULT_LINE: Line = { style: "single", size: 4, color: "000000" };
/** Die Stärken im Menü, in Achtelpunkt (¼ bis 6 pt) */
export const LINE_SIZES = [2, 4, 6, 8, 12, 18, 24, 36, 48];
export const LINE_STYLES: { id: LineStyle; label: string }[] = [
  { id: "single", label: "Durchgezogen" },
  { id: "dashed", label: "Gestrichelt" },
  { id: "dotted", label: "Gepunktet" },
  { id: "double", label: "Doppelt" },
];

export const sameBorder = (a: Border, b: Border) => (a === "none" || b === "none" ? a === b : a.style === b.style && a.size === b.size && a.color === b.color);

/** Was an dieser Seite der Zelle gilt */
export function sideOf(attrs: Record<string, unknown>, side: Side): Border {
  return (attrs.borders as CellBorders | null | undefined)?.[side] ?? (attrs.borderless ? "none" : DEFAULT_LINE);
}

/** Die Attribute einer Zelle aus ihren vier Seiten; nur Abweichungen vom Üblichen werden gespeichert */
export function borderAttrs(sides: Record<Side, Border>): { borderless: boolean; borders: CellBorders | null } {
  const borderless = SIDES.every((s) => sides[s] === "none");
  const own = borderless ? [] : SIDES.filter((s) => !sameBorder(sides[s], DEFAULT_LINE));
  return { borderless, borders: own.length ? Object.fromEntries(own.map((s) => [s, sides[s]])) : null };
}

export type Preset = "all" | "bottom" | "top" | "left" | "right" | "outer" | "inner" | "insideH" | "insideV" | "none";
type Part = "top" | "right" | "bottom" | "left" | "insideH" | "insideV";

/** Die Schaltflächen im Menü in der Reihenfolge von Word */
export const PRESETS: { id: Preset; label: string; parts: Part[] }[] = [
  { id: "all", label: "Alle Rahmenlinien", parts: ["top", "right", "bottom", "left", "insideH", "insideV"] },
  { id: "bottom", label: "Rahmenlinie unten", parts: ["bottom"] },
  { id: "top", label: "Rahmenlinie oben", parts: ["top"] },
  { id: "left", label: "Rahmenlinie links", parts: ["left"] },
  { id: "right", label: "Rahmenlinie rechts", parts: ["right"] },
  { id: "outer", label: "Rahmenlinien außen", parts: ["top", "right", "bottom", "left"] },
  { id: "inner", label: "Rahmenlinien innen", parts: ["insideH", "insideV"] },
  { id: "insideH", label: "Innere waagrechte Linien", parts: ["insideH"] },
  { id: "insideV", label: "Innere senkrechte Linien", parts: ["insideV"] },
  { id: "none", label: "Kein Rahmen", parts: ["top", "right", "bottom", "left", "insideH", "insideV"] },
];

export interface Rect {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Edge {
  index: number;
  side: Side;
  /** Nachbar außerhalb der Auswahl, der dieselbe Kante hat */
  neighbour: boolean;
}

/** Welche Zellseiten zu dieser Wahl gehören, wenn die Zellen in `rect` markiert sind */
export function edgesFor(cells: GridCell[], rect: Rect, preset: Preset): Edge[] {
  const parts = new Set(PRESETS.find((p) => p.id === preset)!.parts);
  const out: Edge[] = [];
  cells.forEach((c, index) => {
    const add = (side: Side, neighbour = false) => out.push({ index, side, neighbour });
    if (c.r0 >= rect.top && c.r1 <= rect.bottom && c.c0 >= rect.left && c.c1 <= rect.right) {
      if (parts.has(c.r0 === rect.top ? "top" : "insideH")) add("top");
      if (parts.has(c.r1 === rect.bottom ? "bottom" : "insideH")) add("bottom");
      if (parts.has(c.c0 === rect.left ? "left" : "insideV")) add("left");
      if (parts.has(c.c1 === rect.right ? "right" : "insideV")) add("right");
      return;
    }
    const sameCols = c.c0 < rect.right && c.c1 > rect.left;
    const sameRows = c.r0 < rect.bottom && c.r1 > rect.top;
    if (parts.has("top") && c.r1 === rect.top && sameCols) add("bottom", true);
    if (parts.has("bottom") && c.r0 === rect.bottom && sameCols) add("top", true);
    if (parts.has("left") && c.c1 === rect.left && sameRows) add("right", true);
    if (parts.has("right") && c.c0 === rect.right && sameRows) add("left", true);
  });
  return out;
}

/** Ob die Wahl schon so gezeichnet ist (dann ist ihre Schaltfläche gedrückt, und ein Klick nimmt die Linien weg) */
export function presetActive(cells: GridCell[], rect: Rect, preset: Preset, pen: Line): boolean {
  const own = edgesFor(cells, rect, preset).filter((e) => !e.neighbour);
  const want: Border = preset === "none" ? "none" : pen;
  return own.length > 0 && own.every((e) => sameBorder(sideOf(cells[e.index].node.attrs, e.side), want));
}

const CSS_STYLE: Record<LineStyle, string> = { single: "solid", dashed: "dashed", dotted: "dotted", double: "double" };
/** Breite am Bildschirm; eine Doppellinie braucht Platz für zwei Striche und die Lücke */
export const lineWidthPx = (line: Line) => Math.max(line.style === "double" ? 3 : 1, line.style === "double" ? line.size / 2 : line.size / 6);
export const lineCss = (line: Line) => `${lineWidthPx(line)}px ${CSS_STYLE[line.style]} #${line.color}`;

/** CSS-Variablen für die Zeichnung im Editor (siehe editor.css) */
export function borderStyle(borders: CellBorders): string {
  const out: string[] = [];
  for (const side of SIDES) {
    const border = borders[side];
    if (!border) continue;
    const s = side[0];
    out.push(`--b${s}: ${border === "none" ? "var(--gridline)" : lineCss(border)}`);
    if (border !== "none") out.push(`--w${s}: ${lineWidthPx(border)}px`);
    // Die obere Linie nimmt wie in Word Platz über dem Text ein
    if (side === "top") out.push(`--pt: ${border === "none" ? 0 : border.size / 8}pt`);
  }
  return out.join("; ");
}
