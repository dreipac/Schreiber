import type { DocStyles, StyleId } from "./styles";

/**
 * Nummerierung der Überschriften (Formatvorlagen Überschrift 1 bis 3), wie die "Mehrstufige Liste" in Word, die mit den
 * Überschriften verknüpft ist: Überschrift 1 zählt "1", Überschrift 2 "1.1", Überschrift 3 "1.1.1". Jede Vorlage legt fest,
 * wie ihre Nummer aussieht (Zahlenart, Text mit Platzhaltern `%1` bis `%3`, Startwert, was auf die Nummer folgt). Die Lage der
 * Nummer und des Textes ergibt sich aus Einzug und erster Zeile der Vorlage (hängender Einzug: die Nummer steht links, der
 * Text beginnt an der Textposition), genau wie bei einer Ebene der Mehrstufigen Liste.
 *
 * Im Editor zählen CSS-Zähler und eine ::before-Marke (editor.css); die Zahlen im Inhaltsverzeichnis und im Export rechnet
 * `headingLabels` aus. Beide folgen denselben Regeln: Eine Überschrift erhöht den Zähler ihrer Ebene und setzt die
 * Zähler der tieferen Ebenen zurück.
 */
export type NumFormat = "decimal" | "lowerLetter" | "upperLetter" | "lowerRoman" | "upperRoman";

/** Was auf die Nummer folgt: bis zur Textposition (Tabulator), ein Leerzeichen oder nichts */
export type NumFollow = "tab" | "space" | "none";

export interface NumberingDef {
  format: NumFormat;
  /** Text der Nummer; `%1` bis `%3` stehen für den Zähler der Ebene (z. B. "%1.%2" für "2.3") */
  text: string;
  /** Wert der ersten Nummer */
  start: number;
  follow: NumFollow;
}

export const NUM_FORMATS: NumFormat[] = ["decimal", "lowerLetter", "upperLetter", "lowerRoman", "upperRoman"];
export const NUM_FOLLOWS: NumFollow[] = ["tab", "space", "none"];

export const NUM_FORMAT_LABELS: Record<NumFormat, string> = {
  decimal: "1, 2, 3",
  lowerLetter: "a, b, c",
  upperLetter: "A, B, C",
  lowerRoman: "i, ii, iii",
  upperRoman: "I, II, III",
};

export const NUM_FOLLOW_LABELS: Record<NumFollow, string> = { tab: "Tabulator", space: "Leerzeichen", none: "Nichts" };

export const MAX_NUM_START = 9999;
export const MAX_NUM_TEXT = 40;

/** Die Ebene (1 bis 3) einer Überschriften-Vorlage; für Standard gibt es keine */
export const levelOfStyle = (id: StyleId): number | null => (id === "h1" ? 1 : id === "h2" ? 2 : id === "h3" ? 3 : null);

/** Der Text der Nummer, den Word für diese Ebene vorschlägt: "%1", "%1.%2", "%1.%2.%3" */
export const defaultNumberText = (level: number) => Array.from({ length: level }, (_, i) => `%${i + 1}`).join(".");

/** Einzug, den Word für die verknüpfte Mehrstufige Liste setzt (Twips): Nummer links, Text bei 0,76/1,02/1,27 cm */
export const DEFAULT_NUMBER_HANGING = { 1: 432, 2: 576, 3: 720 } as const;

export const defaultNumbering = (level: number): NumberingDef => ({ format: "decimal", text: defaultNumberText(level), start: 1, follow: "tab" });

/** Römische Zahl in Großbuchstaben (ab 4000 gibt Word Ziffern aus) */
function roman(n: number): string {
  if (n <= 0 || n >= 4000) return String(n);
  const table: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let rest = n;
  let out = "";
  for (const [v, s] of table) while (rest >= v) (out += s), (rest -= v);
  return out;
}

/** a, b, … z, aa, ab, … (wie Word und CSS "alphabetic") */
function letters(n: number): string {
  if (n <= 0) return String(n);
  let out = "";
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) out = String.fromCharCode(97 + ((k - 1) % 26)) + out;
  return out;
}

export function formatNumber(format: NumFormat, n: number): string {
  switch (format) {
    case "lowerLetter":
      return letters(n);
    case "upperLetter":
      return letters(n).toUpperCase();
    case "lowerRoman":
      return roman(n).toLowerCase();
    case "upperRoman":
      return roman(n);
    default:
      return String(n);
  }
}

const HEADINGS: StyleId[] = ["h1", "h2", "h3"];

/** Die Nummer, wie sie bei der ersten Überschrift dieser Ebene aussähe (für Vorschauen); null ohne Nummerierung */
export function sampleLabel(id: StyleId, styles: DocStyles): string | null {
  const level = levelOfStyle(id);
  const def = level ? styles[id].numbering : null;
  if (!level || !def) return null;
  return def.text.replace(/%([1-3])/g, (_all, k: string) => {
    const at = Number(k);
    if (at > level) return "";
    const own = styles[HEADINGS[at - 1]].numbering;
    return formatNumber(own?.format ?? "decimal", at === level ? def.start : (own?.start ?? 1));
  });
}

/**
 * Die Nummern der Überschriften in Lesereihenfolge. `levels` sind die Ebenen (1 bis 3) der Überschriften; das Ergebnis
 * hat je Überschrift den Text der Nummer ("2.3") oder null, wenn ihre Vorlage nicht nummeriert.
 */
export function headingLabels(levels: number[], styles: DocStyles): (string | null)[] {
  const counter = [0, 0, 0];
  const reset = (from: number) => {
    for (let j = from; j < 3; j++) counter[j] = (styles[HEADINGS[j]].numbering?.start ?? 1) - 1;
  };
  reset(0);
  return levels.map((level) => {
    const def = styles[HEADINGS[level - 1]]?.numbering;
    if (!def) return null;
    counter[level - 1] += 1;
    reset(level);
    return def.text.replace(/%([1-3])/g, (_all, k: string) => {
      const at = Number(k);
      if (at > level) return "";
      return formatNumber(styles[HEADINGS[at - 1]].numbering?.format ?? "decimal", counter[at - 1]);
    });
  });
}

const CSS_COUNTER_STYLE: Record<NumFormat, string> = {
  decimal: "decimal",
  lowerLetter: "lower-alpha",
  upperLetter: "upper-alpha",
  lowerRoman: "lower-roman",
  upperRoman: "upper-roman",
};

/** Ein Text als CSS-Zeichenkette in Anführungszeichen */
const cssString = (s: string) => `"${s.replace(/[\\"]/g, "\\$&").replace(/\n/g, " ")}"`;

/** Der Wert von CSS `content` für die Nummer: der Text mit `counter()` an Stelle der Platzhalter */
function cssNumberContent(def: NumberingDef, level: number, styles: DocStyles): string {
  const parts: string[] = [];
  let last = 0;
  const text = def.text + (def.follow === "space" ? " " : "");
  for (const m of text.matchAll(/%([1-3])/g)) {
    if (m.index! > last) parts.push(cssString(text.slice(last, m.index)));
    const at = Number(m[1]);
    if (at <= level) parts.push(`counter(hn${at}, ${CSS_COUNTER_STYLE[styles[HEADINGS[at - 1]].numbering?.format ?? "decimal"]})`);
    last = m.index! + m[0].length;
  }
  if (last < text.length) parts.push(cssString(text.slice(last)));
  return parts.length ? parts.join(" ") : '""';
}

/**
 * CSS-Variablen für die Nummerierung (siehe editor.css): `--st-hN-numtext` (Inhalt der Marke), `--st-hN-numinc` (1, wenn die
 * Vorlage zählt), `--st-hN-numreset` (Zähler, die diese Überschrift zurücksetzt), `--st-hN-numw` (Breite der Marke bis zur
 * Textposition) und `--hn-init` (Anfangswerte der Zähler am Dokument).
 */
export function numberingCssVars(styles: DocStyles): Record<string, string> {
  const vars: Record<string, string> = {};
  const startOf = (j: number) => (styles[HEADINGS[j]].numbering?.start ?? 1) - 1;
  vars["--hn-init"] = HEADINGS.map((_, j) => `hn${j + 1} ${startOf(j)}`).join(" ");
  HEADINGS.forEach((id, i) => {
    const level = i + 1;
    const def = styles[id].numbering;
    const k = `--st-h${level}`;
    vars[`${k}-numtext`] = def ? cssNumberContent(def, level, styles) : "none";
    vars[`${k}-numinc`] = def ? "1" : "0";
    vars[`${k}-numreset`] = def && level < 3 ? HEADINGS.slice(level).map((_, j) => `hn${level + j + 1} ${startOf(level + j)}`).join(" ") : "none";
    // Hängender Einzug mit Tabulator: Die Nummer steht außerhalb des Textes (absolut positioniert, links vom Text), der Text
    // beginnt am Einzug. So steht der Cursor einer leeren Überschrift an der Textposition und nicht links der Nummer.
    const hanging = -styles[id].firstLine / 20;
    const outside = def?.follow === "tab" && hanging > 0;
    vars[`${k}-numpos`] = outside ? "absolute" : "static";
    vars[`${k}-numleft`] = `${-hanging}pt`;
    // In einer leeren Überschrift steht die Nummer immer links vom Cursor: ohne Text hat sie keinen Platz im Fluss, denn WebKit
    // setzt den Cursor einer leeren Zeile vor eine eingefügte Nummer (außen stehende Nummern haben dieses Problem nicht)
    vars[`${k}-numeleft`] = outside ? `${-hanging}pt` : "auto";
    // Der Cursor steht am Anfang der Zeile, also um den Einzug der ersten Zeile versetzt: die Nummer endet dort
    vars[`${k}-numeright`] = outside ? "auto" : `calc(100% - ${styles[id].firstLine / 20}pt)`;
    if (outside) vars[`${k}-ti`] = "0pt";
    // Sonst bis zum nächsten Tabulatorschritt (36 pt) oder gar nicht
    vars[`${k}-numw`] = def?.follow === "tab" && !outside ? "36pt" : "0pt";
  });
  return vars;
}
