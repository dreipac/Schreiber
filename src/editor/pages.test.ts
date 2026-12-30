import { describe, expect, it } from "vitest";
import { EditorState } from "@tiptap/pm/state";
import { getSchema, type JSONContent } from "@tiptap/core";
import { TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import { DocImage } from "./extensions/Images";
import { CHAR_MARKS } from "./extensions/CharFormat";
import { DocLink } from "./extensions/DocLink";
import { InlineImage } from "./extensions/InlineImage";
import { PageBreak } from "./extensions/PageBreak";
import { PageCount, PageNumber } from "./extensions/PageFields";
import { ParagraphFormat } from "./extensions/ParagraphFormat";
import { Shapes } from "./extensions/Shapes";
import { ParagraphMark } from "./extensions/ParagraphMark";
import { DocTable, DocTableCell, DocTableRow } from "./extensions/Tables";
import { TableOfContents, TocEntry, TocTitle } from "./extensions/TableOfContents";
import { TextFormat } from "./extensions/TextFormat";
import { CaptionNumber } from "./extensions/Captions";
import { Bookmarks } from "./extensions/Bookmarks";
import { Footnote } from "./extensions/Footnote";
import { deletePages, pageRanges } from "./pages";

const schema = getSchema([
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, blockquote: false, code: false, codeBlock: false, horizontalRule: false, strike: false, link: false }),
  TableOfContents,
  TocTitle,
  TocEntry,
  DocTable,
  DocTableRow,
  DocTableCell,
  PageNumber,
  PageCount,
  CaptionNumber,
  Footnote,
  InlineImage,
  DocImage,
  TextStyle,
  TextFormat,
  ...CHAR_MARKS,
  DocLink,
  ParagraphMark,
  ParagraphFormat,
  Bookmarks,
  Shapes,
  PageBreak,
  TextAlign.configure({ types: ["paragraph", "heading", "image"], alignments: ["left", "center", "right", "justify"] }),
]);

const p = (text: string, attrs?: Record<string, unknown>): JSONContent => ({ type: "paragraph", ...(attrs ? { attrs } : {}), ...(text ? { content: [{ type: "text", text }] } : {}) });
const item = (text: string): JSONContent => ({ type: "listItem", content: [p(text)] });
const row = (text: string): JSONContent => ({ type: "tableRow", content: [{ type: "tableCell", content: [p(text)] }] });
const make = (...content: JSONContent[]) => {
  const doc = schema.nodeFromJSON({ type: "doc", content });
  doc.check();
  return doc;
};

/** Die Stelle vor dem ersten Zeichen von `text`, also wie der Seitenumbruch eine Zeile meldet */
function at(doc: ReturnType<typeof make>, text: string): number {
  let found = -1;
  doc.descendants((node, pos) => {
    const i = node.isText ? node.text!.indexOf(text) : -1;
    if (i >= 0 && found < 0) found = pos + i;
    return found < 0;
  });
  return found;
}

/** Löscht die Seiten und gibt je Block des Ergebnisses seinen Text (mit "|" zwischen den Teilen) zurück */
function remove(doc: ReturnType<typeof make>, firstWords: string[], chosen: number[]) {
  const tr = EditorState.create({ doc }).tr;
  deletePages(tr, [0, ...firstWords.map((w) => at(doc, w))], chosen);
  tr.doc.check();
  const out: string[] = [];
  tr.doc.forEach((node) => out.push(node.textBetween(0, node.content.size, "|")));
  return { out, doc: tr.doc };
}

describe("Seiten löschen", () => {
  const doc = make(p("eins"), p("zwei"), p("drei"), p("vier"), p("fünf"), p("sechs"));
  const starts = ["drei", "fünf"];

  it("entfernt genau den Text der gewählten Seite", () => {
    expect(remove(doc, starts, [1]).out).toEqual(["eins", "zwei", "fünf", "sechs"]);
    expect(remove(doc, starts, [0]).out).toEqual(["drei", "vier", "fünf", "sechs"]);
    expect(remove(doc, starts, [2]).out).toEqual(["eins", "zwei", "drei", "vier"]);
  });

  it("nimmt mehrere Seiten auf einmal, auch nicht benachbarte", () => {
    expect(remove(doc, starts, [0, 2]).out).toEqual(["drei", "vier"]);
    expect(pageRanges(doc, [0, at(doc, "drei"), at(doc, "fünf")], [0, 1])).toHaveLength(1);
  });

  it("lässt einen leeren Absatz, wenn alle Seiten gehen", () => {
    expect(remove(doc, starts, [0, 1, 2]).out).toEqual([""]);
  });

  it("schneidet einen Absatz, der über die Seitengrenze läuft, an der Grenze", () => {
    const long = make(p("Anfang Mitte"), p("Weiter Ende"), p("Schluss"));
    expect(remove(long, ["Mitte", "Ende"], [1]).out).toEqual(["Anfang Ende", "Schluss"]);
    expect(remove(long, ["Mitte", "Schluss"], [1]).out).toEqual(["Anfang ", "Schluss"]);
    expect(remove(long, ["Weiter", "Ende"], [1]).out).toEqual(["Anfang Mitte", "Ende", "Schluss"]);
    expect(remove(long, ["Mitte"], [1]).out).toEqual(["Anfang "]);
  });

  it("nimmt aus Tabellen ganze Zeilen", () => {
    const table = make(p("vor"), { type: "table", content: [row("A"), row("B"), row("C"), row("D")] }, p("nach"));
    expect(remove(table, ["C"], [1]).out).toEqual(["vor", "A|B"]);
    expect(remove(table, ["C"], [0]).out).toEqual(["C|D", "nach"]);
    expect(remove(table, ["B", "D"], [1]).out).toEqual(["vor", "A|D", "nach"]);
    expect(remove(table, ["A", "nach"], [1]).out).toEqual(["vor", "nach"]);
  });

  it("nimmt aus Listen nur die Punkte der Seite", () => {
    const list = make(p("vor"), { type: "bulletList", content: [item("a"), item("b"), item("c")] }, p("nach"));
    expect(remove(list, ["b"], [0]).out).toEqual(["b|c", "nach"]);
    expect(remove(list, ["b"], [1]).out).toEqual(["vor", "a"]);
    expect(remove(list, ["b", "nach"], [1]).out).toEqual(["vor", "a", "nach"]);
  });

  it("behält den Seitenumbruch, wenn die gelöschte Seite mit einem begann", () => {
    const forced = make(p("eins"), p("zwei", { pageBreakBefore: true }), p("drei"));
    const r = remove(forced, ["zwei", "drei"], [1]);
    expect(r.out).toEqual(["eins", "drei"]);
    expect(r.doc.child(1).attrs.pageBreakBefore).toBe(true);
    // Die letzte Seite verschwindet mit ihrem Umbruch
    expect(remove(forced, ["zwei"], [1]).out).toEqual(["eins"]);
  });
});
