import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { findMatches } from "./search";

const schema = getSchema([StarterKit]);
const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Haus und " }, { type: "text", text: "Ha", marks: [{ type: "bold" }] }, { type: "text", text: "ustür (haus)" }] },
    { type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "Haus\u00a0am See." }] },
  ],
});
const found = (query: string, matchCase = false, wholeWord = false) => findMatches(doc, query, { matchCase, wholeWord }).map((m) => doc.textBetween(m.from, m.to));

describe("Suchen", () => {
  it("findet über Formatierungen hinweg, mit und ohne Groß-/Kleinschreibung", () => {
    expect(found("haus")).toEqual(["Haus", "Haus", "haus", "Haus"]);
    expect(found("Haus", true)).toEqual(["Haus", "Haus", "Haus"]);
    expect(found("haus", false, true)).toEqual(["Haus", "haus", "Haus"]);
  });

  it("nimmt Sonderzeichen wörtlich, auch geschützte Leerzeichen, und geht nicht über Absätze", () => {
    expect(found("(haus)")).toEqual(["(haus)"]);
    expect(found(".")).toEqual(["."]);
    expect(found("Haus am")).toEqual(["Haus\u00a0am"]);
    expect(found("haus)a")).toEqual([]);
    expect(found("")).toEqual([]);
  });

  it("lässt nach dem Ersetzen von hinten die Stellen davor gültig", () => {
    const tr = EditorState.create({ doc }).tr;
    const matches = findMatches(doc, "haus", { matchCase: false, wholeWord: false });
    for (let i = matches.length - 1; i >= 0; i--) tr.insertText("Hof", matches[i].from, matches[i].to);
    expect(tr.doc.textContent).toBe("Hof und Hoftür (Hof)aHof\u00a0am See.");
  });
});
