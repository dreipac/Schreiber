import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { zones, type HeaderFooter, type PartContent } from "../editor/headerFooter";
import { DEFAULT_PAGE_SETUP } from "../editor/page";
import { DEFAULT_STYLES, type DocStyles } from "../editor/styles";
import { buildDocx } from "./docx";

const p = (text: string, attrs?: Record<string, unknown>, marks?: JSONContent["marks"]): JSONContent => ({
  type: "paragraph",
  attrs,
  content: text ? [{ type: "text", text, marks }] : undefined,
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

/** Die Nummerierungen dieses Dokuments; die Bibliothek legt davor immer eine eigene Standardaufzählung an */
const ownAbstractNums = (numbering: string) => [...numbering.matchAll(/<w:abstractNum [\s\S]*?<\/w:abstractNum>/g)].map((m) => m[0]).slice(1);

async function files(content: JSONContent, page = DEFAULT_PAGE_SETUP) {
  const bytes = await buildDocx(content, page, { title: "Test" });
  const zip = await JSZip.loadAsync(bytes);
  const read = async (name: string) => (await zip.file(name)?.async("string")) ?? "";
  return { zip, document: await read("word/document.xml"), styles: await read("word/styles.xml"), numbering: await read("word/numbering.xml"), settings: await read("word/settings.xml") };
}

describe("Word-Export", () => {
  it("schreibt eine gültige .docx mit den Teilen, die Word verlangt", async () => {
    const f = await files(doc(p("Hallo")));
    expect(Object.keys(f.zip.files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml"]));
    expect(f.document).toContain("Hallo");
  });

  it("übernimmt Papier und Ränder in Twips", async () => {
    const f = await files(doc(p("x")), { width: 11906, height: 16838, marginTop: 1440, marginRight: 1080, marginBottom: 720, marginLeft: 2880 });
    expect(f.document).toMatch(/<w:pgSz[^>]*w:w="11906"[^>]*w:h="16838"/);
    expect(f.document).toMatch(/<w:pgMar[^>]*w:top="1440"[^>]*w:right="1080"[^>]*w:bottom="720"[^>]*w:left="2880"/);
  });

  it("setzt die Standardvorlage wie der Editor: Calibri 11 pt, 8 pt nach dem Absatz, Zeilenabstand 1,08", async () => {
    const { styles } = await files(doc(p("x")));
    expect(styles).toMatch(/<w:docDefaults>[\s\S]*w:ascii="Calibri"[\s\S]*<w:sz w:val="22"\/>/);
    expect(styles).toMatch(/<w:spacing[^>]*w:after="160"[^>]*w:line="259"[^>]*w:lineRule="auto"|<w:spacing[^>]*w:line="259"[^>]*w:after="160"/);
  });

  it("schreibt Überschriften als echte Word-Überschriften mit den Werten des Editors", async () => {
    const f = await files(doc({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Titel" }] }, { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Kleiner" }] }));
    expect(f.document).toContain('<w:pStyle w:val="Heading1"/>');
    expect(f.document).toContain('<w:pStyle w:val="Heading3"/>');
    const h1 = /<w:style [^>]*w:styleId="Heading1"[\s\S]*?<\/w:style>/.exec(f.styles)?.[0] ?? "";
    expect(h1).toContain('w:val="2F5496"');
    expect(h1).toContain('<w:sz w:val="32"/>');
    expect(h1).toContain("w:before=\"240\"");
    expect(h1).toContain("<w:keepNext/>");
    const h3 = /<w:style [^>]*w:styleId="Heading3"[\s\S]*?<\/w:style>/.exec(f.styles)?.[0] ?? "";
    expect(h3).toContain('w:val="1F3763"');
    expect(h3).toContain('<w:sz w:val="24"/>');
  });

  it("schreibt fett, kursiv, unterstrichen, Schrift und Größe als Läufe", async () => {
    const f = await files(
      doc(
        p("a", undefined, [{ type: "bold" }, { type: "italic" }, { type: "underline" }]),
        p("b", undefined, [{ type: "textStyle", attrs: { fontFamily: "Arial", fontSize: 14.5 } }]),
      ),
    );
    expect(f.document).toMatch(/<w:b\/>/);
    expect(f.document).toMatch(/<w:i\/>/);
    expect(f.document).toMatch(/<w:u w:val="single"\/>/);
    expect(f.document).toMatch(/w:ascii="Arial"/);
    expect(f.document).toMatch(/<w:sz w:val="29"\/>/);
  });

  it("schreibt Tabstopps mit Art, Stelle und Füllzeichen und den Abstand der Standardtabstopps", async () => {
    const stops = [
      { pos: 1701, type: "left", leader: "none" },
      { pos: 4536, type: "center", leader: "hyphen" },
      { pos: 7000, type: "decimal", leader: "none" },
      { pos: 9026, type: "right", leader: "dot" },
    ];
    const f = await files(doc({ type: "paragraph", attrs: { tabStops: stops }, content: [{ type: "text", text: "A\tB\tC" }] }, p("ohne")));
    const tabs = /<w:tabs>([\s\S]*?)<\/w:tabs>/.exec(f.document)?.[1] ?? "";
    expect(tabs).toContain('<w:tab w:val="left" w:pos="1701"/>');
    expect(tabs).toContain('<w:tab w:val="center" w:pos="4536" w:leader="hyphen"/>');
    expect(tabs).toContain('<w:tab w:val="decimal" w:pos="7000"/>');
    expect(tabs).toContain('<w:tab w:val="right" w:pos="9026" w:leader="dot"/>');
    // Die Tabulatoren im Text sind eigene Elemente; der zweite Absatz hat keine Tabstopps
    expect(f.document.match(/<w:tabs>/g)).toHaveLength(1);
    expect(f.document.match(/<w:r>(?:<w:rPr>[\s\S]*?<\/w:rPr>)?<w:tab\/>/g) ?? f.document.match(/<w:tab\/>/g)).toHaveLength(2);
    expect(f.settings).toContain('<w:defaultTabStop w:val="720"/>');
  });

  it("schreibt den Abstand der Standardtabstopps der Seite", async () => {
    const f = await files(doc(p("x")), { ...DEFAULT_PAGE_SETUP, defaultTab: 708 });
    expect(f.settings).toContain('<w:defaultTabStop w:val="708"/>');
  });

  it("richtet Absätze aus, Blocksatz heißt in Word 'both'", async () => {
    const f = await files(doc(p("l", { textAlign: "center" }), p("r", { textAlign: "right" }), p("j", { textAlign: "justify" }), p("n", { textAlign: null })));
    expect(f.document).toContain('<w:jc w:val="center"/>');
    expect(f.document).toContain('<w:jc w:val="right"/>');
    expect(f.document).toContain('<w:jc w:val="both"/>');
    expect(f.document.match(/<w:jc /g)).toHaveLength(3);
  });

  it("gibt der Absatzmarke die Größe eines einheitlich formatierten Absatzes", async () => {
    const small = [{ type: "textStyle", attrs: { fontFamily: null, fontSize: 8 } }];
    const f = await files(doc(p("klein", undefined, small), { type: "paragraph", content: [{ type: "text", text: "a", marks: small }, { type: "text", text: "b" }] }));
    const paragraphs = f.document.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? [];
    expect(paragraphs[0]).toMatch(/<w:pPr>[\s\S]*<w:rPr>[\s\S]*<w:sz w:val="16"\/>[\s\S]*<\/w:rPr>[\s\S]*<\/w:pPr>/);
    // gemischter Absatz: Marke bleibt beim Standard
    expect(paragraphs[1]).not.toMatch(/<w:pPr>[\s\S]*<w:sz w:val="16"\/>[\s\S]*<\/w:pPr>/);
  });

  it("schreibt Zeilenumbrüche und leere Absätze", async () => {
    const f = await files(doc({ type: "paragraph", content: [{ type: "text", text: "eins" }, { type: "hardBreak" }, { type: "text", text: "zwei" }] }, { type: "paragraph" }));
    expect(f.document).toContain("<w:br/>");
    expect((f.document.match(/<w:p(?=[ >/])/g) ?? []).length).toBe(2);
  });

  it("verwirft Zeichen, die XML nicht kennt, und behält Umlaute, € und Leerzeichen", async () => {
    const f = await files(doc(p("Grüße \u0001 an € ")));
    expect(f.document).toContain("Grüße  an € ");
    expect(f.document).toContain('xml:space="preserve"');
  });

  it("schreibt ein Dokument ohne Absätze mit einem leeren Absatz", async () => {
    const f = await files({ type: "doc", content: [] });
    expect(f.document).toMatch(/<w:p\/>|<w:p>/);
  });

  it("weigert sich, Inhalt still wegzulassen, den es nicht kennt", async () => {
    await expect(buildDocx(doc({ type: "blockquote" }), DEFAULT_PAGE_SETUP)).rejects.toThrow(/blockquote/);
    await expect(buildDocx(doc(p("x", undefined, [{ type: "blink" }])), DEFAULT_PAGE_SETUP)).rejects.toThrow(/blink/);
  });

  describe("Listen", () => {
    const item = (text: string, ...nested: JSONContent[]): JSONContent => ({ type: "listItem", content: [p(text), ...nested] });
    const ul = (...items: JSONContent[]): JSONContent => ({ type: "bulletList", content: items });
    const ol = (...items: JSONContent[]): JSONContent => ({ type: "orderedList", attrs: { start: 1 }, content: items });

    it("macht aus Listen echte Word-Listen in der Listenvorlage mit 1,27 cm Einzug", async () => {
      const f = await files(doc(ul(item("eins"), item("zwei"))));
      expect(f.document.match(/<w:pStyle w:val="ListParagraph"\/>/g)).toHaveLength(2);
      expect(f.document.match(/<w:numPr>/g)).toHaveLength(2);
      const level0 = /<w:lvl w:ilvl="0"[\s\S]*?<\/w:lvl>/.exec(ownAbstractNums(f.numbering)[0])?.[0] ?? "";
      expect(level0).toContain('<w:numFmt w:val="bullet"/>');
      expect(level0).toContain('w:left="720"');
      expect(level0).toContain('w:hanging="360"');
      expect(level0).toContain("Symbol");
      const style = /<w:style [^>]*w:styleId="ListParagraph"[\s\S]*?<\/w:style>/.exec(f.styles)?.[0] ?? "";
      expect(style).toContain("<w:contextualSpacing/>");
    });

    it("verschachtelt: eine Ebene tiefer ist 1,27 cm weiter eingerückt, die Zeichen wechseln wie im Editor", async () => {
      const f = await files(doc(ul(item("a", ul(item("b", ul(item("c"), item("d"))))))));
      expect(f.document).toMatch(/<w:ilvl w:val="1"\/>/);
      expect(f.document).toMatch(/<w:ilvl w:val="2"\/>/);
      const nums = ownAbstractNums(f.numbering);
      expect(nums).toHaveLength(3);
      expect(nums[1]).toMatch(/<w:lvl w:ilvl="1"[\s\S]*?<w:lvlText w:val="o"\/>/);
      expect(nums[2]).toMatch(/<w:lvl w:ilvl="2"[\s\S]*?<w:lvlText w:val="\uF0A7"\/>/);
    });

    it("gibt jeder nummerierten Liste eine eigene Zählung, die wieder bei 1 beginnt", async () => {
      const f = await files(doc(ol(item("a"), item("b")), p("Text"), ol(item("c"))));
      expect(ownAbstractNums(f.numbering)).toHaveLength(2);
      const used = [...f.document.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map((m) => m[1]);
      expect(new Set(used).size).toBe(2);
      expect(f.numbering).toContain('<w:numFmt w:val="decimal"/>');
    });

    it("zählt verschachtelte nummerierte Listen mit a., i. wie der Editor", async () => {
      const f = await files(doc(ol(item("a", ol(item("b", ol(item("c"))))))));
      expect(f.numbering).toContain('<w:numFmt w:val="lowerLetter"/>');
      expect(f.numbering).toContain('<w:numFmt w:val="lowerRoman"/>');
    });

    it("hängt weitere Absätze eines Eintrags eingerückt und ohne Zeichen an", async () => {
      const f = await files(doc(ul({ type: "listItem", content: [p("erster"), p("zweiter")] })));
      const paragraphs = f.document.match(/<w:p>[\s\S]*?<\/w:p>/g) ?? [];
      expect(paragraphs[0]).toContain("<w:numPr>");
      expect(paragraphs[1]).not.toContain("<w:numPr>");
      expect(paragraphs[1]).toContain('w:left="720"');
    });

    it("beginnt eine Nummerierung bei der gespeicherten Startzahl", async () => {
      const f = await files(doc({ type: "orderedList", attrs: { start: 5 }, content: [item("fünf")] }));
      expect(f.numbering).toMatch(/<w:lvl w:ilvl="0"[\s\S]*?<w:start w:val="5"\/>/);
    });
  });

  describe("Tabellen", () => {
    const cell = (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: "tableCell", attrs: { colwidth: [312], ...attrs }, content: [p(text)] });
    const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
    const table = (...rows: JSONContent[]): JSONContent => ({ type: "table", content: rows });

    it("schreibt Raster, Breiten in Twips, Rahmen und Zeilen, die nicht über Seiten reißen", async () => {
      const f = await files(doc(table(row(cell("a"), cell("b")), row(cell("c"), cell("d"))), p("danach")));
      expect(f.document).toContain('<w:tblGrid><w:gridCol w:w="4680"/><w:gridCol w:w="4680"/></w:tblGrid>');
      expect(f.document).toContain('<w:tblW w:type="dxa" w:w="9360"/>');
      expect(f.document).toContain('<w:tblLayout w:type="fixed"/>');
      expect(f.document).toMatch(/<w:tblBorders>[\s\S]*<w:insideV w:val="single" w:color="auto" w:sz="4"/);
      expect((f.document.match(/<w:cantSplit\/>/g) ?? []).length).toBe(2);
      expect(f.document).toMatch(/<w:tblCellMar>[\s\S]*w:left[\s\S]*108/);
    });

    it("gibt Zellenabsätzen einfachen Zeilenabstand ohne Abstand danach", async () => {
      const f = await files(doc(table(row(cell("a")))));
      const inCell = /<w:tc>[\s\S]*?<\/w:tc>/.exec(f.document)?.[0] ?? "";
      expect(inCell).toMatch(/w:after="0"/);
      expect(inCell).toMatch(/w:line="240"/);
    });

    it("verbindet Zellen waagerecht und senkrecht", async () => {
      const f = await files(
        doc(table(row(cell("a", { colspan: 2, colwidth: [312, 312] }), cell("b", { rowspan: 2, colwidth: [156] })), row(cell("c", { colwidth: [312] }), cell("d", { colwidth: [312] })))),
      );
      expect(f.document).toContain('<w:gridSpan w:val="2"/>');
      expect(f.document).toContain('<w:vMerge w:val="restart"/>');
      expect(f.document).toMatch(/<w:vMerge\/>|<w:vMerge w:val="continue"\/>/);
    });

    it("füllt Zellen mit der gewählten Farbe", async () => {
      const f = await files(doc(table(row(cell("a", { background: "D9D9D9" })))));
      expect(f.document).toMatch(/<w:shd[^>]*w:fill="D9D9D9"/);
    });

    it("hängt hinter eine Tabelle am Ende des Textes einen Absatz an, den Word verlangt", async () => {
      const f = await files(doc(table(row(cell("a")))));
      expect(f.document).toMatch(/<\/w:tbl><w:p[ >\/]/);
    });

    it("trennt zwei Tabellen hintereinander durch einen Absatz", async () => {
      const f = await files(doc(table(row(cell("a"))), table(row(cell("b")))));
      expect(f.document).toMatch(/<\/w:tbl><w:p[ >\/][\s\S]*?<w:tbl>/);
    });

    it("lässt Spalten ohne Breite den Rest der Textbreite teilen", async () => {
      const f = await files(doc(table(row({ type: "tableCell", content: [p("a")] }, { type: "tableCell", content: [p("b")] }))));
      // A4 mit 2,54 cm Rand: 9026 Twips Textbreite
      expect(f.document).toContain('<w:gridCol w:w="4513"/><w:gridCol w:w="4513"/>');
    });
  });

  describe("Bilder", () => {
    // 1 × 1 Pixel, PNG
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
    const image = (attrs: Record<string, unknown> = {}): JSONContent => ({ type: "image", attrs: { src: PNG, alt: "Logo", width: 200, height: 100, ...attrs } });

    it("legt das Bild in die Datei und gibt ihm die Größe in EMU (1 px = 9525 EMU)", async () => {
      const f = await files(doc(p("a"), image(), p("b")));
      expect(Object.keys(f.zip.files).some((n) => n.startsWith("word/media/"))).toBe(true);
      expect(f.document).toContain('<wp:extent cx="1905000" cy="952500"/>');
      expect(f.document).toContain('descr="Logo"');
    });

    it("setzt das Bild in einen eigenen Absatz mit einfachem Zeilenabstand und der gewählten Ausrichtung", async () => {
      const f = await files(doc(image({ textAlign: "center" })));
      const para = /<w:p>[\s\S]*?<\/w:p>/.exec(f.document)?.[0] ?? "";
      expect(para).toContain('<w:jc w:val="center"/>');
      expect(para).toMatch(/w:line="240"/);
      expect(para).toContain("<w:drawing>");
    });

    it("lehnt Formate ab, die Word nicht kennt, statt das Bild wegzulassen", async () => {
      await expect(buildDocx(doc(image({ src: "data:image/webp;base64,AAAA" })), DEFAULT_PAGE_SETUP)).rejects.toThrow(/Format/);
      await expect(buildDocx(doc(image({ src: null })), DEFAULT_PAGE_SETUP)).rejects.toThrow(/Bilddaten/);
      await expect(buildDocx(doc(image({ width: 0 })), DEFAULT_PAGE_SETUP)).rejects.toThrow(/Größe/);
    });
  });

  describe("Kopf- und Fußzeile", () => {
    const withHf = async (headerFooter: HeaderFooter) => {
      const bytes = await buildDocx(doc(p("x")), DEFAULT_PAGE_SETUP, { headerFooter });
      const zip = await JSZip.loadAsync(bytes);
      const names = Object.keys(zip.files);
      const read = async (re: RegExp) => {
        const name = names.find((n) => re.test(n));
        return name ? await zip.file(name)!.async("string") : "";
      };
      return { names, header: await read(/word\/header\d*\.xml$/), footer: await read(/word\/footer\d*\.xml$/), document: await read(/word\/document\.xml$/), styles: await read(/word\/styles\.xml$/) };
    };
    const footer: PartContent = zones({ center: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Seite " }, { type: "pageNumber" }, { type: "text", text: " von " }, { type: "pageCount" }] }] } });

    it("schreibt ohne Kopf- und Fußzeile keine Teile", async () => {
      const r = await withHf({ header: null, footer: null });
      expect(r.header).toBe("");
      expect(r.footer).toBe("");
    });

    it("schreibt Seitenzahl und Seitenanzahl als Felder und die Vorlage Footer", async () => {
      const r = await withHf({ header: null, footer });
      expect(r.footer).toContain("PAGE");
      expect(r.footer).toContain("NUMPAGES");
      expect(r.footer).toContain('<w:pStyle w:val="Footer"/>');
      // Mitte: ein Tabulator davor; Tabulatoren in der Mitte und am rechten Rand
      expect(r.footer).toMatch(/<w:tab\/>[\s\S]*Seite /);
      expect(r.footer).toContain('w:val="center"');
      expect(r.footer).toContain('w:val="right"');
      expect(r.footer).toContain("Seite ");
      expect(r.document).toMatch(/<w:footerReference[^>]*w:type="default"/);
      expect(r.styles).toMatch(/w:styleId="Footer"[\s\S]*?w:after="0"/);
    });

    it("lässt eine Zeile ohne Text und Felder weg", async () => {
      const r = await withHf({ header: zones({ left: { type: "doc", content: [{ type: "paragraph" }] } }), footer: null });
      expect(r.header).toBe("");
    });

    it("setzt links, Mitte und rechts durch Tabulatoren auseinander", async () => {
      const t = (s: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: s }] }] });
      const r = await withHf({ header: zones({ left: t("L"), right: t("R") }), footer: null });
      // L, Tabulator (Mitte, leer), Tabulator (rechts), R
      expect(r.header.replace(/<w:tab\/>/g, "|").replace(/<[^>]+>/g, "")).toBe("L||R");
      const only = await withHf({ header: zones({ right: t("R") }), footer: null });
      expect(only.header.replace(/<w:tab\/>/g, "|").replace(/<[^>]+>/g, "")).toBe("||R");
    });

    it("hält Kopf- und Fußzeile 1,27 cm vom Rand", async () => {
      const r = await withHf({ header: footer, footer });
      expect(r.document).toMatch(/w:header="720"[^>]*w:footer="720"|w:footer="720"[^>]*w:header="720"/);
    });
  });

  it("schreibt die Textfarbe an den Text und, wenn einheitlich, an die Absatzmarke", async () => {
    const color = (value: string) => [{ type: "textStyle", attrs: { color: value } }];
    const zip = await JSZip.loadAsync(await buildDocx(doc(p("rot", undefined, color("C00000")), p("schwarz", undefined, color("auto")), p("ohne", undefined, color("unsinn"))), DEFAULT_PAGE_SETUP));
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml.match(/<w:color w:val="C00000"\/>/g)).toHaveLength(2);
    expect(xml.match(/<w:color w:val="auto"\/>/g)).toHaveLength(2);
    expect(xml).not.toContain("unsinn");
  });

  describe("Formatvorlagen", () => {
    const withStyles = async (styles: DocStyles, content: JSONContent = doc(p("x"))) => {
      const zip = await JSZip.loadAsync(await buildDocx(content, DEFAULT_PAGE_SETUP, { styles }));
      return { styles: (await zip.file("word/styles.xml")?.async("string")) ?? "", document: (await zip.file("word/document.xml")?.async("string")) ?? "" };
    };
    const style = (xml: string, id: string) => new RegExp(`<w:style [^>]*w:styleId="${id}"[\\s\\S]*?</w:style>`).exec(xml)?.[0] ?? "";

    it("schreibt Schrift, Größe, Auszeichnung und Farbe einer geänderten Überschrift", async () => {
      const r = await withStyles({ ...DEFAULT_STYLES, h1: { ...DEFAULT_STYLES.h1, fontFamily: "Arial", fontSize: 22, bold: true, italic: true, underline: true, color: "C00000" } });
      const h1 = style(r.styles, "Heading1");
      expect(h1).toContain('w:ascii="Arial"');
      expect(h1).toContain('<w:sz w:val="44"/>');
      expect(h1).toContain('<w:color w:val="C00000"/>');
      expect(h1).toMatch(/<w:b\/>/);
      expect(h1).toMatch(/<w:i\/>/);
      expect(h1).toContain("<w:u ");
    });

    it("schreibt Einzüge, Abstände und Zeilenabstand der Vorlagen", async () => {
      const r = await withStyles({
        ...DEFAULT_STYLES,
        paragraph: { ...DEFAULT_STYLES.paragraph, indentLeft: 284, firstLine: 567, spaceBefore: 40, spaceAfter: 120, lineSpacing: 276 },
        h1: { ...DEFAULT_STYLES.h1, indentLeft: 567, indentRight: 284, firstLine: -283, spaceBefore: 120, spaceAfter: 60, lineSpacing: 360 },
      });
      const defaults = /<w:docDefaults>[\s\S]*?<\/w:docDefaults>/.exec(r.styles)?.[0] ?? "";
      expect(defaults).toMatch(/<w:spacing [^>]*w:before="40"/);
      expect(defaults).toMatch(/<w:spacing [^>]*w:after="120"/);
      expect(defaults).toMatch(/<w:spacing [^>]*w:line="276"/);
      expect(defaults).toMatch(/<w:ind [^>]*w:left="284"/);
      expect(defaults).toMatch(/<w:ind [^>]*w:firstLine="567"/);
      const h1 = style(r.styles, "Heading1");
      expect(h1).toMatch(/<w:ind [^>]*w:left="567"/);
      expect(h1).toMatch(/<w:ind [^>]*w:right="284"/);
      expect(h1).toMatch(/<w:ind [^>]*w:hanging="283"/);
      expect(h1).not.toContain("w:firstLine");
      expect(h1).toMatch(/<w:spacing [^>]*w:before="120"/);
      expect(h1).toMatch(/<w:spacing [^>]*w:after="60"/);
      expect(h1).toMatch(/<w:spacing [^>]*w:line="360"/);
    });

    it("schreibt die Nummerierung der Überschriften als Mehrstufige Liste, die mit den Vorlagen verknüpft ist", async () => {
      const zip = await JSZip.loadAsync(
        await buildDocx(doc(p("x")), DEFAULT_PAGE_SETUP, {
          styles: {
            ...DEFAULT_STYLES,
            h1: { ...DEFAULT_STYLES.h1, numbering: { format: "decimal", text: "%1", start: 1, follow: "tab" }, indentLeft: 432, firstLine: -432 },
            h2: { ...DEFAULT_STYLES.h2, numbering: { format: "upperRoman", text: "%1.%2", start: 1, follow: "space" }, indentLeft: 576, firstLine: -576 },
          },
        }),
      );
      const numbering = (await zip.file("word/numbering.xml")?.async("string")) ?? "";
      const styles = (await zip.file("word/styles.xml")?.async("string")) ?? "";
      expect(numbering).toMatch(/<w:lvl w:ilvl="0"[^>]*>[\s\S]*?<w:numFmt w:val="decimal"\/><w:pStyle w:val="Heading1"\/><w:suff w:val="tab"\/><w:lvlText w:val="%1"\/>/);
      expect(numbering).toMatch(/<w:lvl w:ilvl="1"[^>]*>[\s\S]*?<w:numFmt w:val="upperRoman"\/><w:pStyle w:val="Heading2"\/><w:suff w:val="space"\/><w:lvlText w:val="%1.%2"\/>/);
      expect(numbering).toContain('<w:ind w:left="432" w:right="0" w:hanging="432"/>');
      const h1 = style(styles, "Heading1");
      expect(h1).toMatch(/<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="\d+"\/><\/w:numPr>/);
      expect(style(styles, "Heading2")).toMatch(/<w:ilvl w:val="1"\/>/);
      // Überschrift 3 ist nicht nummeriert, der Titel des Verzeichnisses auch nicht
      expect(style(styles, "Heading3")).not.toContain("<w:numPr>");
      expect(style(styles, "TOCHeading")).toMatch(/<w:numId w:val="0"\/>/);
    });

    it("schreibt ohne Nummerierung keine Liste für die Überschriften", async () => {
      const zip = await JSZip.loadAsync(await buildDocx(doc(p("x")), DEFAULT_PAGE_SETUP, { styles: DEFAULT_STYLES }));
      expect((await zip.file("word/numbering.xml")?.async("string")) ?? "").not.toContain("Heading1");
    });

    it("schreibt die geänderte Standardvorlage als Dokumentvorgabe", async () => {
      const r = await withStyles({ ...DEFAULT_STYLES, paragraph: { ...DEFAULT_STYLES.paragraph, fontFamily: "Times New Roman", fontSize: 12, color: "333333" } });
      expect(r.styles).toMatch(/<w:docDefaults>[\s\S]*w:ascii="Times New Roman"[\s\S]*<w:color w:val="333333"\/>[\s\S]*<w:sz w:val="24"\/>/);
    });

    it("ändert ohne Eingriff nichts an der Standardvorlage (keine Farbe, nicht fett)", async () => {
      const r = await withStyles(DEFAULT_STYLES);
      const defaults = /<w:docDefaults>[\s\S]*?<\/w:docDefaults>/.exec(r.styles)?.[0] ?? "";
      expect(defaults).not.toContain("<w:color");
      expect(defaults).not.toMatch(/<w:b[ /]/);
    });

    it("schreibt ausdrücklich abgeschaltetes Fett als Lauf-Eigenschaft", async () => {
      const off = [{ type: "textStyle", attrs: { fontFamily: null, fontSize: null, boldOff: true } }];
      const r = await withStyles({ ...DEFAULT_STYLES, h1: { ...DEFAULT_STYLES.h1, bold: true } }, doc({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Titel", marks: off }] }));
      expect(r.document).toMatch(/<w:b w:val="(false|0)"\/>/);
    });
  });

  it("schreibt Seitenumbruch davor", async () => {
    const f = await files(doc(p("eins"), p("zwei", { pageBreakBefore: true }), { type: "heading", attrs: { level: 1, pageBreakBefore: true }, content: [{ type: "text", text: "drei" }] }));
    expect(f.document.match(/<w:pageBreakBefore\/>/g)).toHaveLength(2);
    expect(f.document).toMatch(/<w:pStyle w:val="Heading1"\/><w:pageBreakBefore\/>|<w:pageBreakBefore\/><w:pStyle w:val="Heading1"\/>|<w:pageBreakBefore\/>[\s\S]*?drei/);
  });

  describe("Inhaltsverzeichnis", () => {
    const h = (level: number, text: string): JSONContent => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
    const entry = (level: number, text: string, page: number | null, index: number): JSONContent => ({ type: "tocEntry", attrs: { level, page, index }, content: [{ type: "text", text }] });
    const toc = (...entries: JSONContent[]): JSONContent => ({ type: "tableOfContents", content: [{ type: "tocTitle", content: [{ type: "text", text: "Inhaltsverzeichnis" }] }, ...entries] });
    const content = doc(p("Deckblatt"), toc(entry(1, "Einleitung", 2, 0), entry(2, "Unterpunkt", 2, 1)), h(1, "Einleitung"), p("Text"), h(2, "Unterpunkt"));

    it("schreibt das Feld TOC mit den Einträgen, Seitenzahlen und Verweisen", async () => {
      const f = await files(content);
      expect(f.document).toContain("TOC \\h \\o &quot;1-3&quot; \\u \\z");
      expect(f.document).toContain('w:fldCharType="begin"');
      expect(f.document).toContain('w:fldCharType="end"');
      expect(f.document).toContain('<w:pStyle w:val="TOCHeading"/>');
      expect(f.document).toContain('<w:pStyle w:val="TOC1"/>');
      expect(f.document).toContain('<w:pStyle w:val="TOC2"/>');
      expect(f.document).toMatch(/<w:hyperlink [^>]*w:anchor="_Toc200000001"/);
      expect(f.document).toMatch(/<w:hyperlink [^>]*w:anchor="_Toc200000002"/);
      // Der rechte Tabulator mit Punkten liegt am rechten Rand des Textes (9026 Twips bei A4 und 2,54 cm Rand)
      expect(f.document).toMatch(/<w:tab w:val="right" w:pos="9026" w:leader="dot"\/>/);
    });

    it("macht jede Überschrift zum Lesezeichen, auf das die Einträge zeigen", async () => {
      const f = await files(content);
      expect(f.document).toMatch(/<w:bookmarkStart w:name="_Toc200000001" w:id="\d+"\/>/);
      expect(f.document).toMatch(/<w:bookmarkStart w:name="_Toc200000002" w:id="\d+"\/>/);
    });

    it("kennt die Vorlagen Verzeichnis 1 bis 3 und die Überschrift des Verzeichnisses", async () => {
      const f = await files(content);
      for (const id of ["TOC1", "TOC2", "TOC3", "TOCHeading"]) expect(f.styles).toContain(`w:styleId="${id}"`);
      expect(f.styles).toMatch(/w:styleId="TOC2"[\s\S]*?<w:ind w:left="220"/);
    });

    it("schreibt kein Lesezeichen und kein Feld ohne Inhaltsverzeichnis", async () => {
      const f = await files(doc(h(1, "Eins")));
      expect(f.document).not.toContain("_Toc");
      expect(f.document).not.toContain("TOC");
    });

    it("schreibt einen Hinweis, wenn es keine Überschriften gibt", async () => {
      const empty: JSONContent = { type: "tableOfContents", content: [{ type: "tocTitle", content: [{ type: "text", text: "Inhaltsverzeichnis" }] }, { type: "tocEntry", attrs: { level: 0, page: null, index: 0 }, content: [{ type: "text", text: "Es wurden keine Einträge für das Inhaltsverzeichnis gefunden." }] }] };
      const f = await files(doc(empty, p("x")));
      expect(f.document).toContain("Es wurden keine Einträge");
      expect(f.document).toContain("TOC");
    });
  });

  it("schreibt die Dokumenteigenschaften", async () => {
    const f = await files(doc(p("x")));
    const core = (await f.zip.file("docProps/core.xml")?.async("string")) ?? "";
    expect(core).toContain("<dc:title>Test</dc:title>");
    expect(core).toContain("Schreiber");
  });

  it("schreibt den Kompatibilitätsmodus von Word 2013 und neuer", async () => {
    const f = await files(doc(p("x")));
    expect(f.settings).toMatch(/w:val="15" w:name="compatibilityMode"/);
  });
});
