import { getSchema, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableMap } from "@tiptap/pm/tables";
import { describe, expect, it } from "vitest";
import { DocImage } from "../extensions/Images";
import { DocTable, DocTableCell, DocTableRow } from "../extensions/Tables";
import { buildTable, distributeColumns, dragColumns, fitColumns, setColumnWidths, readGrid, splitCellInGrid, type SizedGrid } from "./grid";

const schema = getSchema([StarterKit, DocImage, DocTable, DocTableRow, DocTableCell]);

const cell = (text: string, colwidth: number[], extra: Record<string, unknown> = {}): JSONContent => ({
  type: "tableCell",
  attrs: { colspan: colwidth.length, rowspan: 1, colwidth, ...extra },
  content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : undefined }],
});
const table = (...rows: JSONContent[][]) => schema.nodeFromJSON({ type: "table", content: rows.map((content) => ({ type: "tableRow", content })) });

/** Je Zeile die Texte der Zellen mit Breite und Höhe, so liest man das Ergebnis am leichtesten */
function show(node: ReturnType<typeof table>) {
  const out: string[] = [];
  node.forEach((row) => {
    const cells: string[] = [];
    row.forEach((c) => cells.push(`${c.textContent || "·"}:${(c.attrs.colwidth as number[]).reduce((a, b) => a + b, 0)}${c.attrs.rowspan > 1 ? `x${c.attrs.rowspan}` : ""}`));
    out.push(cells.join(" "));
  });
  return out;
}

function split(node: ReturnType<typeof table>, text: string, cols: number, rows: number) {
  const grid = readGrid(node) as SizedGrid;
  const next = buildTable(node, splitCellInGrid(grid, grid.cells.findIndex((c) => c.node.textContent === text), cols, rows));
  // Ein gültiges Raster: keine Lücken, keine Überlappungen
  expect(TableMap.get(next).problems).toBeNull();
  next.check();
  return show(next);
}

const simple = () => table([cell("a", [200]), cell("b", [200])], [cell("c", [200]), cell("d", [200])]);

describe("Zellen teilen", () => {
  it("in zwei Spalten: die Zelle darunter überspannt beide", () => {
    expect(split(simple(), "a", 2, 1)).toEqual(["a:100 ·:100 b:200", "c:200 d:200"]);
  });

  it("in zwei Zeilen: die Zelle daneben wird höher", () => {
    expect(split(simple(), "a", 1, 2)).toEqual(["a:200 b:200x2", "·:200", "c:200 d:200"]);
  });

  it("in Spalten und Zeilen zugleich", () => {
    expect(split(simple(), "d", 2, 2)).toEqual(["a:200 b:200", "c:200x2 d:100 ·:100", "·:100 ·:100"]);
  });

  it("eine verbundene Zelle zurück in ihre Spalten, mit deren Breiten", () => {
    const merged = table([cell("ab", [150, 250])], [cell("c", [150]), cell("d", [250])]);
    expect(split(merged, "ab", 2, 1)).toEqual(["ab:150 ·:250", "c:150 d:250"]);
  });

  it("eine hohe Zelle in ihre Zeilen, ohne neue anzulegen", () => {
    const tall = table([cell("a", [200], { rowspan: 2 }), cell("b", [200])], [cell("d", [200])]);
    expect(split(tall, "a", 1, 2)).toEqual(["a:200 b:200", "·:200 d:200"]);
  });
});

describe("Spaltenbreiten begrenzen", () => {
  it("lässt eine passende Tabelle in Ruhe, auch wenn sie wie aus Word wenig in den Rand ragt", () => {
    expect(fitColumns([300, 300], 600, null)).toBeNull();
    expect(fitColumns([307, 307], 600, [307, 307])).toBeNull();
  });

  it("rückt nach dem Einfügen einer Spalte alle zusammen", () => {
    expect(fitColumns([300, 300, null], 600, [300, 300])).toEqual([200, 200, 200]);
  });

});

describe("Spaltenlinie ziehen", () => {
  it("zwischen zwei Spalten bleibt die Tabelle gleich breit", () => {
    expect(dragColumns([300, 300], 1, 50, 600)).toEqual([350, 250]);
    expect(dragColumns([300, 300], 1, -1000, 600)).toEqual([24, 576]);
    expect(dragColumns([300, 300], 1, 1000, 600)).toEqual([576, 24]);
  });

  it("am rechten Rand höchstens bis zum Seitenrand", () => {
    expect(dragColumns([200, 200], 2, 500, 600)).toEqual([200, 400]);
    expect(dragColumns([300, 300], 2, 40, 600)).toEqual([300, 300]);
    expect(dragColumns([300, 300], 2, -100, 600)).toEqual([300, 200]);
  });
});

describe("Spaltenbreite als Zahl", () => {
  it("einer Spalte: wie die Linie daneben ziehen", () => {
    expect(setColumnWidths([200, 200, 200], 0, 1, 300, 600)).toEqual([300, 100, 200]);
  });

  it("mehrerer Spalten: der Rest gibt Platz ab", () => {
    expect(setColumnWidths([200, 200, 200], 0, 2, 250, 600)).toEqual([250, 250, 100]);
    expect(setColumnWidths([200, 200, 200], 0, 3, 100, 600)).toEqual([100, 100, 100]);
    expect(setColumnWidths([200, 200, 200], 0, 3, 500, 600)).toEqual([200, 200, 200]);
  });

  it("gleichmäßig verteilen behält die Summe", () => {
    expect(distributeColumns([100, 200, 300], 0, 3)).toEqual([200, 200, 200]);
    expect(distributeColumns([100, 200, 300], 1, 3)).toEqual([100, 250, 250]);
  });
});
