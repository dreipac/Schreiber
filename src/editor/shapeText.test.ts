import { describe, expect, it } from "vitest";
import { cleanShapes, formatAllText, packRuns, runsOf, type Shape } from "./shapes";
import { docRuns, shapeTextDoc } from "./shapeTextEditor";

const shape = (patch: Partial<Shape> = {}): Shape => ({ kind: "rect", x: 0, y: 0, width: 100, height: 50, fill: "156082", stroke: null, strokeWidth: 1, behind: false, ...patch });

describe("Text in Formen: einzelne Stellen formatieren", () => {
  const mixed = shape({ text: "Ein fettes Wort", textRuns: [{ text: "Ein " }, { text: "fettes", bold: true }, { text: " Wort" }] });

  it("übersteht den Weg durch den kleinen Editor unverändert", () => {
    expect(packRuns(mixed, docRuns(shapeTextDoc(mixed), mixed))).toMatchObject({ text: mixed.text, textRuns: mixed.textRuns });
  });

  it("schaltet in einer fetten Form einzelne Wörter ab, auch über mehrere Zeilen", () => {
    const bold = shape({ textBold: true, text: "a\nb c", textRuns: [{ text: "a\nb " }, { text: "c", bold: false }] });
    expect(packRuns(bold, docRuns(shapeTextDoc(bold), bold))).toMatchObject({ textBold: true, textRuns: bold.textRuns });
  });

  it("macht aus überall Gleichem die Schrift der ganzen Form", () => {
    const all = runsOf(mixed).map((r) => ({ ...r, size: 18 }));
    expect(packRuns(mixed, all)).toMatchObject({ textSize: 18, textRuns: [{ text: "Ein " }, { text: "fettes", bold: true }, { text: " Wort" }] });
    expect(packRuns(mixed, runsOf(mixed).map((r) => ({ ...r, bold: false })))).toMatchObject({ textBold: undefined, textRuns: undefined });
  });

  it("formatiert bei markierter Form den ganzen Text", () => {
    expect(formatAllText(mixed, { textBold: true })).toMatchObject({ textBold: true, textRuns: undefined });
    // Die Ausrichtung betrifft die Stücke nicht
    expect(formatAllText(mixed, { textAlign: "right" })).toEqual({ textAlign: "right" });
  });

  it("verwirft Stücke, die nicht zum Text passen", () => {
    expect(cleanShapes([{ ...mixed, text: "anders" }])![0].textRuns).toBeUndefined();
    expect(cleanShapes([mixed])![0].textRuns).toEqual(mixed.textRuns);
  });
});
