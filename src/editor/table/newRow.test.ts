import { getSchema, type JSONContent } from "@tiptap/core";
import { TextAlign } from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { StarterKit } from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { EmptyMarks, emptyMarksPlugin } from "../extensions/EmptyMarks";
import { DocImage } from "../extensions/Images";
import { ParagraphFormat } from "../extensions/ParagraphFormat";
import { paragraphMarkStyle } from "../extensions/ParagraphMark";
import { DocTable, DocTableCell, DocTableRow } from "../extensions/Tables";
import { TextFormat } from "../extensions/TextFormat";
import { insertRow } from "./newRow";

const schema = getSchema([StarterKit, DocImage, DocTable, DocTableRow, DocTableCell, TextStyle, TextFormat, ParagraphFormat, EmptyMarks, TextAlign.configure({ types: ["paragraph"] })]);

const style = { type: "textStyle", attrs: { fontFamily: "Arial", fontSize: 9 } };
const text = (value: string, attrs: Record<string, unknown> = {}): JSONContent => ({
  type: "paragraph",
  attrs,
  content: [{ type: "text", text: value, marks: [{ type: "bold" }, style] }],
});
const cell = (content: JSONContent, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "tableCell", attrs, content: [content] });
const row = (cells: JSONContent[], attrs: Record<string, unknown> = {}): JSONContent => ({ type: "tableRow", attrs, content: cells });

/** Ein Zustand mit der Schreibmarke im angegebenen Wort */
function stateAt(rows: JSONContent[], word: string) {
  const doc = schema.nodeFromJSON({ type: "doc", content: [{ type: "table", content: rows }, { type: "paragraph" }] });
  let at = 0;
  doc.descendants((node, pos) => {
    if (node.text === word) at = pos + 1;
  });
  return EditorState.create({ doc, selection: TextSelection.create(doc, at), plugins: [emptyMarksPlugin()] });
}

function insert(state: EditorState, after = true): EditorState {
  let tr: Transaction | undefined;
  expect(insertRow(state, (t) => (tr = t), after)).toBe(true);
  return state.apply(tr!);
}

/** Wie Tab: die Schreibmarke in die erste Zelle der Zeile setzen */
function enterRow(state: EditorState, index: number): EditorState {
  const table = state.doc.firstChild!;
  let pos = 1;
  for (let i = 0; i < index; i++) pos += table.child(i).nodeSize;
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos + 3)));
}

describe("neue Tabellenzeile", () => {
  const filled = [
    row([cell(text("Name", { textAlign: "right", spaceAfter: 120 }), { background: "DDDDDD", valign: "center", colwidth: [100] }), cell(text("Preis"), { colwidth: [200] })], {
      rowHeight: 40,
    }),
  ];

  it("übernimmt Höhe, Zellen, Absatzwerte und Schrift, aber keinen Text", () => {
    const table = insert(stateAt(filled, "Preis")).doc.firstChild!;
    const added = table.child(1);
    expect(added.attrs.rowHeight).toBe(40);
    expect(added.child(0).attrs).toMatchObject({ background: "DDDDDD", valign: "center", colwidth: [100] });
    const paragraph = added.child(0).firstChild!;
    expect(paragraph.content.size).toBe(0);
    expect(paragraph.attrs).toMatchObject({ textAlign: "right", spaceAfter: 120 });
    expect(paragraph.attrs.markFormat.map((m: { type: string }) => m.type).sort()).toEqual(["bold", "textStyle"]);
    expect(paragraphMarkStyle(paragraph)).toContain("font-size: 9pt");
  });

  it("schreibt in der neuen Zelle in derselben Schrift weiter", () => {
    const state = enterRow(insert(stateAt(filled, "Preis")), 1);
    expect(state.storedMarks?.map((m) => m.type.name).sort()).toEqual(["bold", "textStyle"]);
    const typed = state.apply(state.tr.insertText("Holz"));
    const paragraph = typed.doc.firstChild!.child(1).child(0).firstChild!;
    expect(paragraph.firstChild!.marks.map((m) => m.type.name).sort()).toEqual(["bold", "textStyle"]);
    expect(paragraph.attrs.markFormat).toBeNull();
  });

  it("merkt sich eine umgestellte Schrift in der leeren Zelle", () => {
    const state = enterRow(insert(stateAt(filled, "Preis")), 1);
    const changed = state.apply(state.tr.removeStoredMark(schema.marks.bold));
    expect(changed.doc.firstChild!.child(1).child(0).firstChild!.attrs.markFormat.map((m: { type: string }) => m.type)).toEqual(["textStyle"]);
  });

  it("behält verbundene Spalten und lässt senkrecht verbundene Zellen wachsen", () => {
    const rows = [
      row([cell(text("Hoch"), { rowspan: 2 }), cell(text("Oben"), { colspan: 2 })]),
      row([cell(text("Breit"), { colspan: 2, background: "FF0000" })]),
    ];
    const below = insert(stateAt(rows, "Breit")).doc.firstChild!.child(2);
    expect(below.childCount).toBe(2);
    expect(below.child(1).attrs).toMatchObject({ colspan: 2, background: "FF0000" });
    const between = insert(stateAt(rows, "Oben")).doc.firstChild!;
    expect(between.child(0).child(0).attrs.rowspan).toBe(3);
    expect(between.child(1).childCount).toBe(1);
    expect(between.child(1).child(0).attrs.colspan).toBe(2);
  });

  it("übernimmt beim Einfügen oberhalb die aktuelle Zeile und zählt Nummern unterhalb weiter", () => {
    const list = { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [text("Punkt")] }] };
    const rows = [row([cell(list)], { rowHeight: 30 })];
    expect(insert(stateAt(rows, "Punkt"), false).doc.firstChild!.child(0).attrs.rowHeight).toBe(30);
    const added = insert(stateAt(rows, "Punkt")).doc.firstChild!.child(1).child(0).firstChild!;
    expect(added.type.name).toBe("orderedList");
    expect(added.attrs.start).toBe(4);
    expect(added.textContent).toBe("");
  });
});
