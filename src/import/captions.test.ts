import { getSchema, type JSONContent } from "@tiptap/core";
import { EditorState, NodeSelection, type Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { floatImage, inlineImage } from "../editor/extensions/Shapes";
import { cleanShapes, runsOf, type Shape } from "../editor/shapes";
import { TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { DocImage } from "../editor/extensions/Images";
import { CHAR_MARKS } from "../editor/extensions/CharFormat";
import { DocLink } from "../editor/extensions/DocLink";
import { InlineImage } from "../editor/extensions/InlineImage";
import { PageBreak } from "../editor/extensions/PageBreak";
import { PageCount, PageNumber } from "../editor/extensions/PageFields";
import { ParagraphFormat } from "../editor/extensions/ParagraphFormat";
import { Shapes } from "../editor/extensions/Shapes";
import { ParagraphMark } from "../editor/extensions/ParagraphMark";
import { DocTable, DocTableCell, DocTableRow } from "../editor/extensions/Tables";
import { TableOfContents, TocEntry, TocTitle, currentTocName, tocPlugin } from "../editor/extensions/TableOfContents";
import { CaptionNumber, captionNumbering, collectCaptions, insertCaptionAt, nextCaptionNumber, plainText } from "../editor/extensions/Captions";
import { Bookmarks, cleanBookmarks, findBookmark } from "../editor/extensions/Bookmarks";
import { TextFormat } from "../editor/extensions/TextFormat";
import { DEFAULT_PAGE_SETUP } from "../editor/page";
import { DEFAULT_STYLES, type DocStyles } from "../editor/styles";
import { buildDocx } from "../export/docx";
import { importDocx } from "./docx";

/** Das Schema des Editors (dieselben Erweiterungen wie in useDocumentEditor.ts) */
const extensions = [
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
];
const schema = getSchema(extensions);

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

async function makeDocx(body: string, styles = ""): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708"/></w:sectPr></w:body></w:document>`,
  );
  if (styles) zip.file("word/styles.xml", `<?xml version="1.0" encoding="UTF-8"?><w:styles ${NS}>${styles}</w:styles>`);
  zip.file("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>');
  zip.file("word/media/image1.png", PNG);
  return zip.generateAsync({ type: "uint8array" });
}

const STYLES = `
<w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Standard"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Beschriftung"><w:name w:val="caption"/><w:basedOn w:val="Standard"/><w:rPr><w:i/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="Tabellenraster"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single"/><w:left w:val="single"/><w:bottom w:val="single"/><w:right w:val="single"/><w:insideH w:val="single"/><w:insideV w:val="single"/></w:tblBorders></w:tblPr></w:style>
`;

const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const seqSimple = (label: string, n: number) => `<w:fldSimple w:instr=" SEQ ${label} \\* ARABIC "><w:r><w:rPr><w:noProof/></w:rPr><w:t>${n}</w:t></w:r></w:fldSimple>`;
const seqComplex = (label: string, n: number) =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> SEQ ${label} \\* ARABIC </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${n}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const caption = (label: string, n: number, text: string, simple = true) => `<w:p><w:pPr><w:pStyle w:val="Beschriftung"/></w:pPr>${run(`${label} `)}${simple ? seqSimple(label, n) : seqComplex(label, n)}${run(`: ${text}`)}</w:p>`;
const image = (inline = true, wrap = '<wp:wrapSquare wrapText="bothSides"/>') =>
  `<w:drawing><wp:${inline ? "inline" : "anchor"}><wp:extent cx="1905000" cy="1905000"/>${inline ? "" : `<wp:positionH relativeFrom="margin"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>${wrap}`}<wp:docPr id="1" name="Grafik 1"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rId1"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:${inline ? "inline" : "anchor"}></w:drawing>`;

/** Die Absätze als Text; ein Beschriftungsfeld als "#n" */
function lines(content: JSONContent): string[] {
  return (content.content ?? []).map((b) => (b.content ?? []).map((c) => (c.type === "captionNumber" ? `#${c.attrs?.n}` : (c.text ?? ""))).join(""));
}

describe("Beschriftungen aus Word", () => {
  it("macht SEQ-Felder zu Beschriftungsfeldern, die der Editor selbst zählt, ohne Hinweis", async () => {
    const r = await importDocx(await makeDocx(caption("Abbildung", 1, "Erste") + caption("Abbildung", 7, "Zweite", false) + caption("Tabelle", 3, "Eine Tabelle"), STYLES));
    expect(lines(r.content)).toEqual(["Abbildung #1: Erste", "Abbildung #2: Zweite", "Tabelle #1: Eine Tabelle"]);
    expect(r.warnings).toEqual([]);
    schema.nodeFromJSON(r.content).check();
    // Die Beschriftung trägt die Vorlage "Beschriftung" (kursiv, 9 pt); an Zahl und Text steht deshalb nichts
    const field = r.content.content![0].content!.find((c) => c.type === "captionNumber")!;
    expect(field.attrs).toEqual({ label: "Abbildung", n: 1 });
    expect(field.marks).toBeUndefined();
    expect(r.content.content![0].attrs?.paraStyle).toBe("caption");
    expect(r.styles.caption).toMatchObject({ italic: true, fontSize: 9 });
  });

  it("meldet SEQ-Felder, die der Editor nicht zählen kann (römische Zahlen, Zähler zurücksetzen)", async () => {
    const roman = `<w:p><w:r><w:t>Tafel </w:t></w:r><w:fldSimple w:instr=" SEQ Tafel \\* ROMAN "><w:r><w:t>I</w:t></w:r></w:fldSimple></w:p>`;
    const r = await importDocx(await makeDocx(roman, STYLES));
    expect(r.warnings.join()).toMatch(/Felder/);
    expect(lines(r.content)).toEqual(["Tafel I"]);
  });

  it("baut aus einem Abbildungsverzeichnis ein echtes Verzeichnis mit allen Beschriftungen, ohne Hinweis", async () => {
    const entry = (n: number, text: string, first: boolean, last: boolean) =>
      `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9016"/></w:tabs></w:pPr>${first ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\h \\z \\c "Abbildung" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ""}<w:hyperlink w:anchor="_Toc${n}">${run(`Abbildung ${n}: ${text}`)}<w:r><w:tab/></w:r><w:r><w:t>${n + 2}</w:t></w:r></w:hyperlink>${last ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ""}</w:p>`;
    const body =
      `<w:p><w:pPr><w:pStyle w:val="berschrift1"/></w:pPr>${run("Abbildungsverzeichnis")}</w:p>` +
      entry(1, "Erste", true, false) +
      entry(2, "Zweite", false, true) +
      `<w:p><w:pPr><w:pStyle w:val="berschrift1"/></w:pPr>${run("Kapitel")}</w:p>` +
      caption("Abbildung", 1, "Erste") +
      caption("Abbildung", 2, "Zweite");
    const r = await importDocx(await makeDocx(body, STYLES));
    const [heading, toc, chapter] = r.content.content!;
    // Die Überschrift davor bleibt (sie steht im Inhaltsverzeichnis); das Verzeichnis hat keinen eigenen Titel
    expect(heading.type).toBe("heading");
    expect(toc.type).toBe("tableOfContents");
    expect(toc.attrs).toMatchObject({ kind: "captions", label: "Abbildung" });
    expect(toc.content![0]).toEqual({ type: "tocTitle" });
    expect(toc.content!.slice(1).map((e) => e.content![0].text)).toEqual(["Abbildung 1: Erste", "Abbildung 2: Zweite"]);
    expect(chapter.type).toBe("heading");
    expect(r.warnings).toEqual([]);
    schema.nodeFromJSON(r.content).check();
  });

  it("liest Inhalts- und Abbildungsverzeichnis nebeneinander, jedes mit eigenem Füllzeichen", async () => {
    const field = (instr: string, text: string, leader: string) =>
      `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:leader="${leader}" w:pos="9016"/></w:tabs></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run(text)}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
    const body =
      field('TOC \\o "1-3" \\h \\z \\u', "Kapitel", "dot") + field('TOC \\h \\z \\c "Abbildung"', "Abbildung 1: Erste", "underscore") + `<w:p><w:pPr><w:pStyle w:val="berschrift1"/></w:pPr>${run("Kapitel")}</w:p>` + caption("Abbildung", 1, "Erste");
    const r = await importDocx(await makeDocx(body, STYLES));
    const tocs = r.content.content!.filter((b) => b.type === "tableOfContents");
    expect(tocs).toHaveLength(2);
    expect(tocs[0].attrs?.kind).toBeUndefined();
    expect(tocs[0].attrs?.leader).toBeUndefined();
    expect(tocs[1].attrs).toMatchObject({ kind: "captions", leader: "line" });
    expect(tocs[1].content!.slice(1).map((e) => e.content![0].text)).toEqual(["Abbildung 1: Erste"]);
  });

  it("macht ein Textfeld, das nur eine Beschriftung ist, zu einem Absatz unter dem Bild im selben Absatz", async () => {
    const box = `<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor behindDoc="0"><wp:positionH relativeFrom="column"><wp:posOffset>1143000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>3000000</wp:posOffset></wp:positionV><wp:extent cx="3429000" cy="635"/><wp:docPr id="2" name="Textfeld 1"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:prstGeom prst="rect"/><a:solidFill><a:prstClr val="white"/></a:solidFill><a:ln><a:noFill/></a:ln></wps:spPr><wps:txbx><w:txbxContent>${caption("Abbildung", 1, "Titelbild")}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent>`;
    const body = `<w:p>${run("Untertitel")}</w:p><w:p><w:r>${box}</w:r><w:r>${image(false)}</w:r></w:p><w:p>${run("Danach")}</w:p>`;
    const r = await importDocx(await makeDocx(body, STYLES));
    const kinds = r.content.content!.map((b) => b.type);
    // Das Bild bleibt frei stehen (an seinem Absatz, in der Mitte), die Beschriftung kommt als Absatz dahinter, mittig wie das Bild
    expect(kinds).toEqual(["paragraph", "paragraph", "paragraph", "paragraph"]);
    const shapes = r.content.content![1].attrs?.shapes as { image?: { src: string }; x: number; width: number }[];
    expect(shapes).toHaveLength(1);
    expect(shapes[0].image?.src).toMatch(/^data:image\/png;base64,/);
    // Mitte des Textes: Rand links (96 px) plus die Hälfte des Platzes neben dem Bild
    expect(shapes[0].x).toBeCloseTo(96 + (601.73 - shapes[0].width) / 2, 0);
    expect(lines(r.content)[2]).toBe("Abbildung #1: Titelbild");
    expect(r.content.content![2].attrs?.textAlign).toBe("center");
    // Weder das Bild noch die Beschriftung gehen verloren, und es gibt keinen Hinweis
    expect(r.warnings).toEqual([]);
    schema.nodeFromJSON(r.content).check();
  });

  it("setzt die Beschriftung eines Textfeldes hinter ein Bild, das in einem der nächsten Absätze steht", async () => {
    const box = `<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor behindDoc="0"><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>100</wp:posOffset></wp:positionV><wp:extent cx="3429000" cy="635"/><wp:docPr id="2" name="Textfeld 1"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:spPr><a:prstGeom prst="rect"/><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr><wps:txbx><w:txbxContent>${caption("Abbildung", 1, "Unten")}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent>`;
    const body = `<w:p><w:r>${box}</w:r></w:p><w:p/><w:p><w:r>${image(false)}</w:r></w:p><w:p>${run("Danach")}</w:p>`;
    const r = await importDocx(await makeDocx(body, STYLES));
    // Der Absatz mit dem Bild trägt es als Bildform; die Beschriftung steht dahinter
    expect(r.content.content!.map((b) => b.type)).toEqual(["paragraph", "paragraph", "paragraph", "paragraph"]);
    expect((r.content.content![1].attrs?.shapes as unknown[]).length).toBe(1);
    expect(lines(r.content)[2]).toBe("Abbildung #1: Unten");
  });

  it("setzt die Beschriftung unter die leeren Absätze, die in Word den Platz unter dem Bild freihalten", async () => {
    const box = (offset: number) =>
      `<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor behindDoc="0"><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${offset * 9525}</wp:posOffset></wp:positionV><wp:extent cx="3429000" cy="635"/><wp:docPr id="2" name="Textfeld 1"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:spPr><a:prstGeom prst="rect"/><a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr><wps:txbx><w:txbxContent>${caption("Abbildung", 1, "Unten")}</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent>`;
    const empties = "<w:p/>".repeat(12);
    // Standard ohne Angaben: 11 pt, einfacher Zeilenabstand der Vorlage; ein leerer Absatz ist etwa 18 px hoch
    const body = `<w:p><w:r>${box(100)}</w:r><w:r>${image(false)}</w:r></w:p>${empties}<w:p>${run("Danach")}</w:p>`;
    const r = await importDocx(await makeDocx(body, STYLES));
    const at = lines(r.content).findIndex((l) => l.startsWith("Abbildung"));
    // Sie steht nicht gleich hinter dem Absatz mit dem Bild, aber auch nicht erst hinter allen leeren
    expect(at).toBeGreaterThan(1);
    expect(at).toBeLessThan(13);
    expect(lines(r.content)[lines(r.content).length - 1]).toBe("Danach");
  });

  const framedBox = (inner: string, wrap = "<wp:wrapNone/>", bodyPr = "") =>
    `<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor behindDoc="0"><wp:positionH relativeFrom="column"><wp:posOffset>95250</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>190500</wp:posOffset></wp:positionV><wp:extent cx="1905000" cy="635000"/>${wrap}<wp:docPr id="2" name="Textfeld 1"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:prstGeom prst="rect"/><a:solidFill><a:srgbClr val="FFC000"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></wps:spPr><wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx>${bodyPr}</wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent>`;

  it("übernimmt ein Textfeld mit Rahmen und Farbe als Form mit Text, mit Schrift, Ausrichtung und Lage des Textes", async () => {
    const inner = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:i/><w:color w:val="C00000"/><w:sz w:val="28"/></w:rPr><w:t>Hinweis</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/><w:i/><w:color w:val="C00000"/><w:sz w:val="28"/></w:rPr><w:t>Zweite Zeile</w:t></w:r></w:p>`;
    const r = await importDocx(await makeDocx(`<w:p>${run("Absatz")}<w:r>${framedBox(inner, "<wp:wrapNone/>", '<wps:bodyPr anchor="t"/>')}</w:r></w:p>`, STYLES));
    const shape = (r.content.content![0].attrs?.shapes as Record<string, unknown>[])[0];
    expect(shape).toMatchObject({ kind: "rect", fill: "FFC000", stroke: "000000", width: 200, height: 66.67, x: 106, y: 20, text: "Hinweis\nZweite Zeile", textSize: 14, textColor: "C00000", textBold: true, textItalic: true, textAlign: "center", textTop: true });
    // Die Schrift der zweiten Zeile ist dieselbe; die Ausrichtung weicht ab (Absatz ohne jc), das meldet der Import
    expect(r.warnings.join()).toMatch(/Verschiedene Ausrichtung/);
    expect(r.warnings.join()).not.toMatch(/herumfließt/);
    schema.nodeFromJSON(r.content).check();
  });

  it("meldet Text, der in Word um das Textfeld herumfließt, und ein Textfeld mit Bild darin", async () => {
    const wrapped = await importDocx(await makeDocx(`<w:p>${run("Absatz")}<w:r>${framedBox(para("Hinweis"), '<wp:wrapSquare wrapText="bothSides"/>')}</w:r></w:p>`, STYLES));
    expect((wrapped.content.content![0].attrs?.shapes as unknown[]).length).toBe(1);
    expect(wrapped.warnings.join()).toMatch(/herumfließt/);
    const withImage = await importDocx(await makeDocx(`<w:p>${run("Absatz")}<w:r>${framedBox(`<w:p><w:r>${image()}</w:r></w:p>`)}</w:r></w:p>`, STYLES));
    expect(withImage.content.content![0].attrs?.shapes).toBeUndefined();
    expect(withImage.warnings.join()).toMatch(/Textfelder/);
  });

  it("schätzt die Höhe eines Textfeldes, das sich seinem Text anpasst und in der Datei keine Höhe hat", async () => {
    const flat = framedBox(para("Ein kurzer Text")).replace('cy="635000"', 'cy="635"');
    const r = await importDocx(await makeDocx(`<w:p>${run("Absatz")}<w:r>${flat}</w:r></w:p>`, STYLES));
    const shape = (r.content.content![0].attrs?.shapes as { height: number }[])[0];
    expect(shape.height).toBeGreaterThan(15);
    expect(shape.height).toBeLessThan(40);
  });
});

describe("Text in Formen: Rundlauf mit dem Export", () => {
  it("behält die Schrift einzelner Wörter: fett, kursiv, Größe und Farbe, auch Schwarz auf dunkler Füllung", async () => {
    const textRuns = [{ text: "Ein " }, { text: "fettes", bold: true }, { text: " Wort\nund " }, { text: "großes", size: 20, italic: true }, { text: " " }, { text: "schwarzes", color: "000000" }];
    const shape = { kind: "rect", x: 100, y: 10, width: 300, height: 90, fill: "0E2841", stroke: null, strokeWidth: 1.33, behind: false, text: textRuns.map((r) => r.text).join(""), textRuns, textAlign: "center" };
    const content: JSONContent = { type: "doc", content: [{ type: "paragraph", attrs: { shapes: [shape] }, content: [{ type: "text", text: "Absatz" }] }] };
    const back = await importDocx(await buildDocx(content, DEFAULT_PAGE_SETUP));
    const read = (back.content.content![0].attrs?.shapes as Shape[])[0];
    expect(read.text).toBe(shape.text);
    expect(runsOf(read).filter((r) => r.text.trim()).map((r) => [r.text.trim(), r.bold, r.italic, r.size, r.color])).toEqual([
      ["Ein", false, false, 11, "FFFFFF"],
      ["fettes", true, false, 11, "FFFFFF"],
      ["Wort\nund", false, false, 11, "FFFFFF"],
      ["großes", false, true, 20, "FFFFFF"],
      ["schwarzes", false, false, 11, "000000"],
    ]);
  });

  it("schreibt den Text einer Form als Textfeld und liest ihn mit seiner Schrift zurück", async () => {
    const shape = { kind: "roundRect", x: 100, y: 10, width: 200, height: 80, fill: "156082", stroke: null, strokeWidth: 1.33, behind: false, text: "Erste Zeile\nZweite", textSize: 16, textBold: true, textItalic: true, textAlign: "center", textColor: "FF0000", textTop: true };
    const content: JSONContent = { type: "doc", content: [{ type: "paragraph", attrs: { shapes: [shape] }, content: [{ type: "text", text: "Absatz" }] }] };
    const bytes = await buildDocx(content, DEFAULT_PAGE_SETUP);
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    expect(xml).toContain("Erste Zeile");
    expect(xml).toContain("Zweite");
    const back = await importDocx(bytes);
    const read = (back.content.content![0].attrs?.shapes as Record<string, unknown>[])[0];
    expect(read).toMatchObject({ kind: "roundRect", fill: "156082", text: "Erste Zeile\nZweite", textSize: 16, textBold: true, textItalic: true, textAlign: "center", textColor: "FF0000", textTop: true });
    expect(back.warnings.join()).not.toMatch(/Verschiedene Ausrichtung/);
  });
});

function para(text: string) {
  return `<w:p>${run(text)}</w:p>`;
}

describe("Word-Import: Tabellenrahmen aus Tabelle und Vorlage", () => {
  const grid = (own: string) =>
    `<w:tbl><w:tblPr><w:tblStyle w:val="Tabellenraster"/>${own}</w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${para("A")}</w:tc><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${para("B")}</w:tc></w:tr></w:tbl>`;
  const firstCell = (r: Awaited<ReturnType<typeof importDocx>>) => r.content.content![0].content![0].content![0].attrs!;

  it("nimmt die äußeren Rahmen von der Vorlage, wenn die Tabelle nur innere Linien nennt", async () => {
    const own = '<w:tblBorders><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders>';
    const r = await importDocx(await makeDocx(grid(own), STYLES));
    // Alle Seiten mit Rahmen: kein "borders" und nicht "borderless"
    expect(firstCell(r).borders ?? null).toBeNull();
    expect(firstCell(r).borderless ?? null).toBeNull();
  });

  it("lässt eine Seite weg, die die Tabelle ausdrücklich ohne Rahmen nennt, und behält die übrigen der Vorlage", async () => {
    const own = '<w:tblBorders><w:top w:val="none"/></w:tblBorders>';
    const r = await importDocx(await makeDocx(grid(own), STYLES));
    expect(firstCell(r).borders).toEqual({ top: "none" });
  });
});

describe("Word-Import: Abstände aus der Tabellenvorlage", () => {
  // Wie in Word 2016: Standard sagt nichts, die Vorgaben des Dokuments haben 8 pt Abstand und 1,08 Zeilenabstand, die
  // Tabellenvorlage "Tabellenraster" setzt beides für ihre Zellen zurück
  const styles = `
<w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Eigen"><w:name w:val="Eigen"/><w:basedOn w:val="Standard"/><w:pPr><w:spacing w:after="400"/></w:pPr></w:style>
<w:style w:type="table" w:styleId="Tabellenraster"><w:name w:val="Table Grid"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single"/><w:left w:val="single"/><w:bottom w:val="single"/><w:right w:val="single"/></w:tblBorders></w:tblPr></w:style>`;
  const cell = (inner: string) => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${inner}</w:tc>`;
  const table = (inner: string) => `<w:tbl><w:tblPr><w:tblStyle w:val="Tabellenraster"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cell(inner)}</w:tr></w:tbl>`;

  it("setzt die Absätze in Zellen nicht auf die Vorgaben des Dokuments, sondern auf die der Tabellenvorlage", async () => {
    const r = await importDocx(await makeDocx(table(para("In der Zelle")) + para("Außerhalb"), styles));
    const inCell = r.content.content![0].content![0].content![0].content![0];
    // Kein eigener Abstand und Zeilenabstand: die Zelle bleibt so hoch wie in Word (einfach, kein Abstand danach)
    expect(inCell.attrs?.spaceAfter).toBeUndefined();
    expect(inCell.attrs?.lineSpacing).toBeUndefined();
    // Außerhalb der Tabelle gelten weiter die Vorgaben des Dokuments
    expect(r.content.content![1].type).toBe("paragraph");
  });

  it("lässt einen Abstand gelten, den die Absatzvorlage ausdrücklich setzt", async () => {
    const own = `<w:p><w:pPr><w:pStyle w:val="Eigen"/></w:pPr>${run("Eigener Abstand")}</w:p>`;
    const r = await importDocx(await makeDocx(table(own), styles));
    expect(r.content.content![0].content![0].content![0].content![0].attrs?.spaceAfter).toBe(400);
  });
});

describe("Word-Import: Tabulatoren, Behälter-Tabellen und verankerte Bilder", () => {
  it("behält Tabulatoren als Tabulatoren und übernimmt die Tabstopps des Absatzes", async () => {
    const plain = `<w:p>${run("A")}<w:r><w:tab/></w:r>${run("B")}</w:p>`;
    const stops = `<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="5000"/></w:tabs></w:pPr>${run("A")}<w:r><w:tab/></w:r>${run("B")}</w:p>`;
    const a = await importDocx(await makeDocx(plain, STYLES));
    expect(lines(a.content)).toEqual(["A\tB"]);
    expect(a.warnings).toEqual([]);
    const b = await importDocx(await makeDocx(stops, STYLES));
    expect(lines(b.content)).toEqual(["A\tB"]);
    expect(b.warnings).toEqual([]);
    expect(b.content.content![0].attrs?.tabStops).toEqual([{ pos: 5000, type: "right", leader: "none" }]);
  });

  const cell = (inner: string, borders = "") => `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/>${borders}</w:tcPr>${inner}</w:tc>`;
  const table = (cells: string, style = "Tabellenraster") => `<w:tbl><w:tblPr><w:tblStyle w:val="${style}"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr>${cells}</w:tr></w:tbl>`;
  const noBorders = '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>';

  it("nimmt eine Tabelle aus einer Zelle ohne Rahmen in einer Tabellenzelle als Behälter, ohne Hinweis", async () => {
    const inner = table(cell(`<w:p><w:r>${image()}</w:r></w:p>` + caption("Abbildung", 1, "Im Behälter"), noBorders));
    const r = await importDocx(await makeDocx(table(cell(inner + "<w:p/>")), STYLES));
    expect(r.warnings).toEqual([]);
    const outer = r.content.content![0];
    expect(outer.type).toBe("table");
    expect(JSON.stringify(outer)).toContain("Im Behälter");
  });

  it("meldet eine verschachtelte Tabelle mit Rahmen", async () => {
    const inner = table(cell(para("Innen")));
    const r = await importDocx(await makeDocx(table(cell(inner + "<w:p/>")), STYLES));
    expect(r.warnings.join()).toMatch(/Verschachtelte Tabellen/);
  });

  it("lässt ein verankertes Bild frei stehen, außer bei Text oben und unten; Text daneben meldet es", async () => {
    // "Oben und unten" ist dasselbe wie eine Zeile für sich: das Bild steht im Text, ohne Hinweis
    const alone = await importDocx(await makeDocx(`<w:p><w:r>${image(false, "<wp:wrapTopAndBottom/>")}</w:r></w:p>`, STYLES));
    expect(alone.warnings).toEqual([]);
    expect(alone.content.content![0]).toMatchObject({ type: "image", attrs: { textAlign: "center" } });
    // Sonst steht es frei, wo Word es hinlegt (allein im Absatz ohne Hinweis)
    const square = await importDocx(await makeDocx(`<w:p><w:r>${image(false)}</w:r></w:p>`, STYLES));
    expect(square.warnings).toEqual([]);
    expect((square.content.content![0].attrs?.shapes as { image?: unknown }[])[0].image).toBeDefined();
    const behind = await importDocx(await makeDocx(`<w:p>${run("Text")}<w:r>${image(false, "<wp:wrapNone/>")}</w:r></w:p>`, STYLES));
    expect(behind.warnings).toEqual([]);
    const withText = await importDocx(await makeDocx(`<w:p>${run("Text, der das Bild umfließt")}<w:r>${image(false)}</w:r></w:p>`, STYLES));
    expect(withText.warnings.join()).toMatch(/herumfließt/);
    // Das Bild bleibt trotzdem frei stehen (es liegt über dem Text)
    expect((withText.content.content![0].attrs?.shapes as unknown[]).length).toBe(1);
  });
});

describe("Beschriftungen und Abbildungsverzeichnis im Editor", () => {
  const field = (n: number, label = "Abbildung"): JSONContent => ({ type: "captionNumber", attrs: { label, n } });
  const cap = (n: number, text: string, label = "Abbildung"): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: `${label} ` }, field(n, label), { type: "text", text: `: ${text}` }] });
  const list = (label = "Abbildung"): JSONContent => ({
    type: "tableOfContents",
    attrs: { kind: "captions", label },
    content: [{ type: "tocTitle", content: [{ type: "text", text: "Abbildungsverzeichnis" }] }, { type: "tocEntry", attrs: { level: 0, page: null, index: 0 }, content: [{ type: "text", text: "leer" }] }],
  });
  const state = (...content: JSONContent[]) => EditorState.create({ schema, doc: schema.nodeFromJSON({ type: "doc", content }), plugins: [captionNumbering(), tocPlugin({ getStyles: () => DEFAULT_STYLES })] });
  const entries = (s: EditorState) => {
    const out: string[] = [];
    s.doc.descendants((n) => {
      if (n.type.name === "tocEntry") out.push(n.textContent);
    });
    return out;
  };
  const numbers = (s: EditorState) => collectCaptions(s.doc).map((c) => c.text);

  it("sammelt die Beschriftungen je Bezeichnung in Lesereihenfolge", () => {
    const s = state(cap(1, "A"), cap(1, "Tabelle A", "Tabelle"), cap(2, "B"));
    expect(collectCaptions(s.doc, "Abbildung").map((c) => c.text)).toEqual(["Abbildung 1: A", "Abbildung 2: B"]);
    expect(collectCaptions(s.doc, "Tabelle").map((c) => c.text)).toEqual(["Tabelle 1: Tabelle A"]);
  });

  it("zählt neu, wenn eine Beschriftung wegfällt, und das Abbildungsverzeichnis folgt", () => {
    let s = state(cap(1, "A"), cap(2, "B"), cap(3, "C"), list());
    // Eine Änderung am Text einer Beschriftung steht gleich im Verzeichnis
    s = s.apply(s.tr.insertText("!", s.doc.child(0).nodeSize - 1));
    expect(entries(s)).toEqual(["Abbildung 1: A!", "Abbildung 2: B", "Abbildung 3: C"]);
    // die erste Beschriftung löschen
    s = s.apply(s.tr.delete(0, s.doc.child(0).nodeSize));
    expect(numbers(s)).toEqual(["Abbildung 1: B", "Abbildung 2: C"]);
    expect(entries(s)).toEqual(["Abbildung 1: B", "Abbildung 2: C"]);
  });
  void numbers;

  it("fügt eine Beschriftung in der Mitte ein und zählt die folgenden hoch", () => {
    let s = state(cap(1, "A"), cap(2, "B"), list());
    const tr = s.tr.insert(s.doc.child(0).nodeSize, schema.nodeFromJSON(cap(1, "Neu")));
    s = s.apply(tr);
    expect(numbers(s)).toEqual(["Abbildung 1: A", "Abbildung 2: Neu", "Abbildung 3: B"]);
    expect(entries(s)).toEqual(["Abbildung 1: A", "Abbildung 2: Neu", "Abbildung 3: B"]);
  });

  it("lässt das Inhaltsverzeichnis neben dem Abbildungsverzeichnis unberührt", () => {
    const toc: JSONContent = {
      type: "tableOfContents",
      content: [{ type: "tocTitle", content: [{ type: "text", text: "Inhalt" }] }, { type: "tocEntry", attrs: { level: 0, page: null, index: 0 }, content: [{ type: "text", text: "leer" }] }],
    };
    let s = state({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Kapitel" }] }, toc, list(), cap(1, "A"));
    s = s.apply(s.tr.insertText("x", s.doc.content.size - 1));
    const tocs: string[][] = [];
    s.doc.forEach((n) => {
      if (n.type.name === "tableOfContents") tocs.push(n.content.content.filter((c) => c.type.name === "tocEntry").map((c) => c.textContent));
    });
    expect(tocs[0]).toEqual(["Kapitel"]);
    expect(tocs[1]).toEqual(["Abbildung 1: Ax"]);
    // Der eigene Titel des Inhaltsverzeichnisses bleibt beim Neuaufbau
    expect(s.doc.child(1).child(0).textContent).toBe("Inhalt");
  });
});

describe("Verweise auf Stellen im Dokument", () => {
  const heading = (text: string, bookmark?: string) =>
    `<w:p><w:pPr><w:pStyle w:val="berschrift1"/></w:pPr>${bookmark ? `<w:bookmarkStart w:id="1" w:name="${bookmark}"/>` : ""}${run(text)}${bookmark ? '<w:bookmarkEnd w:id="1"/>' : ""}</w:p>`;
  const link = (anchor: string, text: string) => `<w:hyperlink w:anchor="${anchor}" w:history="1"><w:r><w:t>${text}</w:t></w:r></w:hyperlink>`;

  it("macht Hyperlinks auf Lesezeichen zu Verweisen und behält das Lesezeichen am Absatz", async () => {
    const body = `<w:p>${run("Siehe ")}${link("Kapitel_Eins", "Kapitel 1")}${run(" und ")}${link("Gibt_es_nicht", "nirgends")}</w:p>` + heading("Eins", "Kapitel_Eins") + heading("Zwei", "Unbenutzt");
    const r = await importDocx(await makeDocx(body, STYLES));
    const [first, target, other] = r.content.content!;
    expect(first.content![1]).toEqual({ type: "text", text: "Kapitel 1", marks: [{ type: "link", attrs: { href: "#Kapitel_Eins" } }] });
    // Der Verweis ins Leere bleibt Text und wird gemeldet
    expect(first.content![2]).toEqual({ type: "text", text: " und nirgends" });
    expect(r.warnings.join()).toMatch(/Verweise auf Stellen/);
    // Nur Lesezeichen, auf die etwas zeigt, werden übernommen
    expect(target.attrs?.bookmarks).toEqual(["Kapitel_Eins"]);
    expect(other.attrs?.bookmarks).toBeUndefined();
    schema.nodeFromJSON(r.content).check();
  });

  it("macht Querverweise (REF mit \\h) anklickbar; der Text bleibt fest und wird gemeldet", async () => {
    const ref = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> REF _Ref123 \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Abbildung 2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const body = `<w:p>${run("Wie in ")}${ref}${run(" gezeigt")}</w:p>` + heading("Ziel", "_Ref123");
    const r = await importDocx(await makeDocx(body, STYLES));
    expect(r.content.content![0].content).toEqual([
      { type: "text", text: "Wie in " },
      { type: "text", text: "Abbildung 2", marks: [{ type: "link", attrs: { href: "#_Ref123" } }] },
      { type: "text", text: " gezeigt" },
    ]);
    expect(r.content.content![1].attrs?.bookmarks).toEqual(["_Ref123"]);
    expect(r.warnings.join()).toMatch(/Felder/);
    expect(r.warnings.join()).not.toMatch(/Verweise auf Stellen/);
  });

  it("schreibt Lesezeichen und Verweise nach Word und liest sie zurück", async () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Zum " }, { type: "text", text: "Ziel", marks: [{ type: "link", attrs: { href: "#Ziel_1" } }] }, { type: "text", text: " oder ins " }, { type: "text", text: "Web", marks: [{ type: "link", attrs: { href: "https://firma.ch" } }] }] },
        { type: "heading", attrs: { level: 1, bookmarks: ["Ziel_1"] }, content: [{ type: "text", text: "Das Ziel" }] },
      ],
    };
    const bytes = await buildDocx(content, DEFAULT_PAGE_SETUP);
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    expect(xml).toContain('w:name="Ziel_1"');
    expect(xml).toContain('w:anchor="Ziel_1"');
    const back = await importDocx(bytes);
    expect(back.warnings).toEqual([]);
    expect(back.content.content![0].content![1].marks).toEqual([{ type: "link", attrs: { href: "#Ziel_1" } }]);
    expect(back.content.content![0].content![3].marks).toEqual([{ type: "link", attrs: { href: "https://firma.ch" } }]);
    expect(back.content.content![1].attrs?.bookmarks).toEqual(["Ziel_1"]);
  });

  it("findet das Lesezeichen im Dokument des Editors", () => {
    const doc = schema.nodeFromJSON({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }, { type: "heading", attrs: { level: 1, bookmarks: ["Ziel_1", "Ungültig name"] }, content: [{ type: "text", text: "b" }] }],
    });
    expect(findBookmark(doc, "Ziel_1")).toBe(doc.child(0).nodeSize);
    expect(findBookmark(doc, "Nirgends")).toBeNull();
    // Ungültige Namen gibt es nicht
    expect(cleanBookmarks(["Ziel_1", "Ungültig name", "1falsch"])).toEqual(["Ziel_1"]);
  });
});

describe("Frei verschiebbare Bilder", () => {
  const url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const shape = { kind: "rect", x: 150, y: 20, width: 200, height: 100, fill: null, stroke: null, strokeWidth: 1.33, behind: false, image: { src: url, alt: "Ein Bild", crop: { l: 0.1, t: 0, r: 0.1, b: 0 }, naturalWidth: 400, naturalHeight: 100 } };

  it("nimmt nur gültige Bilddaten an, und ein Bild hat weder Füllung noch Text", () => {
    expect(cleanShapes([shape])?.[0].image).toMatchObject({ src: url, alt: "Ein Bild", naturalWidth: 400 });
    expect(cleanShapes([{ ...shape, image: { src: "https://fremd.ch/bild.png" } }])).toBeNull();
    expect(cleanShapes([{ ...shape, image: { src: "data:image/svg+xml;base64,PHN2Zy8+" } }])).toBeNull();
    const withText = cleanShapes([{ ...shape, kind: "ellipse", fill: "FF0000", text: "Hallo" }])![0];
    expect(withText.kind).toBe("rect");
    expect(withText.fill).toBeNull();
    expect(withText.text).toBeUndefined();
  });

  it("schreibt ein frei stehendes Bild als verankertes Bild nach Word und liest es zurück", async () => {
    const content: JSONContent = { type: "doc", content: [{ type: "paragraph", attrs: { shapes: [shape] }, content: [{ type: "text", text: "Absatz" }] }] };
    const bytes = await buildDocx(content, DEFAULT_PAGE_SETUP);
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    expect(xml).toContain("<wp:anchor");
    expect(xml).toContain("<a:srcRect");
    const back = await importDocx(bytes);
    expect(back.warnings).toEqual([]);
    const read = (back.content.content![0].attrs?.shapes as Record<string, unknown>[])[0];
    expect(read).toMatchObject({ x: 150, y: 20, width: 200, height: 100, behind: false });
    expect((read.image as { src: string; crop: unknown }).src).toBe(url);
    expect((read.image as { crop: { l: number } }).crop.l).toBeCloseTo(0.1, 3);
  });

  /** Ein Fenster, das nur hält, was die Funktionen brauchen: den Zustand und das Anwenden eines Schrittes */
  const viewOf = (doc: JSONContent, select: (d: ReturnType<typeof schema.nodeFromJSON>) => number, plugins: Plugin[] = []) => {
    const node = schema.nodeFromJSON(doc);
    const view = { state: EditorState.create({ schema, doc: node, plugins }), dispatch(tr: Parameters<EditorState["apply"]>[0]) { this.state = this.state.apply(tr); }, focus() {} };
    view.state = view.state.apply(view.state.tr.setSelection(NodeSelection.create(view.state.doc, select(node))));
    return view as unknown as EditorView & { state: EditorState };
  };

  it("macht ein Bild im Text frei verschiebbar, mit gleichem Platz, und wieder zurück", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Davor" }] },
        { type: "image", attrs: { src: url, alt: "Bild", width: 200, height: 160, naturalWidth: 400, naturalHeight: 320, textAlign: "center" } },
        { type: "paragraph", content: [{ type: "text", text: "Danach" }] },
      ],
    };
    const view = viewOf(doc, (d) => d.child(0).nodeSize);
    const box = { left: 96, width: 600 };
    expect(floatImage(view, box)).toBe(true);
    const anchor = view.state.doc.child(1);
    expect(anchor.type.name).toBe("paragraph");
    const [placed] = cleanShapes(anchor.attrs.shapes)!;
    // Mittig im Text, an der Oberkante des Absatzes; der Absatz hält die Höhe des Bildes frei
    expect(placed).toMatchObject({ x: 96 + (600 - 200) / 2, y: 0, width: 200, height: 160 });
    expect(anchor.attrs.spaceAfter).toBe((160 - 20) * 15);
    expect(view.state.doc.childCount).toBe(3);

    expect(inlineImage(view, { pos: view.state.doc.child(0).nodeSize, index: 0 }, box)).toBe(true);
    const back = view.state.doc.child(1);
    expect(back.type.name).toBe("image");
    expect(back.attrs).toMatchObject({ width: 200, height: 160, textAlign: "center", naturalWidth: 400 });
    expect(view.state.doc.childCount).toBe(3);
  });

  it("fügt eine Beschriftung hinter ein Bild ein, mit Zahl, Ausrichtung und Eintrag im Abbildungsverzeichnis", () => {
    const list: JSONContent = {
      type: "tableOfContents",
      attrs: { kind: "captions", label: "Abbildung" },
      content: [{ type: "tocTitle", content: [{ type: "text", text: "Abbildungsverzeichnis" }] }, { type: "tocEntry", attrs: { level: 0, page: null, index: 0 }, content: [{ type: "text", text: "leer" }] }],
    };
    const doc: JSONContent = {
      type: "doc",
      content: [
        list,
        { type: "image", attrs: { src: url, alt: "", width: 200, height: 100, textAlign: "center" } },
        { type: "paragraph", content: [{ type: "text", text: "Danach" }] },
      ],
    };
    const view = viewOf(doc, (d) => d.child(0).nodeSize, [captionNumbering(), tocPlugin({ getStyles: () => DEFAULT_STYLES })]);
    const at = view.state.doc.child(0).nodeSize + view.state.doc.child(1).nodeSize;
    expect(nextCaptionNumber(view.state.doc, "Abbildung", at)).toBe(1);
    insertCaptionAt(view, at, "Abbildung", " Titelbild ", "center");
    const caption = view.state.doc.child(2);
    expect(caption.type.name).toBe("paragraph");
    expect(caption.attrs.textAlign).toBe("center");
    expect(plainText(caption)).toBe("Abbildung 1: Titelbild");
    // Das Verzeichnis hat die Beschriftung von selbst aufgenommen
    const entries: string[] = [];
    view.state.doc.child(0).forEach((c) => c.type.name === "tocEntry" && entries.push(c.textContent));
    expect(entries).toEqual(["Abbildung 1: Titelbild"]);
    // Eine zweite zählt weiter
    expect(nextCaptionNumber(view.state.doc, "Abbildung", view.state.doc.content.size)).toBe(2);
    expect(nextCaptionNumber(view.state.doc, "Tabelle", view.state.doc.content.size)).toBe(1);
  });

  it("nennt den Reiter eines markierten Verzeichnisses nach dem Verzeichnis", () => {
    const entry = { type: "tocEntry", attrs: { level: 0, page: null, index: 0 }, content: [{ type: "text", text: "leer" }] };
    const doc: JSONContent = {
      type: "doc",
      content: [
        { type: "tableOfContents", content: [{ type: "tocTitle", content: [{ type: "text", text: "Inhaltsverzeichnis" }] }, entry] },
        { type: "tableOfContents", attrs: { kind: "captions", label: "Tabelle" }, content: [{ type: "tocTitle" }, entry] },
      ],
    };
    const node = schema.nodeFromJSON(doc);
    const state = EditorState.create({ schema, doc: node });
    expect(currentTocName(state.apply(state.tr.setSelection(NodeSelection.create(node, 0))))).toBe("Inhaltsverzeichnis");
    expect(currentTocName(state.apply(state.tr.setSelection(NodeSelection.create(node, node.child(0).nodeSize))))).toBe("Tabellenverzeichnis");
  });

  it("lässt ein Bild in einer Tabellenzelle im Text", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "image", attrs: { src: url, alt: "", width: 50, height: 50 } }] }] }] }],
    };
    const view = viewOf(doc, () => 3);
    expect(floatImage(view, { left: 96, width: 600 })).toBe(false);
  });
});

describe("Rundlauf: Formatvorlagen der Galerie nach Word und zurück", () => {
  const styles: DocStyles = { ...DEFAULT_STYLES, title: { ...DEFAULT_STYLES.title, fontSize: 32, color: "C00000" }, quote: { ...DEFAULT_STYLES.quote, indentLeft: 1000 } };
  const p = (paraStyle: string | null, text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "paragraph", attrs: { ...(paraStyle ? { paraStyle } : {}), ...attrs }, content: [{ type: "text", text }] });
  const content: JSONContent = {
    type: "doc",
    content: [p("title", "Ein Titel"), p("subtitle", "Untertitel"), p("quote", "Ein Zitat", { textAlign: "center" }), p("intenseQuote", "Stark", { textAlign: "center" }), p("noSpacing", "Eng"), p("caption", "Beschriftung"), p(null, "Normal")],
  };

  it("schreibt die Vorlagen mit den Namen von Word, nennt sie an den Absätzen und liest alles zurück", async () => {
    const bytes = await buildDocx(content, DEFAULT_PAGE_SETUP, { styles });
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file("word/document.xml")!.async("string");
    const stylesXml = await zip.file("word/styles.xml")!.async("string");
    for (const id of ["Title", "Subtitle", "Quote", "IntenseQuote", "NoSpacing", "Caption"]) {
      expect(stylesXml).toContain(`w:styleId="${id}"`);
      expect(xml).toContain(`<w:pStyle w:val="${id}"/>`);
    }
    expect(stylesXml).toContain('<w:name w:val="Intense Quote"/>');

    const back = await importDocx(bytes);
    expect(back.warnings).toEqual([]);
    expect(back.content.content!.map((n) => n.attrs?.paraStyle ?? null)).toEqual(["title", "subtitle", "quote", "intenseQuote", "noSpacing", "caption", null]);
    // Die geänderten Werte der Vorlagen kommen zurück, an den Absätzen steht nichts davon
    expect(back.styles.title).toMatchObject({ fontSize: 32, color: "C00000" });
    expect(back.styles.quote.indentLeft).toBe(1000);
    expect(back.content.content!.every((n) => !n.content![0].marks)).toBe(true);
    schema.nodeFromJSON(back.content).check();
  });

  it("erkennt die Vorlagen von Word auch in Dateien, die Word selbst schrieb", async () => {
    const wordStyles = `<w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Zitat"><w:name w:val="Quote"/><w:basedOn w:val="Standard"/><w:pPr><w:spacing w:before="200" w:after="160"/><w:ind w:left="864" w:right="864"/><w:jc w:val="center"/></w:pPr><w:rPr><w:i/><w:color w:val="404040"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="MeinZitat"><w:name w:val="Mein Zitat"/><w:basedOn w:val="Zitat"/><w:rPr><w:b/></w:rPr></w:style>`;
    const body = `<w:p><w:pPr><w:pStyle w:val="Zitat"/></w:pPr>${run("Wie in Word")}</w:p><w:p><w:pPr><w:pStyle w:val="MeinZitat"/></w:pPr>${run("Darauf aufgebaut")}</w:p>`;
    const r = await importDocx(await makeDocx(body, wordStyles));
    const [plain, derived] = r.content.content!;
    expect(plain.attrs).toMatchObject({ paraStyle: "quote", textAlign: "center" });
    expect(plain.content![0].marks).toBeUndefined();
    // Eine Vorlage, die auf Zitat beruht, ist ein Zitat mit dem Unterschied am Text
    expect(derived.attrs?.paraStyle).toBe("quote");
    expect(JSON.stringify(derived.content![0].marks)).toContain("bold");
  });
});

describe("Rundlauf: Beschriftungen und Abbildungsverzeichnis nach Word und zurück", () => {
  const field = (n: number): JSONContent => ({ type: "captionNumber", attrs: { label: "Abbildung", n }, marks: [{ type: "italic" }] });
  const cap = (n: number, text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: "Abbildung ", marks: [{ type: "italic" }] }, field(n), { type: "text", text: `: ${text}`, marks: [{ type: "italic" }] }] });
  const content: JSONContent = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Kapitel" }] },
      {
        type: "tableOfContents",
        attrs: { kind: "captions", label: "Abbildung", levels: 1 },
        content: [
          { type: "tocTitle", content: [{ type: "text", text: "Abbildungsverzeichnis" }] },
          { type: "tocEntry", attrs: { level: 1, page: 2, index: 0 }, content: [{ type: "text", text: "Abbildung 1: Erste" }] },
          { type: "tocEntry", attrs: { level: 1, page: 3, index: 1 }, content: [{ type: "text", text: "Abbildung 2: Zweite" }] },
        ],
      },
      cap(1, "Erste"),
      cap(2, "Zweite"),
      { type: "paragraph", content: [{ type: "text", text: "A\tB" }] },
    ],
  };

  it("schreibt SEQ-Felder, ein TOC-Feld mit \\c, Lesezeichen und Tabulatoren, und liest dasselbe zurück", async () => {
    const bytes = await buildDocx(content, DEFAULT_PAGE_SETUP);
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    expect(xml).toMatch(/SEQ Abbildung \\\* ARABIC/);
    expect(xml).toMatch(/TOC [^<]*\\c &quot;Abbildung&quot;/);
    expect(xml).not.toMatch(/TOC [^<]*\\o /);
    expect(xml).toContain('w:name="_TocCaption_Abbildung_1"');
    expect(xml).toContain('w:name="_TocCaption_Abbildung_2"');
    expect(xml).toContain('w:anchor="_TocCaption_Abbildung_2"');
    expect(xml).toContain("<w:tab/>");

    const back = await importDocx(bytes);
    expect(back.warnings).toEqual([]);
    const [heading, toc, c1, c2, tab] = back.content.content!;
    expect(heading.type).toBe("heading");
    expect(toc.attrs).toMatchObject({ kind: "captions", label: "Abbildung" });
    expect(toc.content!.slice(1).map((e) => e.content![0].text)).toEqual(["Abbildung 1: Erste", "Abbildung 2: Zweite"]);
    expect(lines({ type: "doc", content: [c1, c2, tab] })).toEqual(["Abbildung #1: Erste", "Abbildung #2: Zweite", "A\tB"]);
    schema.nodeFromJSON(back.content).check();
  });

  it("lässt ohne Abbildungsverzeichnis die Beschriftungen ohne Lesezeichen", async () => {
    const bytes = await buildDocx({ type: "doc", content: [cap(1, "Erste")] }, DEFAULT_PAGE_SETUP);
    const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
    expect(xml).toMatch(/SEQ Abbildung/);
    expect(xml).not.toContain("_TocCaption");
  });
});
