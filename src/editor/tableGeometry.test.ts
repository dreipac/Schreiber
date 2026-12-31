import { describe, expect, it } from "vitest";
import { devicePx, tableShapes, type CellLines } from "./tableGeometry";

const solid = { width: 1.111, style: "solid", color: "black" };
const cell: CellLines = { left: 10, top: 20, right: 110, bottom: 40, borderTop: solid, borderLeft: solid, borderRight: solid, borderBottom: solid };

describe("Tabellenlinien am Bildschirm", () => {
  it("sind ganze Bildpunkte breit, mindestens einen", () => {
    expect(devicePx(1.111, 1.25)).toBe(1);
    expect(devicePx(1.111, 1.54)).toBe(1);
    expect(devicePx(1.111, 2)).toBe(2);
    expect(devicePx(1, 0.5)).toBe(1);
    expect(devicePx(2, 1.5)).toBe(3);
  });

  it("schließen an den Ecken", () => {
    const shapes = tableShapes([cell], 2);
    expect(shapes).toHaveLength(4);
    // oben reicht bis über die rechte Linie, links bis unter die untere
    const [top, left] = shapes as Extract<(typeof shapes)[number], { kind: "rect" }>[];
    expect(top).toMatchObject({ x: 10, y: 20, height: 1 });
    expect(top.width).toBeCloseTo(101);
    expect(left).toMatchObject({ x: 10, y: 20, width: 1 });
    expect(left.height).toBeCloseTo(21);
  });

  it("zeichnet Gitternetz gestrichelt und Doppellinien als zwei Striche", () => {
    const only = (style: string, width: number) => tableShapes([{ ...cell, borderTop: { width, style, color: "black" }, borderLeft: null, borderRight: null, borderBottom: null }], 1);
    expect(only("dashed", 1)).toEqual([{ kind: "dash", x1: 10, y1: 20.5, x2: 110, y2: 20.5, width: 1, dash: "3 3", color: "black" }]);
    expect(only("double", 3).map((s) => s.kind === "rect" && [s.y, s.height])).toEqual([[20, 1], [22, 1]]);
  });
});
