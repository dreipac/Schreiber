import { describe, expect, it } from "vitest";
import { EditorState, TextSelection, type Command } from "@tiptap/pm/state";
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
import { removeBreakAfter, removeBreakBefore, removeEmptyBreakLine } from "./extensions/PageBreak";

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

const p = (text: string, broken = false): JSONContent => ({ type: "paragraph", ...(broken ? { attrs: { pageBreakBefore: true } } : {}), ...(text ? { content: [{ type: "text", text }] } : {}) });
const list = (...items: JSONContent[]): JSONContent => ({ type: "bulletList", content: items.map((item) => ({ type: "listItem", content: [item] })) });

/** Führt den Befehl aus, mit der Schreibmarke am Anfang oder Ende des Absatzes Nummer `block` (in Lesereihenfolge) */
function press(command: Command, content: JSONContent[], block: number, at: "start" | "end") {
  const doc = schema.nodeFromJSON({ type: "doc", content });
  const blocks: number[] = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock) blocks.push(at === "start" ? pos + 1 : pos + node.nodeSize - 1);
  });
  let state = EditorState.create({ doc, selection: TextSelection.create(doc, blocks[block]) });
  const handled = command(state, (tr) => (state = state.apply(tr)));
  const rows: string[] = [];
  state.doc.descendants((node) => {
    if (node.isTextblock) rows.push(`${node.attrs.pageBreakBefore ? "|" : ""}${node.textContent}`);
  });
  return { handled, rows, cursor: state.selection.$from.parent.textContent, doc: state.doc };
}

describe("leere Zeile mit Seitenumbruch löschen", () => {
  it("gibt den Umbruch an den folgenden Absatz weiter", () => {
    const r = press(removeEmptyBreakLine, [p("eins"), p("", true), p("zwei")], 1, "start");
    expect(r.rows).toEqual(["eins", "|zwei"]);
    expect(r.cursor).toBe("zwei");
  });

  it("gibt ihn an den ersten Eintrag einer folgenden Liste weiter", () => {
    expect(press(removeEmptyBreakLine, [p("eins"), p("", true), list(p("a"), p("b"))], 1, "start").rows).toEqual(["eins", "|a", "b"]);
  });

  it("entfernt einen leeren Listeneintrag ganz", () => {
    const r = press(removeEmptyBreakLine, [list(p("a"), p("", true)), p("zwei")], 1, "start");
    expect(r.rows).toEqual(["a", "|zwei"]);
    expect(r.doc.child(0).childCount).toBe(1);
  });

  it("lässt die leere Zeile am Ende des Dokuments der gewohnten Rücktaste", () => {
    expect(press(removeEmptyBreakLine, [p("eins"), p("", true)], 1, "start").handled).toBe(false);
    expect(press(removeBreakBefore, [p("eins"), p("", true)], 1, "start").handled).toBe(false);
  });
});

describe("Umbruch mit Rücktaste und Entf entfernen", () => {
  it("entfernt mit der Rücktaste zuerst nur den Umbruch", () => {
    expect(press(removeBreakBefore, [p("eins"), p("zwei", true)], 1, "start").rows).toEqual(["eins", "zwei"]);
    expect(press(removeBreakBefore, [list(p("a")), p("zwei", true)], 1, "start").rows).toEqual(["a", "zwei"]);
  });

  it("entfernt ihn mit Entf am Ende der Zeile davor", () => {
    expect(press(removeBreakAfter, [p("eins"), p("zwei", true)], 0, "end").rows).toEqual(["eins", "zwei"]);
    expect(press(removeBreakAfter, [list(p("a")), p("zwei", true)], 0, "end").rows).toEqual(["a", "zwei"]);
  });

  it("greift nicht, wo kein Umbruch ist", () => {
    expect(press(removeBreakBefore, [p("eins"), p("zwei")], 1, "start").handled).toBe(false);
    expect(press(removeBreakAfter, [p("eins"), p("zwei")], 0, "end").handled).toBe(false);
  });
});
