/**
 * Tabellenlinien für den Bildschirm. Die Seite wird für den Zoom als Ganzes gestreckt (transform: scale); eine dünne
 * CSS-Linie liegt dabei zwischen den Bildpunkten und wird grau und breit. Deshalb zeichnet TableLines.tsx die Linien ein
 * zweites Mal als SVG ohne Kantenglättung, jede genau ganze Bildpunkte breit. Lage, Farbe und Art kommen aus den
 * CSS-Rahmen (editor.css); am Layout ändert sich nichts, und gedruckt werden weiter die CSS-Rahmen.
 */

/** Ein Rahmen, wie ihn der Browser berechnet hat */
export interface LineStyle {
  /** Breite in Layout-px */
  width: number;
  style: string;
  color: string;
}

export interface CellLines {
  /** Lage der Zelle in Layout-px */
  left: number;
  top: number;
  right: number;
  bottom: number;
  borderTop: LineStyle | null;
  borderLeft: LineStyle | null;
  /** Nur am rechten bzw. unteren Rand der Tabelle (unten auch vor einem Seitenwechsel) */
  borderRight: LineStyle | null;
  borderBottom: LineStyle | null;
}

/** Eine zu zeichnende Linie: ein gefülltes Rechteck, oder ein Strich mit Muster (gestrichelt, gepunktet) */
export type Shape =
  | { kind: "rect"; x: number; y: number; width: number; height: number; color: string }
  | { kind: "dash"; x1: number; y1: number; x2: number; y2: number; width: number; dash: string; color: string };

/** Ganze Bildpunkte für eine Breite in Layout-px; `scale` sind Bildpunkte je Layout-px */
export const devicePx = (width: number, scale: number) => Math.max(1, Math.floor(width * scale + 0.01));

function line(out: Shape[], border: LineStyle, horizontal: boolean, at: number, from: number, to: number, scale: number) {
  const total = devicePx(border.width, scale);
  const rect = (offset: number, thickness: number) =>
    out.push(
      horizontal
        ? { kind: "rect", x: from, y: at + offset, width: to - from, height: thickness, color: border.color }
        : { kind: "rect", x: at + offset, y: from, width: thickness, height: to - from, color: border.color },
    );

  if (border.style === "dashed" || border.style === "dotted") {
    const thickness = total / scale;
    const unit = border.style === "dashed" ? 3 * total : total;
    const middle = at + thickness / 2;
    const dash = `${unit / scale} ${unit / scale}`;
    out.push(
      horizontal
        ? { kind: "dash", x1: from, y1: middle, x2: to, y2: middle, width: thickness, dash, color: border.color }
        : { kind: "dash", x1: middle, y1: from, x2: middle, y2: to, width: thickness, dash, color: border.color },
    );
  } else if (border.style === "double") {
    // Zwei Striche mit Lücke, zusammen mindestens drei Bildpunkte
    const whole = Math.max(3, total);
    const stroke = Math.max(1, Math.floor(whole / 3));
    rect(0, stroke / scale);
    rect((whole - stroke) / scale, stroke / scale);
  } else {
    rect(0, total / scale);
  }
}

/** Die Linien aller Zellen als Formen. Waagrechte und senkrechte treffen sich an den Ecken ohne Lücke. */
export function tableShapes(cells: CellLines[], scale: number): Shape[] {
  const out: Shape[] = [];
  for (const cell of cells) {
    const { left, top, right, bottom, borderTop, borderLeft, borderRight, borderBottom } = cell;
    // So weit über die Ecke, wie die Linie dort wirklich breit ist, sonst steht sie einen Bildpunkt vor
    const overRight = borderRight ? devicePx(borderRight.width, scale) / scale : 0;
    const overBottom = borderBottom ? devicePx(borderBottom.width, scale) / scale : 0;
    if (borderTop) line(out, borderTop, true, top, left, right + overRight, scale);
    if (borderLeft) line(out, borderLeft, false, left, top, bottom + overBottom, scale);
    if (borderRight) line(out, borderRight, false, right, top, bottom + overBottom, scale);
    if (borderBottom) line(out, borderBottom, true, bottom, left, right + overRight, scale);
  }
  return out;
}
