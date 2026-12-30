import { type JSONContent } from "@tiptap/core";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SETUP } from "../editor/page";
import { DEFAULT_STYLES } from "../editor/styles";
import { buildDocx } from "../export/docx";
import { importDocx } from "./docx";

/** Fußnoten müssen den Weg Word → Schreiber → Word beliebig oft unverändert überstehen */

const t = (text: string, ...marks: { type: string; attrs?: Record<string, unknown> }[]): JSONContent => ({ type: "text", text, ...(marks.length ? { marks } : {}) });
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const note = (n: number, ...content: JSONContent[]): JSONContent => ({ type: "footnote", attrs: { fid: `fn-w${n}`, n, content } });
const cell = (...content: JSONContent[]): JSONContent => ({ type: "tableCell", attrs: { colwidth: [300] }, content });

const DOC: JSONContent = {
  type: "doc",
  content: [
    p(t("Der Umsatz stieg"), note(1, p(t(" Laut "), t("Jahresbericht", { type: "italic" }), t(", Seite 4."))), t(" deutlich.")),
    { type: "table", content: [{ type: "tableRow", content: [cell(p(t("Zelle"), note(2, p(t(" In der Tabelle."))))), cell(p(t("leer")))] }] },
    p(
      t("Ende"),
      note(3, p(t(" Erster Absatz mit "), t("Link", { type: "link", attrs: { href: "https://example.com/quelle" } })), p(t("Zweiter Absatz", { type: "textStyle", attrs: { fontSize: 8 } }))),
    ),
  ],
};

/** Die Fußnoten eines Dokuments in Lesereihenfolge */
function notesOf(node: JSONContent, out: JSONContent[] = []): JSONContent[] {
  if (node.type === "footnote") out.push(node);
  node.content?.forEach((child) => notesOf(child, out));
  return out;
}

/** Ohne leere Attribute, damit "nicht gesetzt" und null gleich zählen */
const bare = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(bare)
    : value && typeof value === "object"
      ? Object.fromEntries(Object.entries(value).flatMap(([k, v]) => (v === null || v === undefined || (k === "attrs" && !Object.values(v as object).some((x) => x !== null)) ? [] : [[k, bare(v)]])))
      : value;

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

/** Eine Datei, wie das deutsche Word sie anlegt: Vorlagen "Funotentext" und "Funotenzeichen", Trennstriche mit Kennung -1 und 0 */
async function fromWord(): Promise<Uint8Array> {
  const zip = new JSZip();
  const run = (inner: string, style = "") => `<w:r>${style ? `<w:rPr><w:rStyle w:val="${style}"/></w:rPr>` : ""}${inner}</w:r>`;
  const text = (value: string) => run(`<w:t xml:space="preserve">${value}</w:t>`);
  zip.file("word/document.xml", `<w:document ${NS}><w:body><w:p>${text("Wort")}${run('<w:footnoteReference w:id="2"/>', "Funotenzeichen")}</w:p></w:body></w:document>`);
  zip.file(
    "word/styles.xml",
    `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Funotentext"><w:name w:val="footnote text"/><w:basedOn w:val="Standard"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="20"/></w:rPr></w:style><w:style w:type="character" w:styleId="Funotenzeichen"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style></w:styles>`,
  );
  const separator = (id: number, type: string) => `<w:footnote w:type="${type}" w:id="${id}"><w:p>${run(`<w:${type}/>`)}</w:p></w:footnote>`;
  zip.file(
    "word/footnotes.xml",
    `<w:footnotes ${NS}>${separator(-1, "separator")}${separator(0, "continuationSeparator")}<w:footnote w:id="2"><w:p><w:pPr><w:pStyle w:val="Funotentext"/></w:pPr>${run("<w:footnoteRef/>", "Funotenzeichen")}${text(" Quelle.")}</w:p></w:footnote></w:footnotes>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}

const part = async (bytes: Uint8Array, path: string) => (await JSZip.loadAsync(bytes)).file(path)?.async("string");

describe("Fußnoten in Word-Dateien", () => {
  it("schreibt sie, wie Word sie anlegt", async () => {
    const bytes = await buildDocx(DOC, DEFAULT_PAGE_SETUP);
    const document = (await part(bytes, "word/document.xml"))!;
    const notes = (await part(bytes, "word/footnotes.xml"))!;
    expect([...document.matchAll(/<w:footnoteReference w:id="(\d+)"/g)].map((m) => m[1])).toEqual(["1", "2", "3"]);
    expect(document).toContain('<w:rStyle w:val="FootnoteReference"/>');
    // Genau eine Nummer je Fußnote, keine in den Trennstrichen
    expect(notes.match(/<w:footnoteRef\/>/g)).toHaveLength(3);
    expect(notes).toContain('<w:pStyle w:val="FootnoteText"/>');
    expect(notes).toContain("Jahresbericht");
    // Der Link in der Fußnote braucht seine Beziehung, sonst kann Word die Datei nicht öffnen
    expect(await part(bytes, "word/_rels/footnotes.xml.rels")).toContain("https://example.com/quelle");
    expect((await part(bytes, "word/styles.xml"))!).toContain('w:styleId="FootnoteText"');
  });

  it("kommen nach Speichern und Öffnen unverändert zurück, auch beim zweiten Mal", async () => {
    const once = await importDocx(await buildDocx(DOC, DEFAULT_PAGE_SETUP));
    expect(once.warnings).toEqual([]);
    expect(bare(notesOf(once.content))).toEqual(bare(notesOf(DOC)));
    expect(once.styles.footnote).toEqual(DEFAULT_STYLES.footnote);
    const twice = await importDocx(await buildDocx(once.content, once.page, { styles: once.styles }));
    expect(twice.content).toEqual(once.content);
    expect(twice.styles).toEqual(once.styles);
  });

  it("aus Word kommen ohne eigene Formatierung am Text an", async () => {
    const opened = await importDocx(await fromWord());
    expect(opened.warnings).toEqual([]);
    expect(bare(notesOf(opened.content))).toEqual([{ type: "footnote", attrs: { fid: "fn-w1", n: 1, content: [{ type: "paragraph", content: [{ type: "text", text: " Quelle." }] }] } }]);
    expect(opened.styles.footnote).toMatchObject({ fontFamily: "Calibri", fontSize: 10, spaceAfter: 0, lineSpacing: 240 });
  });

  it("behalten eine eigene Vorlage „Fußnotentext“", async () => {
    const styles = { ...DEFAULT_STYLES, footnote: { ...DEFAULT_STYLES.footnote, fontFamily: "Arial", fontSize: 8, spaceAfter: 40 } };
    const back = await importDocx(await buildDocx(DOC, DEFAULT_PAGE_SETUP, { styles }));
    expect(back.styles.footnote).toEqual(styles.footnote);
  });

  const WITH_ENDS: JSONContent = {
    type: "doc",
    content: [
      p(t("Erstens"), note(1, p(t(" Unten auf der Seite."))), t(" und zweitens"), { type: "footnote", attrs: { fid: "fn-w2", n: 1, end: true, content: [p(t(" Ganz am Ende, mit "), t("Link", { type: "link", attrs: { href: "https://example.com/ende" } }))] } }),
    ],
  };

  it("schreibt Endnoten und bringt sie unverändert zurück", async () => {
    const bytes = await buildDocx(WITH_ENDS, DEFAULT_PAGE_SETUP);
    const notes = (await part(bytes, "word/endnotes.xml"))!;
    expect((await part(bytes, "word/document.xml"))!).toContain('<w:endnoteReference w:id="1"/>');
    expect(notes).toContain("Ganz am Ende");
    expect(notes.match(/<w:endnoteRef\/>/g)).toHaveLength(1);
    expect(await part(bytes, "word/_rels/endnotes.xml.rels")).toContain("https://example.com/ende");

    const once = await importDocx(bytes);
    expect(once.warnings).toEqual([]);
    expect(bare(notesOf(once.content))).toEqual(bare(notesOf(WITH_ENDS)));
    expect(once.styles.endnote).toEqual(DEFAULT_STYLES.endnote);
    expect(once.page.notes).toBeUndefined();
  });

  it("behalten eine eigene Zählweise", async () => {
    const notes = { foot: { format: "symbol" as const, start: 3, restartEachPage: true }, end: { format: "upperLetter" as const, start: 2, restartEachPage: false } };
    const bytes = await buildDocx(WITH_ENDS, { ...DEFAULT_PAGE_SETUP, notes });
    const document = (await part(bytes, "word/document.xml"))!;
    expect(document).toContain('<w:footnotePr><w:numFmt w:val="chicago"/><w:numStart w:val="3"/><w:numRestart w:val="eachPage"/></w:footnotePr><w:endnotePr><w:numFmt w:val="upperLetter"/>');
    // An der Stelle, an der Word sie erwartet: vor der Papiergröße
    expect(document.indexOf("<w:endnotePr>")).toBeLessThan(document.indexOf("<w:pgSz"));
    const back = await importDocx(bytes);
    expect(back.warnings).toEqual([]);
    expect(back.page.notes).toEqual(notes);
  });
});
