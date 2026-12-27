/**
 * Die Schriften des Dokuments. Die Namen sind die der Word-Schriften; gezeichnet werden sie mit freien Schriften
 * gleicher Maße (siehe fonts.css). Ausnahme ist Inter: Sie heißt auch in der .docx so und wird in Word nur gezeichnet,
 * wenn sie dort installiert ist; sonst setzt Word eine andere Schrift ein, und Zeilen und Seiten brechen anders um.
 *
 * `lineFactor` ist die Zeilenhöhe der Schrift bei "einfachem" Zeilenabstand, als Vielfaches der Schriftgröße. Word
 * nimmt dafür Ascent + Descent + Zeilenabstand aus der Schrift selbst; der Browser würde eigene Werte nehmen. Damit
 * Zeilen und damit Seiten wie in Word umbrechen, setzen wir die Höhe ausdrücklich (CSS: --lhf).
 */
export interface DocFont {
  name: string;
  /** Rückfall, falls die Schriftdatei nicht lädt */
  generic: "sans-serif" | "serif" | "monospace";
  lineFactor: number;
  /** Breite eines Leerzeichens als Vielfaches der Schriftgröße (gemessen an den mitgelieferten Schriften) */
  spaceEm: number;
}

export const DOC_FONTS: DocFont[] = [
  { name: "Calibri", generic: "sans-serif", lineFactor: 1.2207, spaceEm: 0.2261 },
  { name: "Arial", generic: "sans-serif", lineFactor: 1.1499, spaceEm: 0.2778 },
  // Keine Word-Schrift: Inter wird mitgeliefert (siehe tokens.css). Maße: Ascent 1984 + Descent 494 bei 2048 Einheiten, Leerzeichen 576.
  { name: "Inter", generic: "sans-serif", lineFactor: 1.21, spaceEm: 0.2813 },
  // Keine Word-Schrift: wird mitgeliefert (siehe fonts.css). Zeilenhöhe 1038 + 222 je 1000 Einheiten (die Schrift verlangt
  // diese "typografischen" Maße); geprüft an den Seitenumbrüchen, die Word in einer Datei mit dieser Schrift gespeichert hat.
  { name: "Eudoxus Sans", generic: "sans-serif", lineFactor: 1.26, spaceEm: 0.17 },
  { name: "Times New Roman", generic: "serif", lineFactor: 1.1499, spaceEm: 0.25 },
  { name: "Cambria", generic: "serif", lineFactor: 1.1719, spaceEm: 0.22 },
  { name: "Courier New", generic: "monospace", lineFactor: 1.1328, spaceEm: 0.6001 },
];

/**
 * Wie weit Word (ab Version 2013) Leerzeichen in Blocksatz zusammenschieben darf, damit ein weiteres Wort in die Zeile
 * passt: bis zu 20 % der Leerzeichenbreite. Das ändert, wo Zeilen umbrechen. LibreOffice rechnet im Kompatibilitätsmodus
 * von Word 15 ebenso (gemessen: größte angenommene Stauchung 19,7 %).
 */
export const SPACE_SHRINK = 0.2;

/** Negativer Wortabstand in em, der im Blocksatz dieselbe Umbruchstelle ergibt (siehe editor.css) */
export const spaceShrinkEm = (font: DocFont) => +(SPACE_SHRINK * font.spaceEm).toFixed(4);

export const DEFAULT_FONT = "Calibri";
export const DEFAULT_SIZE_PT = 11;

/** Die Größen aus dem Auswahlmenü von Word */
export const FONT_SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
export const MIN_SIZE_PT = 1;
export const MAX_SIZE_PT = 400;

const byName = new Map(DOC_FONTS.map((f) => [f.name.toLowerCase(), f]));

/** Findet eine Schrift des Dokuments; Groß- und Kleinschreibung und Anführungszeichen sind egal */
export function findFont(name: string | null | undefined): DocFont | null {
  if (!name) return null;
  const first = name.split(",")[0].trim().replace(/^["']|["']$/g, "");
  return byName.get(first.toLowerCase()) ?? null;
}

/** Wert für CSS `font-family` */
export function fontCss(font: DocFont): string {
  return `"${font.name}", ${font.generic}`;
}

/** Schriftgröße auf halbe Punkte runden (Word kennt nur halbe Punkte) und begrenzen */
export function clampSize(pt: number): number {
  return Math.min(MAX_SIZE_PT, Math.max(MIN_SIZE_PT, Math.round(pt * 2) / 2));
}

/** Nächstgrößere bzw. nächstkleinere Standardgröße, wie bei den Knöpfen "Schrift vergrößern/verkleinern" in Word */
export function stepSize(pt: number, direction: 1 | -1): number {
  const smallest = FONT_SIZES[0];
  const largest = FONT_SIZES[FONT_SIZES.length - 1];
  if (direction === 1) {
    if (pt < smallest) return clampSize(Math.min(smallest, Math.floor(pt) + 1)); // unter 8 pt in 1-pt-Schritten
    if (pt >= largest) return clampSize((Math.floor(pt / 10) + 1) * 10); // über 72 pt in 10er-Schritten
    return FONT_SIZES.find((s) => s > pt) ?? largest;
  }
  if (pt <= smallest) return clampSize(Math.ceil(pt) - 1);
  if (pt > largest) return clampSize(Math.max(largest, (Math.ceil(pt / 10) - 1) * 10));
  return [...FONT_SIZES].reverse().find((s) => s < pt) ?? smallest;
}
