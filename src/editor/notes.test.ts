import { describe, expect, it } from "vitest";
import { DEFAULT_NOTES, checkNotes, formatNote, noteLabels } from "./notes";

describe("Zählweisen der Fuß- und Endnoten", () => {
  it("schreibt die Zahlen wie Word", () => {
    expect([1, 4, 9, 14].map((n) => formatNote(n, "lowerRoman"))).toEqual(["i", "iv", "ix", "xiv"]);
    expect([1, 26, 27].map((n) => formatNote(n, "upperLetter"))).toEqual(["A", "Z", "AA"]);
    expect([1, 2, 3, 4, 5].map((n) => formatNote(n, "symbol"))).toEqual(["*", "†", "‡", "§", "**"]);
  });

  const notes = [
    { fid: "a", end: false },
    { fid: "x", end: true },
    { fid: "b", end: false },
    { fid: "c", end: false },
  ];

  it("zählt Fußnoten und Endnoten getrennt", () => {
    expect(noteLabels(notes, DEFAULT_NOTES)).toEqual({ a: "1", b: "2", c: "3", x: "i" });
  });

  it("beginnt auf Wunsch auf jeder Seite neu", () => {
    const settings = { ...DEFAULT_NOTES, foot: { format: "lowerLetter" as const, start: 1, restartEachPage: true } };
    expect(noteLabels(notes, settings, { a: 0, b: 0, c: 1 })).toEqual({ a: "a", b: "b", c: "a", x: "i" });
  });

  it("nimmt für Unbrauchbares aus einer Datei die Werte von Word", () => {
    expect(checkNotes({ foot: { format: "quatsch", start: -3 } })).toEqual(DEFAULT_NOTES);
  });
});
