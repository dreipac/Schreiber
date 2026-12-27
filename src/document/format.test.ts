import { describe, expect, it } from "vitest";
import { EMPTY_HEADER_FOOTER, PAGE_NUMBER_PRESETS } from "../editor/headerFooter";
import { DEFAULT_PAGE_SETUP } from "../editor/page";
import { DEFAULT_STYLES } from "../editor/styles";
import { DocumentFormatError, documentNameOf, parseDocument, serializeDocument } from "./format";

const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Grüße €" }] }] };

describe("Dateiformat", () => {
  it("schreibt und liest dasselbe Dokument", () => {
    const text = serializeDocument({ content: doc, page: DEFAULT_PAGE_SETUP, headerFooter: EMPTY_HEADER_FOOTER, styles: DEFAULT_STYLES });
    expect(parseDocument(text)).toEqual({ content: doc, page: DEFAULT_PAGE_SETUP, headerFooter: EMPTY_HEADER_FOOTER, styles: DEFAULT_STYLES });
  });

  it("schreibt und liest Kopf- und Fußzeile; Dateien ohne sie haben keine", () => {
    const headerFooter = { header: PAGE_NUMBER_PRESETS[3].content, footer: PAGE_NUMBER_PRESETS[2].content };
    expect(parseDocument(serializeDocument({ content: doc, page: DEFAULT_PAGE_SETUP, headerFooter, styles: DEFAULT_STYLES })).headerFooter).toEqual(headerFooter);
    const titlePage = { ...headerFooter, first: { header: null, footer: null } };
    expect(parseDocument(serializeDocument({ content: doc, page: DEFAULT_PAGE_SETUP, headerFooter: titlePage, styles: DEFAULT_STYLES })).headerFooter).toEqual(titlePage);
    const old = JSON.stringify({ format: "schreiber", version: 1, page: DEFAULT_PAGE_SETUP, content: doc });
    expect(parseDocument(old).headerFooter).toEqual(EMPTY_HEADER_FOOTER);
    expect(() => parseDocument(JSON.stringify({ format: "schreiber", version: 1, page: DEFAULT_PAGE_SETUP, content: doc, header: { type: "paragraph" } }))).toThrow(/Kopfzeile/);
  });

  it("liest Kopf- und Fußzeilen der ersten Fassung: die Ausrichtung bestimmt den Platzhalter", () => {
    const legacy = { type: "doc", content: [{ type: "paragraph", attrs: { textAlign: "center" }, content: [{ type: "text", text: "Mitte" }] }, { type: "paragraph", attrs: { textAlign: "right" }, content: [{ type: "text", text: "Rechts" }] }] };
    const file = JSON.stringify({ format: "schreiber", version: 1, page: DEFAULT_PAGE_SETUP, content: doc, footer: legacy });
    const part = parseDocument(file).headerFooter.footer!;
    expect(part.left).toBeNull();
    expect(part.center?.content?.[0].content?.[0].text).toBe("Mitte");
    expect(part.right?.content?.[0].content?.[0].text).toBe("Rechts");
  });

  it("schreibt und liest geänderte Formatvorlagen; Dateien ohne sie haben die von Word", () => {
    const styles = { ...DEFAULT_STYLES, h1: { ...DEFAULT_STYLES.h1, fontFamily: "Arial", fontSize: 20, bold: true, italic: false, underline: false, color: "C00000", indentLeft: 567, firstLine: -283, spaceBefore: 120, spaceAfter: 60, lineSpacing: 276 } };
    expect(parseDocument(serializeDocument({ content: doc, page: DEFAULT_PAGE_SETUP, headerFooter: EMPTY_HEADER_FOOTER, styles })).styles).toEqual(styles);
    const old = JSON.stringify({ format: "schreiber", version: 1, page: DEFAULT_PAGE_SETUP, content: doc });
    expect(parseDocument(old).styles).toEqual(DEFAULT_STYLES);
    // Teilweise Angaben ergänzen die Vorgaben von Word
    const partial = JSON.stringify({ format: "schreiber", version: 1, page: DEFAULT_PAGE_SETUP, content: doc, styles: { h2: { fontSize: 14 } } });
    expect(parseDocument(partial).styles.h2).toEqual({ ...DEFAULT_STYLES.h2, fontSize: 14 });
    for (const bad of [{ h1: { fontFamily: "Comic" } }, { h1: { fontSize: 0 } }, { h1: { color: "red" } }, { h1: { bold: "ja" } }, []]) {
      expect(() => parseDocument(JSON.stringify({ format: "schreiber", version: 1, page: DEFAULT_PAGE_SETUP, content: doc, styles: bad }))).toThrow(/Formatvorlage/);
    }
  });

  it("lehnt fremde und kaputte Dateien mit verständlicher Meldung ab", () => {
    expect(() => parseDocument("{ kaputt")).toThrow(DocumentFormatError);
    expect(() => parseDocument('{"a":1}')).toThrow(/keine Schreiber-Datei/);
    expect(() => parseDocument("[]")).toThrow(/keine Schreiber-Datei/);
    expect(() => parseDocument("null")).toThrow(/keine Schreiber-Datei/);
  });

  it("lehnt neuere Versionen ab", () => {
    const text = JSON.stringify({ format: "schreiber", version: 99, page: DEFAULT_PAGE_SETUP, content: doc });
    expect(() => parseDocument(text)).toThrow(/neueren Version/);
  });

  it("prüft Inhalt und Seiteneinrichtung", () => {
    const base = { format: "schreiber", version: 1, page: DEFAULT_PAGE_SETUP, content: doc };
    expect(() => parseDocument(JSON.stringify({ ...base, content: { type: "paragraph" } }))).toThrow(/Text des Dokuments/);
    expect(() => parseDocument(JSON.stringify({ ...base, page: undefined }))).toThrow(/Seiteneinrichtung/);
    expect(() => parseDocument(JSON.stringify({ ...base, page: { ...DEFAULT_PAGE_SETUP, width: "A4" } }))).toThrow(/ungültig/);
    expect(() => parseDocument(JSON.stringify({ ...base, page: { ...DEFAULT_PAGE_SETUP, marginLeft: 9000, marginRight: 9000 } }))).toThrow(/Platz/);
  });

  it("übernimmt nur bekannte Felder der Seiteneinrichtung", () => {
    const text = JSON.stringify({ format: "schreiber", version: 1, page: { ...DEFAULT_PAGE_SETUP, extra: 1 }, content: doc });
    expect(parseDocument(text).page).toEqual(DEFAULT_PAGE_SETUP);
  });

  it("leitet den Namen aus dem Pfad ab", () => {
    expect(documentNameOf("/home/a/Brief an Anna.schreiber")).toBe("Brief an Anna");
    expect(documentNameOf("C:\\Dokumente\\Angebot.DOCX")).toBe("Angebot");
    expect(documentNameOf("/tmp/.schreiber")).toBe("Unbenanntes Dokument");
  });
});
