import { getSchema, type JSONContent } from "@tiptap/core";
import { TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { DocumentFormatError } from "../document/format";
import { DocImage } from "../editor/extensions/Images";
import { CHAR_MARKS } from "../editor/extensions/CharFormat";
import { DocLink } from "../editor/extensions/DocLink";
import { InlineImage } from "../editor/extensions/InlineImage";
import { PageBreak } from "../editor/extensions/PageBreak";
import { PageCount, PageNumber } from "../editor/extensions/PageFields";
import { ParagraphFormat } from "../editor/extensions/ParagraphFormat";
import { TabStops } from "../editor/extensions/TabStops";
import { Shapes } from "../editor/extensions/Shapes";
import { ParagraphMark } from "../editor/extensions/ParagraphMark";
import { DocTable, DocTableCell, DocTableRow } from "../editor/extensions/Tables";
import { TableOfContents, TocEntry, TocTitle, tocOptions } from "../editor/extensions/TableOfContents";
import { TextFormat } from "../editor/extensions/TextFormat";
import { zones, type HeaderFooter } from "../editor/headerFooter";
import { DEFAULT_PAGE_SETUP, type PageSetup } from "../editor/page";
import { DEFAULT_STYLES, type DocStyles } from "../editor/styles";
import { buildDocx } from "../export/docx";
import { CaptionNumber } from "../editor/extensions/Captions";
import { Bookmarks } from "../editor/extensions/Bookmarks";
import { importDocx } from "./docx";
import { Footnote } from "../editor/extensions/Footnote";

/** Das Schema des Editors (dieselben Erweiterungen wie in useDocumentEditor.ts): damit prüfen wir, dass der Import gültige Dokumente liefert */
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
  TabStops,
  Bookmarks,
  Shapes,
  PageBreak,
  TextAlign.configure({ types: ["paragraph", "heading", "image"], alignments: ["left", "center", "right", "justify"] }),
]);

function check(content: JSONContent) {
  schema.nodeFromJSON(content).check();
}

/** Ohne null, Standardwerte und leere Teile, damit "kein Attribut" und "Standardwert" gleich zählen */
function normalize(node: JSONContent): JSONContent {
  const out: JSONContent = { type: node.type };
  const attrs = Object.fromEntries(Object.entries(node.attrs ?? {}).filter(([k, v]) => v !== null && v !== undefined && !((k === "colspan" || k === "rowspan") && v === 1)));
  if (Object.keys(attrs).length) out.attrs = attrs;
  if (node.text !== undefined) out.text = node.text;
  if (node.marks?.length) out.marks = node.marks.map((m) => ({ type: m.type, ...(m.attrs && Object.keys(m.attrs).length ? { attrs: m.attrs } : {}) }));
  if (node.content?.length) out.content = node.content.map(normalize);
  return out;
}

// --- Eine .docx von Hand bauen, so wie Word sie anlegt --------------------------------------------

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

interface Parts {
  body: string;
  sectPr?: string;
  styles?: string;
  numbering?: string;
  theme?: string;
  rels?: string;
  extra?: Record<string, string | Uint8Array>;
}

async function makeDocx({ body, sectPr = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>', styles, numbering, theme, rels, extra }: Parts): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sectPr}</w:body></w:document>`);
  if (styles) zip.file("word/styles.xml", `<?xml version="1.0" encoding="UTF-8"?><w:styles ${NS}>${styles}</w:styles>`);
  if (numbering) zip.file("word/numbering.xml", `<?xml version="1.0" encoding="UTF-8"?><w:numbering ${NS}>${numbering}</w:numbering>`);
  if (theme) zip.file("word/theme/theme1.xml", `<?xml version="1.0"?><a:theme ${NS}><a:themeElements><a:fontScheme name="Office"><a:majorFont><a:latin typeface="${theme}"/></a:majorFont><a:minorFont><a:latin typeface="${theme}"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`);
  if (rels) zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`);
  for (const [path, data] of Object.entries(extra ?? {})) zip.file(path, data);
  return zip.generateAsync({ type: "uint8array" });
}

const para = (text: string, pPr = "", rPr = "") => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

/** Die Vorlagen eines in Word 2016 angelegten Dokuments (Calibri, Überschriften in Calibri Light) */
const WORD_STYLES = `
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"/><w:sz w:val="22"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Standard"/><w:next w:val="Standard"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="0"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:asciiTheme="majorHAnsi" w:hAnsiTheme="majorHAnsi"/><w:color w:val="2F5496" w:themeColor="accent1" w:themeShade="BF"/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="berschrift2"><w:name w:val="heading 2"/><w:basedOn w:val="Standard"/><w:pPr><w:spacing w:before="40" w:after="0"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="2F5496"/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titel"><w:name w:val="Title"/><w:basedOn w:val="Standard"/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="56"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TOCHeading"><w:name w:val="TOC Heading"/><w:basedOn w:val="berschrift1"/><w:pPr><w:outlineLvl w:val="9"/></w:pPr></w:style>
<w:style w:type="character" w:styleId="Fett"><w:name w:val="Strong"/><w:rPr><w:b/></w:rPr></w:style>
`;

describe("Word-Import: Ablauf eines Rundlaufs mit dem Export", () => {
  const page: PageSetup = { width: 16838, height: 11906, marginTop: 1080, marginRight: 1440, marginBottom: 1080, marginLeft: 1440 };
  const styles: DocStyles = {
    ...DEFAULT_STYLES,
    paragraph: { ...DEFAULT_STYLES.paragraph, fontFamily: "Arial", fontSize: 12, indentRight: 284, spaceBefore: 20, spaceAfter: 200, lineSpacing: 360 },
    h1: { ...DEFAULT_STYLES.h1, numbering: { format: "upperRoman" as const, text: "Teil %1", start: 2, follow: "space" as const }, fontFamily: "Times New Roman", fontSize: 20, bold: true, color: "C00000", indentLeft: 567, firstLine: -283, spaceBefore: 360, spaceAfter: 80, lineSpacing: 276 },
  };
  const logo = { type: "inlineImage", attrs: { src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", alt: "Logo", width: 120, height: 40 } };
  const headerFooter: HeaderFooter = {
    header: zones({ left: { type: "doc", content: [{ type: "paragraph", content: [logo, { type: "text", text: " Links " }, { type: "text", text: "firma.ch", marks: [{ type: "link", attrs: { href: "https://firma.ch" } }] }] }] }, right: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Kopf" }] }] } }),
    footer: zones({ center: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Seite " }, { type: "pageNumber" }, { type: "text", text: " von " }, { type: "pageCount" }] }] } }),
  };
  const t = (text: string, ...marks: { type: string; attrs?: Record<string, unknown> }[]): JSONContent => ({ type: "text", text, ...(marks.length ? { marks } : {}) });
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const content: JSONContent = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [t("Titel")] },
      {
        type: "tableOfContents",
        content: [
          { type: "tocTitle", content: [t("Inhaltsverzeichnis")] },
          { type: "tocEntry", attrs: { level: 1, page: null, index: 0 }, content: [t("Titel")] },
          { type: "tocEntry", attrs: { level: 2, page: null, index: 1 }, content: [t("Eigener Abstand")] },
          { type: "tocEntry", attrs: { level: 2, page: null, index: 2 }, content: [t("Unterpunkt")] },
          { type: "tocEntry", attrs: { level: 1, page: null, index: 3 }, content: [t("Nicht fett")] },
        ],
      },
      { type: "paragraph", content: [t("Normal, "), t("fett", { type: "bold" }), t(" "), t("kursiv", { type: "italic" }), t(" "), t("unterstrichen", { type: "underline" }), t(" und "), t("groß", { type: "textStyle", attrs: { fontFamily: "Courier New", fontSize: 18 } }), t(" "), t("blau", { type: "textStyle", attrs: { color: "0070C0" } })] },
      {
        type: "paragraph",
        content: [
          t("weg", { type: "strike" }),
          t(" m"),
          t("2", { type: "superscript" }),
          t(" H"),
          t("2", { type: "subscript" }),
          t(" "),
          t("gelb", { type: "highlight", attrs: { color: "FFFF00" } }),
          t(" "),
          t("eigen", { type: "highlight", attrs: { color: "ABCDEF" } }),
          t(" "),
          t("zur ", { type: "link", attrs: { href: "https://example.org/x?a=1&b=2" } }),
          t("Seite", { type: "bold" }, { type: "link", attrs: { href: "https://example.org/x?a=1&b=2" } }),
          t(" "),
          t("Mail", { type: "link", attrs: { href: "mailto:a@b.ch" } }),
        ],
      },
      { type: "paragraph", attrs: { textAlign: "center" }, content: [t("Zentriert"), { type: "hardBreak" }, t("zweite Zeile")] },
      { type: "paragraph", attrs: { textAlign: "justify" }, content: [t("Blocksatz")] },
      { type: "paragraph", attrs: { spaceBefore: 480, spaceAfter: 0, lineSpacing: 240, indentLeft: 567, indentRight: 0, firstLine: -283 }, content: [t("Eigene Werte")] },
      { type: "heading", attrs: { level: 2, spaceBefore: 600, firstLine: 357 }, content: [t("Eigener Abstand")] },
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", attrs: { spaceAfter: 160 }, content: [t("mit Abstand")] }] },
          { type: "listItem", content: [{ type: "paragraph", attrs: { spaceAfter: 160 }, content: [t("auch")] }] },
        ],
      },
      { type: "heading", attrs: { level: 2 }, content: [t("Unterpunkt")] },
      { type: "heading", attrs: { level: 1 }, content: [t("Nicht fett", { type: "textStyle", attrs: { boldOff: true, color: "auto" } })] },
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [t("Eins")] }, { type: "orderedList", attrs: { start: 3 }, content: [{ type: "listItem", content: [{ type: "paragraph", content: [t("drei")] }] }, { type: "listItem", content: [{ type: "paragraph", content: [t("vier")] }] }] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [t("Zwei")] }] },
        ],
      },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableCell", attrs: { colspan: 2, rowspan: 1, colwidth: [100, 200], background: "FFF2CC" }, content: [{ type: "paragraph", content: [t("Kopf")] }] },
              { type: "tableCell", attrs: { colspan: 1, rowspan: 2, colwidth: [150], background: "0E2841" }, content: [{ type: "paragraph", content: [t("hoch")] }] },
            ],
          },
          {
            type: "tableRow",
            content: [
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [100] }, content: [{ type: "paragraph", content: [t("a")] }] },
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [200] }, content: [{ type: "paragraph", attrs: { spaceAfter: 120, lineSpacing: 276 }, content: [t("b")] }] },
            ],
          },
        ],
      },
      { type: "paragraph" },
      { type: "image", attrs: { src: png, alt: "Punkt", width: 120, height: 60, naturalWidth: 1, naturalHeight: 1, textAlign: "right" } },
      { type: "paragraph", content: [t("Ende")] },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [200], borderless: true }, content: [{ type: "image", attrs: { src: png, alt: "Links", width: 120, height: 60, naturalWidth: 1, naturalHeight: 1 } }] },
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [200], borderless: true }, content: [{ type: "paragraph", content: [t("daneben")] }] },
            ],
          },
        ],
      },
      { type: "paragraph", content: [t("Nach den Bildern")] },
      {
        type: "table",
        attrs: { cellMargins: { top: 57, bottom: 113, left: 227, right: 0 } },
        content: [
          {
            type: "tableRow",
            attrs: { rowHeight: 60 },
            content: [
              // Dicke farbige Linie oben, gemeinsame Kante gestrichelt, rechts daneben gar kein Rahmen
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [200], borders: { top: { style: "single", size: 24, color: "C00000" }, right: { style: "dashed", size: 8, color: "0070C0" }, bottom: { style: "double", size: 6, color: "000000" } } }, content: [{ type: "paragraph", content: [t("links")] }] },
              { type: "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: [200], valign: "center", borders: { top: "none", right: "none", bottom: { style: "dotted", size: 4, color: "000000" }, left: { style: "dashed", size: 8, color: "0070C0" } } }, content: [{ type: "paragraph", content: [t("rechts")] }] },
            ],
          },
        ],
      },
      { type: "image", attrs: { src: png, alt: "Ausschnitt", width: 90, height: 60, naturalWidth: 1, naturalHeight: 1, crop: { l: 0.25, t: 0.1, r: 0, b: 0.125 } } },
      { type: "paragraph", attrs: { shapes: [
        { kind: "rect", x: 0, y: -94.47, width: 69.6, height: 1142.4, fill: "000000", stroke: null, strokeWidth: 1, behind: true },
        { kind: "rect", x: 100, y: 10, width: 200, height: 2, fill: "C00000", stroke: null, strokeWidth: 1, behind: false },
        { kind: "star5", x: 40, y: 20, width: 90, height: 80, fill: "FFC000", stroke: "0070C0", strokeWidth: 4, behind: false },
        { kind: "wedgeRectCallout", x: 200, y: 20, width: 144, height: 96, fill: null, stroke: "000000", strokeWidth: 2, behind: false },
        { kind: "lineArrow", x: 100, y: 130, width: 120, height: 60, fill: null, stroke: "156082", strokeWidth: 2, behind: false, flipV: true },
        { kind: "lineDouble", x: 100, y: 200, width: 120, height: 0, fill: null, stroke: "156082", strokeWidth: 2, behind: false },
      ] }, content: [t("Mit Balken")] },
    ],
  };

  it("liefert aus dem Export dasselbe Dokument zurück", async () => {
    const bytes = await buildDocx(content, page, { styles, headerFooter, title: "Test" });
    const back = await importDocx(bytes);
    check(back.content);

    const want = normalize(content);
    const got = normalize(back.content);
    // Das Bild: Größe aus dem Export, Pixelgröße aus den Bilddaten
    expect(got.content).toHaveLength(want.content!.length);
    for (let i = 0; i < want.content!.length; i++) {
      if (want.content![i].type === "image") continue;
      expect(got.content![i], `Block ${i} (${want.content![i].type})`).toEqual(want.content![i]);
    }
    const image = back.content.content!.find((n) => n.type === "image")!;
    expect(image.attrs).toMatchObject({ alt: "Punkt", width: 120, height: 60, naturalWidth: 1, naturalHeight: 1, textAlign: "right" });
    expect(String(image.attrs!.src)).toMatch(/^data:image\/png;base64,/);
  });

  it("liefert Seite, Kopf- und Fußzeile und Formatvorlagen zurück", async () => {
    const back = await importDocx(await buildDocx(content, page, { styles, headerFooter }));
    expect(back.page).toEqual(page);
    for (const part of ["header", "footer"] as const)
      for (const zone of ["left", "center", "right"] as const) {
        const want = headerFooter[part]![zone];
        expect(back.headerFooter[part]![zone] ? normalize(back.headerFooter[part]![zone]!) : null).toEqual(want ? normalize(want) : null);
      }
    expect(back.styles).toEqual(styles);
    // Der Export nutzt nichts, was dem Editor fehlt; also gibt es nichts zu melden
    expect(back.warnings).toEqual([]);
  });

  it("liefert „Erste Seite anders“ mit leerer und mit eigener erster Seite zurück", async () => {
    const empty = { ...headerFooter, first: { header: null, footer: null } };
    const back = await importDocx(await buildDocx(content, page, { styles, headerFooter: empty }));
    expect(back.headerFooter.first).toEqual({ header: null, footer: null });
    expect(back.headerFooter.header).not.toBeNull();

    const own = { header: null, footer: null, first: { header: headerFooter.header, footer: null } };
    const again = await importDocx(await buildDocx(content, page, { headerFooter: own }));
    expect(again.headerFooter.header).toBeNull();
    expect(normalize(again.headerFooter.first!.header!.left!)).toEqual(normalize(headerFooter.header!.left!));
    expect(again.warnings).toEqual([]);
  });

  it("liest die Standardvorlagen, wenn sie nicht geändert sind", async () => {
    const back = await importDocx(await buildDocx({ type: "doc", content: [{ type: "paragraph", content: [t("x")] }] }, page));
    expect(back.styles).toEqual(DEFAULT_STYLES);
    expect(back.headerFooter).toEqual({ header: null, footer: null });
  });
});

describe("Word-Import: Dateien, wie Word sie schreibt", () => {
  it("meldet Felder und Spaltensatz, weil sie beim Speichern verloren gingen", async () => {
    const fld = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
    const bytes = await makeDocx({
      body:
        `<w:p>${fld("begin")}<w:r><w:instrText> DATE </w:instrText></w:r>${fld("separate")}<w:r><w:t>27.12.2026</w:t></w:r>${fld("end")}</w:p>` +
        `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/><w:cols w:num="2"/></w:sectPr>`,
    });
    const r = await importDocx(bytes);
    expect(r.content.content![0].content).toEqual([{ type: "text", text: "27.12.2026" }]);
    expect(r.warnings.join("\n")).toMatch(/Spaltensatz[\s\S]*Felder|Felder[\s\S]*Spaltensatz/);
  });

  it("liest Überschriften aus Vorlagen mit Gliederungsebene und Schrift aus dem Design", async () => {
    const bytes = await makeDocx({
      theme: "Calibri",
      styles: WORD_STYLES,
      body: para("Kapitel", '<w:pStyle w:val="berschrift1"/>') + para("Abschnitt", '<w:pStyle w:val="berschrift2"/>') + para("Text"),
    });
    const r = await importDocx(bytes);
    check(r.content);
    expect(r.content.content!.map((n) => [n.type, n.attrs?.level])).toEqual([
      ["heading", 1],
      ["heading", 2],
      ["paragraph", undefined],
    ]);
    // Die Vorlagen des Dokuments sind die des Editors geworden
    expect(r.styles.paragraph).toEqual(DEFAULT_STYLES.paragraph);
    expect(r.styles.h1).toMatchObject({ fontFamily: "Calibri", fontSize: 16, bold: false, color: "2F5496", spaceBefore: 240, spaceAfter: 0, lineSpacing: 259 });
    expect(r.styles.h2).toMatchObject({ fontSize: 13, bold: true });
    // Die Vorlage gibt es schon, also braucht der Text keine eigenen Auszeichnungen
    expect(r.content.content![1].content).toEqual([{ type: "text", text: "Abschnitt" }]);
    expect(r.warnings).toEqual([]);
  });

  it("speichert am Text nur den Unterschied zur Vorlage", async () => {
    const bytes = await makeDocx({
      theme: "Calibri",
      styles: WORD_STYLES,
      body:
        `<w:p><w:r><w:t xml:space="preserve">Normal </w:t></w:r>` +
        `<w:r><w:rPr><w:b/><w:i/><w:u w:val="single"/></w:rPr><w:t>alles</w:t></w:r>` +
        `<w:r><w:rPr><w:rStyle w:val="Fett"/></w:rPr><w:t> stark</w:t></w:r>` +
        `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="28"/></w:rPr><w:t> Arial 14</w:t></w:r></w:p>` +
        // In der fetten Überschrift 2 fett abschalten
        `<w:p><w:pPr><w:pStyle w:val="berschrift2"/></w:pPr><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t>nicht fett</w:t></w:r></w:p>`,
    });
    const r = await importDocx(bytes);
    check(r.content);
    expect(normalize(r.content.content![0]).content).toEqual([
      { type: "text", text: "Normal " },
      { type: "text", text: "alles", marks: [{ type: "bold" }, { type: "italic" }, { type: "underline" }] },
      { type: "text", text: " stark", marks: [{ type: "bold" }] },
      { type: "text", text: " Arial 14", marks: [{ type: "textStyle", attrs: { fontFamily: "Arial", fontSize: 14 } }] },
    ]);
    expect(normalize(r.content.content![1])).toEqual({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "nicht fett", marks: [{ type: "textStyle", attrs: { boldOff: true } }] }] });
  });

  it("nimmt die Ausrichtung aus der Vorlage und vom Absatz", async () => {
    const r = await importDocx(await makeDocx({ styles: WORD_STYLES, body: para("Mitte", '<w:pStyle w:val="Titel"/>') + para("Rechts", '<w:jc w:val="right"/>') + para("Block", '<w:jc w:val="both"/>') }));
    expect(r.content.content!.map((n) => n.attrs?.textAlign)).toEqual(["center", "right", "justify"]);
    // Der Titel hat Arial 28 pt in der Vorlage: der Editor kennt die Vorlage "Titel" und nimmt sie samt ihrer Schrift, am Text steht nichts
    expect(r.content.content![0].attrs?.paraStyle).toBe("title");
    expect(normalize(r.content.content![0]).content![0].marks).toBeUndefined();
    expect(r.styles.title).toMatchObject({ fontFamily: "Arial", fontSize: 28 });
  });

  it("ersetzt unbekannte Schriften und sagt es", async () => {
    const r = await importDocx(await makeDocx({ styles: WORD_STYLES.replace('w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"', 'w:ascii="Aptos" w:hAnsi="Aptos"'), body: para("x") }));
    expect(r.styles.paragraph.fontFamily).toBe("Calibri");
    expect(r.warnings.join("\n")).toContain("Aptos → Calibri");
  });

  it("baut aus Nummerierungen verschachtelte Aufzählungen und Nummerierungen", async () => {
    const numbering =
      `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>` +
      `<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum>` +
      `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`;
    const li = (text: string, numId: number, ilvl: number) => para(text, `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>`);
    const r = await importDocx(
      await makeDocx({
        numbering,
        body: li("a", 1, 0) + li("b", 1, 1) + li("c", 1, 1) + li("d", 1, 0) + para("Zwischentext") + li("eins", 2, 0) + li("zwei", 2, 0) + para("Pause") + li("drei", 2, 0),
      }),
    );
    check(r.content);
    const n = r.content.content!.map(normalize);
    expect(n[0]).toEqual({
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "a" }] },
            { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "b" }] }] }, { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "c" }] }] }] },
          ],
        },
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "d" }] }] },
      ],
    });
    expect(n[1].type).toBe("paragraph");
    expect(n[2].type).toBe("orderedList");
    expect(n[2].attrs).toBeUndefined();
    // Nach der Pause zählt Word weiter: 3.
    expect(n[4]).toMatchObject({ type: "orderedList", attrs: { start: 3 } });
  });

  it("liest Tabellen mit verbundenen Zellen, Füllfarbe und Spaltenbreiten", async () => {
    const tc = (text: string, props = "") => `<w:tc><w:tcPr>${props}</w:tcPr>${para(text)}</w:tc>`;
    const table =
      `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="1500"/><w:gridCol w:w="3000"/><w:gridCol w:w="1500"/></w:tblGrid>` +
      `<w:tr>${tc("breit", '<w:gridSpan w:val="2"/><w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/>')}${tc("oben", '<w:vMerge w:val="restart"/>')}</w:tr>` +
      `<w:tr>${tc("a")}${tc("b")}${tc("", "<w:vMerge/>")}</w:tr></w:tbl>`;
    const r = await importDocx(await makeDocx({ body: table + para("danach") }));
    check(r.content);
    const t = normalize(r.content.content![0]);
    expect(t.content![0].content![0]).toMatchObject({ attrs: { colspan: 2, colwidth: [100, 200], background: "FFF2CC" } });
    expect(t.content![0].content![1]).toMatchObject({ attrs: { rowspan: 2, colwidth: [100] } });
    // Die fortgesetzte Zelle gibt es im Editor nicht
    expect(t.content![1].content).toHaveLength(2);
  });

  it("macht Seitenzahlfelder in Kopf- und Fußzeile zu Feldern", async () => {
    const hdr = (inner: string) => `<?xml version="1.0"?><w:hdr ${NS}>${inner}</w:hdr>`;
    const bytes = await makeDocx({
      body: para("Text"),
      sectPr: '<w:sectPr><w:headerReference w:type="default" r:id="rId8"/><w:footerReference w:type="default" r:id="rId9"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>',
      rels:
        '<Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
        '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
      extra: {
        "word/header1.xml": hdr(para("Firma", '<w:jc w:val="right"/>')),
        "word/footer1.xml": hdr(
          `<w:p><w:r><w:t xml:space="preserve">Seite </w:t></w:r>` +
            `<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>` +
            `<w:r><w:t xml:space="preserve"> von </w:t></w:r>` +
            `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>7</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`,
        ),
      },
    });
    const r = await importDocx(bytes);
    // Ohne Tabulator entscheidet die Ausrichtung des Absatzes über den Platzhalter
    expect(r.headerFooter.header!.left).toBeNull();
    expect(normalize(r.headerFooter.header!.right!)).toEqual({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Firma" }] }] });
    expect(normalize(r.headerFooter.footer!.left!).content![0].content).toEqual([{ type: "text", text: "Seite " }, { type: "pageNumber" }, { type: "text", text: " von " }, { type: "pageCount" }]);
  });

  it("übernimmt Tabstopps aus Absatz und Vorlage, mit Art und Füllzeichen; \"clear\" löscht einen", async () => {
    const tab = "<w:r><w:tab/></w:r>";
    const run = (t: string) => `<w:r><w:t>${t}</w:t></w:r>`;
    const bytes = await makeDocx({
      styles:
        WORD_STYLES +
        '<w:style w:type="paragraph" w:styleId="Brief"><w:name w:val="Brief"/><w:basedOn w:val="Standard"/><w:pPr><w:tabs><w:tab w:val="left" w:pos="1418"/><w:tab w:val="right" w:leader="dot" w:pos="8504"/></w:tabs></w:pPr></w:style>',
      body:
        // Eigene Stopps
        `<w:p><w:pPr><w:tabs><w:tab w:val="center" w:pos="2835"/><w:tab w:val="decimal" w:leader="underscore" w:pos="5670"/><w:tab w:val="end" w:leader="middleDot" w:pos="9000"/></w:tabs></w:pPr>${run("A")}${tab}${run("B")}${tab}${run("C")}</w:p>` +
        // Aus der Vorlage; ein eigener Eintrag löscht den ersten und setzt einen anderen
        `<w:p><w:pPr><w:pStyle w:val="Brief"/></w:pPr>${run("Vorlage")}${tab}${run("x")}</w:p>` +
        `<w:p><w:pPr><w:pStyle w:val="Brief"/><w:tabs><w:tab w:val="clear" w:pos="1418"/><w:tab w:val="left" w:pos="3000"/></w:tabs></w:pPr>${run("Geändert")}</w:p>` +
        // Ohne Stopps bleibt das Attribut weg; ein Strich-Tabstopp zeichnet der Editor nicht
        para("Ohne") +
        `<w:p><w:pPr><w:tabs><w:tab w:val="bar" w:pos="2000"/></w:tabs></w:pPr>${run("Strich")}</w:p>`,
    });
    const r = await importDocx(bytes);
    check(r.content);
    const [a, b, c, d, e] = r.content.content!;
    expect(a.attrs?.tabStops).toEqual([
      { pos: 2835, type: "center", leader: "none" },
      { pos: 5670, type: "decimal", leader: "underscore" },
      { pos: 9000, type: "right", leader: "dot" },
    ]);
    expect(a.content![0].text).toBe("A\tB\tC");
    expect(b.attrs?.tabStops).toEqual([
      { pos: 1418, type: "left", leader: "none" },
      { pos: 8504, type: "right", leader: "dot" },
    ]);
    expect(c.attrs?.tabStops).toEqual([
      { pos: 3000, type: "left", leader: "none" },
      { pos: 8504, type: "right", leader: "dot" },
    ]);
    expect(d.attrs?.tabStops ?? null).toBeNull();
    expect(e.attrs?.tabStops ?? null).toBeNull();
    // Tabulatoren gehen nicht mehr verloren: keine Warnung mehr dafür, nur für den Strich
    expect(r.warnings.join(" ")).not.toContain("Tabulatoren");
    expect(r.warnings.join(" ")).toContain("Senkrechte Striche");
  });

  it("Tabstopps und Tabulatoren überstehen Export und Import unverändert", async () => {
    const stops = [
      { pos: 1701, type: "left", leader: "none" },
      { pos: 4536, type: "center", leader: "hyphen" },
      { pos: 7000, type: "decimal", leader: "underscore" },
      { pos: 9026, type: "right", leader: "dot" },
    ];
    const content: JSONContent = { type: "doc", content: [{ type: "paragraph", attrs: { tabStops: stops }, content: [{ type: "text", text: "A\tB\t\tC" }] }, { type: "paragraph", content: [{ type: "text", text: "x\ty" }] }] };
    const bytes = await buildDocx(content, { ...DEFAULT_PAGE_SETUP, defaultTab: 708 }, { title: "Tabs" });
    const r = await importDocx(bytes);
    check(r.content);
    expect(r.content.content![0].attrs?.tabStops).toEqual(stops);
    expect(r.content.content![0].content![0].text).toBe("A\tB\t\tC");
    expect(r.content.content![1].attrs?.tabStops ?? null).toBeNull();
    expect(r.page.defaultTab).toBe(708);
    expect(r.warnings).toEqual([]);
  });

  it("liest den Abstand der Standardtabstopps aus den Einstellungen", async () => {
    const settings = `<?xml version="1.0"?><w:settings ${NS}><w:defaultTabStop w:val="708"/></w:settings>`;
    const r = await importDocx(await makeDocx({ body: para("x"), extra: { "word/settings.xml": settings } }));
    expect(r.page.defaultTab).toBe(708);
    const same = await importDocx(await makeDocx({ body: para("x"), extra: { "word/settings.xml": settings.replace("708", "720") } }));
    expect(same.page.defaultTab).toBeUndefined();
  });

  it("verteilt Kopfzeilen mit Tabulatoren auf links, Mitte und rechts", async () => {
    const hdr = (inner: string) => `<?xml version="1.0"?><w:hdr ${NS}>${inner}</w:hdr>`;
    const tab = '<w:r><w:tab/></w:r>';
    const run = (t: string) => `<w:r><w:t>${t}</w:t></w:r>`;
    const bytes = await makeDocx({
      body: para("Text"),
      sectPr: '<w:sectPr><w:headerReference w:type="default" r:id="rId8"/><w:footerReference w:type="default" r:id="rId9"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr>',
      rels:
        '<Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
        '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
      extra: {
        // Mit eigenen Tabulatoren (Mitte, rechter Rand): links | Mitte | rechts
        "word/header1.xml": hdr(`<w:p><w:pPr><w:tabs><w:tab w:val="center" w:pos="4513"/><w:tab w:val="right" w:pos="9026"/></w:tabs></w:pPr>${run("Links")}${tab}${run("Mitte")}${tab}${run("Rechts")}</w:p>`),
        // Nur rechts: zwei Tabulatoren ohne Text davor
        "word/footer1.xml": hdr(`<w:p><w:pPr><w:tabs><w:tab w:val="center" w:pos="4513"/><w:tab w:val="right" w:pos="9026"/></w:tabs></w:pPr>${tab}${tab}${run("Nur rechts")}</w:p>`),
      },
    });
    const r = await importDocx(bytes);
    const text = (z: JSONContent | null | undefined) => z?.content?.map((p) => p.content?.map((n) => n.text).join("")).join("\n");
    expect([text(r.headerFooter.header!.left), text(r.headerFooter.header!.center), text(r.headerFooter.header!.right)]).toEqual(["Links", "Mitte", "Rechts"]);
    expect(r.headerFooter.footer!.left).toBeNull();
    expect(r.headerFooter.footer!.center).toBeNull();
    expect(text(r.headerFooter.footer!.right)).toBe("Nur rechts");
  });

  it("ersetzt ein Inhaltsverzeichnis von Word durch das des Editors", async () => {
    const instr = (text: string) => `<w:r><w:instrText xml:space="preserve"> ${text} </w:instrText></w:r>`;
    const fld = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
    const toc =
      `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/></w:docPartObj></w:sdtPr><w:sdtContent>` +
      para("Inhalt", '<w:pStyle w:val="TOCHeading"/>') +
      `<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>${fld("begin")}${instr('TOC \\o "1-3" \\h \\z \\u')}${fld("separate")}<w:hyperlink w:anchor="_Toc1"><w:r><w:t>Kapitel</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>2</w:t></w:r></w:hyperlink></w:p>` +
      `<w:p><w:pPr><w:pStyle w:val="TOC2"/></w:pPr><w:hyperlink w:anchor="_Toc2"><w:r><w:t>Abschnitt</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>3</w:t></w:r></w:hyperlink></w:p>` +
      `<w:p>${fld("end")}</w:p></w:sdtContent></w:sdt>`;
    const r = await importDocx(await makeDocx({ theme: "Calibri", styles: WORD_STYLES, body: toc + para("Kapitel", '<w:pStyle w:val="berschrift1"/>') + para("Abschnitt", '<w:pStyle w:val="berschrift2"/>') + para("Text") }));
    check(r.content);
    const types = r.content.content!.map((n) => n.type);
    expect(types).toEqual(["tableOfContents", "heading", "heading", "paragraph"]);
    const t = normalize(r.content.content![0]);
    expect(t.content).toEqual([
      { type: "tocTitle", content: [{ type: "text", text: "Inhalt" }] },
      { type: "tocEntry", attrs: { level: 1, index: 0 }, content: [{ type: "text", text: "Kapitel" }] },
      { type: "tocEntry", attrs: { level: 2, index: 1 }, content: [{ type: "text", text: "Abschnitt" }] },
    ]);
  });

  it.each([
    { levels: 2, numbers: true, leader: "line" },
    { levels: 1, numbers: false, leader: "dot" },
    { levels: 3, numbers: true, leader: "none" },
  ])("behält die Einstellungen des Inhaltsverzeichnisses ($levels, $numbers, $leader) nach Export und Öffnen", async (options) => {
    const t = (text: string) => ({ type: "text", text });
    const heading = (level: number, text: string) => ({ type: "heading", attrs: { level }, content: [t(text)] });
    const entry = (level: number, index: number, text: string) => ({ type: "tocEntry", attrs: { level, index, page: options.numbers ? 1 : null }, content: [t(text)] });
    const entries = [entry(1, 0, "Eins"), entry(2, 1, "Zwei"), entry(3, 2, "Drei"), entry(1, 3, "Vier")].filter((e) => e.attrs.level <= options.levels);
    const doc = {
      type: "doc",
      content: [
        { type: "tableOfContents", attrs: options, content: [{ type: "tocTitle", content: [t("Inhaltsverzeichnis")] }, ...entries] },
        heading(1, "Eins"),
        heading(2, "Zwei"),
        heading(3, "Drei"),
        heading(1, "Vier"),
      ],
    };
    const bytes = await buildDocx(doc, DEFAULT_PAGE_SETUP);
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    expect(xml).toContain(`\\o &quot;1-${options.levels}&quot;`);
    expect(xml.includes("\\n")).toBe(!options.numbers);
    const toc = (await importDocx(bytes)).content.content![0];
    expect(tocOptions(toc.attrs)).toEqual(options);
    expect(toc.content!.slice(1).map((e) => [e.attrs!.index, e.content![0].text])).toEqual(entries.map((e) => [e.attrs.index, e.content[0].text]));
  });

  it("übernimmt Einfügungen der Änderungsverfolgung, lässt Löschungen weg und meldet es", async () => {
    const r = await importDocx(
      await makeDocx({ body: `<w:p><w:r><w:t xml:space="preserve">Alt </w:t></w:r><w:del><w:r><w:delText>weg </w:delText></w:r></w:del><w:ins><w:r><w:t>neu</w:t></w:r></w:ins></w:p>` }),
    );
    expect(r.content.content![0].content).toEqual([{ type: "text", text: "Alt neu" }]);
    expect(r.warnings.join("\n")).toContain("Änderungsverfolgung");
  });

  it("meldet, was der Editor nicht kennt, und behält den Text", async () => {
    const r = await importDocx(
      await makeDocx({
        body:
          `<w:p><w:r><w:rPr><w:color w:val="FF0000"/><w:highlight w:val="yellow"/></w:rPr><w:t>rot</w:t></w:r><w:r><w:rPr><w:strike/></w:rPr><w:t> gestrichen</w:t></w:r>` +
          `<w:hyperlink w:anchor="Stelle"><w:r><w:t> Verweis</w:t></w:r></w:hyperlink><w:r><w:footnoteReference w:id="2"/></w:r></w:p>`,
      }),
    );
    expect(r.content.content![0].content).toEqual([
      { type: "text", text: "rot", marks: [{ type: "textStyle", attrs: { color: "FF0000" } }, { type: "highlight", attrs: { color: "FFFF00" } }] },
      { type: "text", text: " gestrichen", marks: [{ type: "strike" }] },
      { type: "text", text: " Verweis" },
    ]);
    const w = r.warnings.join("\n");
    expect(w).not.toContain("Textfarben");
    for (const part of ["Verweise auf Stellen", "Fußnoten"]) expect(w).toContain(part);
  });

  it("liest Hoch- und Tiefstellung, Schattierung als Textmarker und Links aus Feldern und Beziehungen", async () => {
    const run = (text: string, rPr = "") => `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
    const fld = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
    const r = await importDocx(
      await makeDocx({
        styles: '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>',
        body:
          `<w:p>${run("H")}${run("2", '<w:vertAlign w:val="subscript"/>')}${run("O", '<w:shd w:val="clear" w:fill="ABCDEF"/>')}` +
          `<w:hyperlink r:id="rId9">${run("Seite", '<w:rStyle w:val="Hyperlink"/>')}</w:hyperlink>` +
          fld("begin") + '<w:r><w:instrText> HYPERLINK "mailto:a@b.ch" </w:instrText></w:r>' + fld("separate") + run("Mail", '<w:rStyle w:val="Hyperlink"/>') + fld("end") +
          `<w:hyperlink r:id="rId8">${run("Datei")}</w:hyperlink></w:p>`,
        rels:
          '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.org/a" TargetMode="External"/>' +
          '<Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="file:///etc/passwd" TargetMode="External"/>',
      }),
    );
    check(r.content);
    const link = (href: string) => [{ type: "link", attrs: { href } }];
    expect(r.content.content![0].content).toEqual([
      { type: "text", text: "H" },
      { type: "text", text: "2", marks: [{ type: "subscript" }] },
      { type: "text", text: "O", marks: [{ type: "highlight", attrs: { color: "ABCDEF" } }] },
      { type: "text", text: "Seite", marks: link("https://example.org/a") },
      { type: "text", text: "Mail", marks: link("mailto:a@b.ch") },
      { type: "text", text: "Datei" },
    ]);
    expect(r.warnings.join("\n")).toContain("Links auf Dateien");
  });

  it("setzt ein Logo der Kopfzeile in seinen Platzhalter und lässt Hintergrundbilder weg", async () => {
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const anchor = (cy: number) =>
      `<w:r><w:drawing><wp:anchor behindDoc="0"><wp:positionH relativeFrom="margin"><wp:align>right</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="952500" cy="${cy}"/><wp:docPr id="1" name="Logo"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
    const r = await importDocx(
      await makeDocx({
        body: para("Text"),
        sectPr: '<w:sectPr><w:headerReference w:type="default" r:id="rId7"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>',
        rels: '<Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
        extra: {
          "word/header1.xml": `<?xml version="1.0" encoding="UTF-8"?><w:hdr ${NS}><w:p>${anchor(381000)}${anchor(9525000)}<w:r><w:t>Firma</w:t></w:r></w:p></w:hdr>`,
          "word/_rels/header1.xml.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/></Relationships>',
          "word/media/logo.png": png,
        },
      }),
    );
    const header = r.headerFooter.header!;
    expect(header.right!.content![0].content!.map((n) => [n.type, n.attrs?.width, n.attrs?.height])).toEqual([["inlineImage", 100, 40]]);
    expect(header.left!.content![0].content).toEqual([{ type: "text", text: "Firma" }]);
    schema.nodeFromJSON(header.right!).check();
    const w = r.warnings.join("\n");
    expect(w).toContain("Frei positionierte Bilder in Kopf");
    expect(w).toContain("Hintergrundbilder");
  });

  it("liest Bilder samt Größe, auch als frei positioniertes Bild", async () => {
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const drawing = (kind: "inline" | "anchor") =>
      `<w:p><w:r><w:drawing><wp:${kind}><wp:extent cx="1905000" cy="952500"/><wp:docPr id="1" name="Bild 1" descr="Ein Punkt"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId5"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:${kind}></w:drawing></w:r></w:p>`;
    const r = await importDocx(
      await makeDocx({
        body: drawing("inline") + drawing("anchor"),
        rels: '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>',
        extra: { "word/media/image1.png": png },
      }),
    );
    check(r.content);
    expect(r.content.content!.map((n) => n.type)).toEqual(["image", "image"]);
    expect(r.content.content![0].attrs).toMatchObject({ alt: "Ein Punkt", width: 200, height: 100, naturalWidth: 1, naturalHeight: 1 });
    expect(r.warnings.join("\n")).toContain("Frei positionierte Bilder");
  });

  it("ein sehr breites Bild wird auf die Textbreite verkleinert", async () => {
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const r = await importDocx(
      await makeDocx({
        body: `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="19050000" cy="9525000"/><wp:docPr id="1" name="x"/><a:blip r:embed="rId5"/></wp:inline></w:drawing></w:r></w:p>`,
        rels: '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>',
        extra: { "word/media/image1.png": png },
      }),
    );
    // A4 mit 2,54 cm Rändern: 9026 Twips = 601,73 px
    expect(r.content.content![0].attrs!.width).toBeCloseTo(601.73, 1);
    expect(r.content.content![0].attrs!.height).toBeCloseTo(300.87, 1);
  });

  it("liest die Seite aus dem letzten Abschnitt und meldet mehrere", async () => {
    const r = await importDocx(
      await makeDocx({
        body: `<w:p><w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:pPr><w:r><w:t>eins</w:t></w:r></w:p>` + para("zwei"),
        sectPr: '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="1134" w:bottom="720" w:left="1134" w:header="708" w:footer="708"/></w:sectPr>',
      }),
    );
    expect(r.page).toEqual({ width: 16838, height: 11906, marginTop: 720, marginRight: 1134, marginBottom: 720, marginLeft: 1134 });
    expect(r.warnings.join("\n")).toContain("Mehrere Abschnitte");
  });

  it("setzt Seitenumbrüche: im Lauf, vor dem Absatz und durch Abschnittswechsel", async () => {
    const r = await importDocx(
      await makeDocx({
        body:
          para("eins") +
          // Umbruch allein im Absatz: der Absatz bleibt leer auf der alten Seite, der nächste beginnt oben
          `<w:p><w:r><w:br w:type="page"/></w:r></w:p>` +
          para("zwei") +
          // Mitten im Absatz
          `<w:p><w:r><w:t>vor </w:t></w:r><w:r><w:br w:type="page"/></w:r><w:r><w:t>nach</w:t></w:r></w:p>` +
          para("drei", "<w:pageBreakBefore/>") +
          // Abschnittswechsel auf die nächste Seite, und einer ohne Seitenwechsel
          `<w:p><w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:pPr><w:r><w:t>ende</w:t></w:r></w:p>` +
          para("vier") +
          `<w:p><w:pPr><w:sectPr><w:type w:val="continuous"/></w:sectPr></w:pPr><w:r><w:t>fortlaufend</w:t></w:r></w:p>` +
          para("fünf"),
      }),
    );
    check(r.content);
    const rows = r.content.content!.map((n) => [n.content?.map((t) => t.text).join("") ?? "", n.attrs?.pageBreakBefore === true]);
    expect(rows).toEqual([
      ["eins", false],
      ["", false],
      ["zwei", true],
      ["vor ", false],
      ["nach", true],
      ["drei", true],
      ["ende", false],
      ["vier", true],
      ["fortlaufend", false],
      ["fünf", false],
    ]);
    expect(r.warnings.join("\n")).not.toContain("umbrüche");
  });

  it("schreibt Seitenumbrüche beim Export zurück", async () => {
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }, { type: "heading", attrs: { level: 1, pageBreakBefore: true }, content: [{ type: "text", text: "b" }] }] };
    const back = await importDocx(await buildDocx(content, { width: 11906, height: 16838, marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1440 }));
    expect(back.content.content![1].attrs).toMatchObject({ level: 1, pageBreakBefore: true });
    expect(back.content.content![0].attrs?.pageBreakBefore).toBeFalsy();
  });

  it("behält einen Seitenumbruch in einer Aufzählung, ohne leeren Absatz", async () => {
    const item = (text: string, pageBreakBefore?: boolean) => ({ type: "listItem", content: [{ type: "paragraph", ...(pageBreakBefore ? { attrs: { pageBreakBefore } } : {}), content: [{ type: "text", text }] }] });
    const content = { type: "doc", content: [{ type: "bulletList", content: [item("a"), item("b", true)] }] };
    const back = await importDocx(await buildDocx(content, { width: 11906, height: 16838, marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1440 }));
    expect(back.content.content!.map((n) => n.type)).toEqual(["bulletList"]);
    const items = back.content.content![0].content!.map((li) => li.content![0].attrs?.pageBreakBefore === true);
    expect(items).toEqual([false, true]);
  });

  it("macht aus der Nummerierung von Überschriften Text", async () => {
    const numbering =
      `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/></w:lvl>` +
      `<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`;
    const h = (text: string, style: string, lvl: number) => para(text, `<w:pStyle w:val="${style}"/><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="1"/></w:numPr>`);
    const r = await importDocx(
      await makeDocx({ theme: "Calibri", styles: WORD_STYLES, numbering, body: h("Einleitung", "berschrift1", 0) + h("Ziele", "berschrift2", 1) + h("Methoden", "berschrift2", 1) + h("Ergebnisse", "berschrift1", 0) + h("Zahlen", "berschrift2", 1) }),
    );
    expect(r.content.content!.map((n) => n.content![0].text)).toEqual(["1 Einleitung", "1.1 Ziele", "1.2 Methoden", "2 Ergebnisse", "2.1 Zahlen"]);
    expect(r.warnings.join("\n")).not.toContain("Nummerierung");
  });

  it("übernimmt die Nummerierung, die an den Überschrift-Vorlagen hängt, als Nummerierung der Formatvorlagen", async () => {
    const numbering =
      `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>` +
      `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pStyle w:val="berschrift1"/><w:lvlText w:val="%1"/><w:pPr><w:ind w:left="432" w:hanging="432"/></w:pPr></w:lvl>` +
      `<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:pStyle w:val="berschrift2"/><w:suff w:val="space"/><w:lvlText w:val="%1.%2"/><w:pPr><w:ind w:left="576" w:hanging="576"/></w:pPr></w:lvl></w:abstractNum>` +
      `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`;
    const styles = WORD_STYLES.replace('<w:keepNext/><w:spacing w:before="240"', '<w:keepNext/><w:numPr><w:numId w:val="1"/></w:numPr><w:spacing w:before="240"').replace(
      '<w:pPr><w:spacing w:before="40" w:after="0"/><w:outlineLvl w:val="1"/>',
      '<w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr><w:spacing w:before="40" w:after="0"/><w:outlineLvl w:val="1"/>',
    );
    const r = await importDocx(await makeDocx({ theme: "Calibri", styles, numbering, body: para("Einleitung", '<w:pStyle w:val="berschrift1"/>') + para("Ziele", '<w:pStyle w:val="berschrift2"/>') }));
    // Der Editor zählt selbst: die Nummer steht nicht im Text
    expect(r.content.content!.map((n) => n.content![0].text)).toEqual(["Einleitung", "Ziele"]);
    expect(r.styles.h1.numbering).toEqual({ format: "decimal", text: "%1", start: 1, follow: "tab" });
    expect(r.styles.h2.numbering).toEqual({ format: "upperRoman", text: "%1.%2", start: 1, follow: "space" });
    expect(r.styles.h3.numbering).toBeNull();
    // Der Einzug der Ebene gilt, wenn die Vorlage keinen eigenen hat
    expect(r.styles.h1).toMatchObject({ indentLeft: 432, firstLine: -432 });
    expect(r.warnings.join("\n")).not.toContain("Nummerierung");
    check(r.content);
  });

  it("übernimmt einen Absatz \"Inhaltsverzeichnis\" vor dem Verzeichnis als dessen Titel", async () => {
    const fld = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
    const body =
      para("Inhaltsverzeichnis", "<w:pageBreakBefore/>") +
      `<w:p>${fld("begin")}<w:r><w:instrText> TOC \\o "1-3" </w:instrText></w:r>${fld("separate")}<w:r><w:t>Kapitel 1</w:t></w:r>${fld("end")}</w:p>` +
      para("Kapitel", '<w:pStyle w:val="berschrift1"/>');
    const r = await importDocx(await makeDocx({ theme: "Calibri", styles: WORD_STYLES, body }));
    check(r.content);
    expect(r.content.content!.map((n) => n.type)).toEqual(["tableOfContents", "heading"]);
    expect(r.content.content![0].attrs).toEqual({ pageBreakBefore: true });
    expect(r.content.content![0].content![0].content![0].text).toBe("Inhaltsverzeichnis");
  });

  it("ein leeres Dokument hat einen Absatz", async () => {
    const r = await importDocx(await makeDocx({ body: "" }));
    expect(r.content.content).toEqual([{ type: "paragraph" }]);
    check(r.content);
  });

  it("übernimmt Abstände, Einzüge und Zeilenabstand der Standardvorlage in die Formatvorlage", async () => {
    const styles = WORD_STYLES.replace('w:after="160" w:line="259"', 'w:after="0" w:line="240"').replace(
      /(<w:style w:type="paragraph" w:default="1"[^>]*>[\s\S]*?<w:name w:val="[^"]*"\/>)/,
      '$1<w:pPr><w:spacing w:before="120" w:after="60" w:line="276" w:lineRule="auto"/><w:ind w:left="567" w:right="284" w:hanging="283"/></w:pPr>',
    );
    const r = await importDocx(await makeDocx({ styles, body: para("x") }));
    expect(r.styles.paragraph).toMatchObject({ spaceBefore: 120, spaceAfter: 60, lineSpacing: 276, indentLeft: 567, indentRight: 284, firstLine: -283 });
    // Der Absatz folgt seiner Vorlage: keine Meldung
    expect(r.warnings).toEqual([]);
  });

  it("übernimmt Abstände und Einzüge, die von der Formatvorlage abweichen", async () => {
    const r = await importDocx(await makeDocx({ styles: WORD_STYLES, body: para("x", '<w:spacing w:before="240" w:after="0"/><w:ind w:left="720" w:hanging="360"/>') }));
    check(r.content);
    expect(r.content.content![0].attrs).toMatchObject({ spaceBefore: 240, spaceAfter: 0, indentLeft: 720, firstLine: -360 });
    expect(r.content.content![0].attrs).not.toHaveProperty("lineSpacing");
    expect(r.warnings).toEqual([]);
  });

  it("meldet genaue Zeilenabstände, die der Editor nicht kennt", async () => {
    const r = await importDocx(await makeDocx({ styles: WORD_STYLES, body: para("x", '<w:spacing w:line="300" w:lineRule="exact"/>') }));
    expect(r.content.content![0].attrs ?? {}).not.toHaveProperty("lineSpacing");
    expect(r.warnings.join("\n")).toContain("Zeilenabstände");
  });
});

describe("Word-Import: Fehler", () => {
  it("lehnt Dateien ab, die kein ZIP sind", async () => {
    await expect(importDocx(new TextEncoder().encode("Hallo"))).rejects.toThrow(DocumentFormatError);
    await expect(importDocx(new TextEncoder().encode("Hallo"))).rejects.toThrow(/keine Word-Datei/);
  });

  it("erkennt das alte .doc und kennwortgeschützte Dateien", async () => {
    await expect(importDocx(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]))).rejects.toThrow(/\.doc|Kennwort/);
  });

  it("lehnt ein ZIP ohne Text des Dokuments ab", async () => {
    const zip = new JSZip();
    zip.file("irgendwas.txt", "x");
    await expect(importDocx(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow(/Text des Dokuments fehlt/);
  });

  it("meldet beschädigtes XML mit Dateinamen", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", "<w:document><w:body></w:document>");
    await expect(importDocx(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow(/word\/document\.xml/);
  });
});
