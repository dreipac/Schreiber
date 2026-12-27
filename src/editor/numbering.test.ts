import { describe, expect, it } from "vitest";
import { DEFAULT_STYLES, checkStyles, type DocStyles } from "./styles";
import { defaultNumbering, formatNumber, headingLabels, numberingCssVars } from "./numbering";

const numbered = (): DocStyles => ({
  ...DEFAULT_STYLES,
  h1: { ...DEFAULT_STYLES.h1, numbering: defaultNumbering(1) },
  h2: { ...DEFAULT_STYLES.h2, numbering: defaultNumbering(2) },
  h3: { ...DEFAULT_STYLES.h3, numbering: defaultNumbering(3) },
});

describe("Nummerierung der Überschriften", () => {
  it("zählt mehrstufig und setzt tiefere Ebenen zurück", () => {
    expect(headingLabels([1, 2, 2, 3, 1, 2, 3, 3, 2], numbered())).toEqual(["1", "1.1", "1.2", "1.2.1", "2", "2.1", "2.1.1", "2.1.2", "2.2"]);
  });

  it("gibt ohne Nummerierung nichts aus", () => {
    expect(headingLabels([1, 2], DEFAULT_STYLES)).toEqual([null, null]);
  });

  it("kennt Startwert, Zählart und eigene Texte", () => {
    const styles = numbered();
    styles.h1 = { ...styles.h1, numbering: { format: "upperRoman", text: "Teil %1:", start: 3, follow: "space" } };
    styles.h2 = { ...styles.h2, numbering: { format: "lowerLetter", text: "%2)", start: 1, follow: "tab" } };
    expect(headingLabels([1, 2, 2, 1, 2], styles)).toEqual(["Teil III:", "a)", "b)", "Teil IV:", "a)"]);
  });

  it("nummeriert nur die Ebenen, deren Vorlage es verlangt", () => {
    const styles = numbered();
    styles.h1 = { ...styles.h1, numbering: null };
    // Eine Überschrift 1 ohne Nummer setzt Überschrift 2 nicht zurück
    expect(headingLabels([1, 2, 1, 2], styles)).toEqual([null, "0.1", null, "0.2"]);
  });

  it("formatiert Zahlen wie Word", () => {
    expect(formatNumber("lowerLetter", 27)).toBe("aa");
    expect(formatNumber("upperLetter", 3)).toBe("C");
    expect(formatNumber("lowerRoman", 9)).toBe("ix");
    expect(formatNumber("upperRoman", 14)).toBe("XIV");
    expect(formatNumber("decimal", 12)).toBe("12");
  });

  it("macht daraus CSS-Zähler", () => {
    const vars = numberingCssVars(numbered());
    expect(vars["--st-h2-numtext"]).toBe('counter(hn1, decimal) "." counter(hn2, decimal)');
    expect(vars["--st-h1-numreset"]).toBe("hn2 0 hn3 0");
    expect(vars["--hn-init"]).toBe("hn1 0 hn2 0 hn3 0");
    expect(numberingCssVars(DEFAULT_STYLES)["--st-h1-numtext"]).toBe("none");
  });

  it("prüft die Nummerierung beim Lesen einer Datei", () => {
    const styles = numbered();
    expect(checkStyles(JSON.parse(JSON.stringify(styles)))).toEqual(styles);
    expect(() => checkStyles({ paragraph: { numbering: defaultNumbering(1) } })).toThrow(/Formatvorlage/);
    expect(() => checkStyles({ h1: { numbering: { format: "kaputt", text: "%1", start: 1, follow: "tab" } } })).toThrow(/Formatvorlage/);
    expect(checkStyles({ h1: {} }).h1.numbering).toBeNull();
  });
});
