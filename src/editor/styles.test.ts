import { describe, expect, it } from "vitest";
import { DEFAULT_STYLES, NAMED_STYLES, STYLE_IDS, STYLE_LABELS, WORD_STYLE_NAMES, checkStyles, isNamedStyle, namedStyleVars, sameStyles, styleCssVars, styleIdOf } from "./styles";

describe("Formatvorlagen der Galerie", () => {
  it("hat die Vorlagen von Word in der Reihenfolge der Galerie", () => {
    expect(STYLE_IDS.map((id) => STYLE_LABELS[id])).toEqual(["Standard", "Kein Leerraum", "Überschrift 1", "Überschrift 2", "Überschrift 3", "Titel", "Untertitel", "Zitat", "Intensives Zitat", "Beschriftung", "Fußnotentext", "Endnotentext"]);
    expect(NAMED_STYLES).toHaveLength(6);
    // Jede hat einen Namen und eine Kennung für Word
    for (const n of NAMED_STYLES) expect(WORD_STYLE_NAMES[n].id && WORD_STYLE_NAMES[n].name).toBeTruthy();
  });

  it("gibt Titel, Untertitel, Zitaten und Beschriftung die Werte von Word", () => {
    expect(DEFAULT_STYLES.title.fontSize).toBe(28);
    expect(DEFAULT_STYLES.noSpacing).toMatchObject({ spaceAfter: 0, lineSpacing: 240 });
    expect(DEFAULT_STYLES.subtitle.color).toBe("5A5A5A");
    expect(DEFAULT_STYLES.quote).toMatchObject({ italic: true, indentLeft: 864, indentRight: 864 });
    expect(DEFAULT_STYLES.caption).toMatchObject({ italic: true, fontSize: 9 });
  });

  it("erkennt die Vorlage eines Absatzes", () => {
    expect(styleIdOf("paragraph")).toBe("paragraph");
    expect(styleIdOf("paragraph", undefined, "title")).toBe("title");
    expect(styleIdOf("paragraph", undefined, "unbekannt")).toBe("paragraph");
    // Überschriften haben ihre Ebene; eine Vorlage am Absatz gilt dort nicht
    expect(styleIdOf("heading", 2, "title")).toBe("h2");
    expect(isNamedStyle("quote")).toBe(true);
    expect(isNamedStyle("h1")).toBe(false);
  });

  it("legt für jede Vorlage CSS-Variablen an, und ein Absatz mit Vorlage biegt die von Standard darauf um", () => {
    const vars = styleCssVars(DEFAULT_STYLES) as Record<string, string>;
    expect(vars["--st-ti-size"]).toBe("28pt");
    expect(vars["--st-ca-italic"]).toBe("italic");
    expect(vars["--st-qu-ind-left"]).toBe("43.2pt");
    const alias = namedStyleVars("title");
    expect(alias).toContain("--st-p-size: var(--st-ti-size)");
    expect(alias).toContain("--st-p-before: var(--st-ti-before)");
  });

  it("liest Dateien ohne die neuen Vorlagen: dann gelten die von Word", () => {
    const styles = checkStyles({ paragraph: { fontSize: 12 }, h1: {} });
    expect(styles.paragraph.fontSize).toBe(12);
    expect(styles.title).toEqual(DEFAULT_STYLES.title);
    expect(styles.caption).toEqual(DEFAULT_STYLES.caption);
    expect(sameStyles(checkStyles(undefined), DEFAULT_STYLES)).toBe(true);
  });

  it("prüft die neuen Vorlagen wie die anderen", () => {
    expect(() => checkStyles({ title: { fontSize: 5000 } })).toThrow(/Titel/);
    expect(checkStyles({ quote: { italic: false, color: "ff0000" } }).quote).toMatchObject({ italic: false, color: "FF0000" });
  });
});
