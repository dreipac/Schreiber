import type { CSSProperties } from "react";
import { MAX_NUM_START, MAX_NUM_TEXT, NUM_FOLLOWS, NUM_FORMATS, levelOfStyle, numberingCssVars, type NumberingDef } from "./numbering";
import { DEFAULT_FONT, DEFAULT_SIZE_PT, MAX_SIZE_PT, MIN_SIZE_PT, clampSize, findFont, fontCss, spaceShrinkEm } from "./fonts";

/**
 * Die Formatvorlagen des Dokuments: Standard ("Normal") und Überschrift 1 bis 3. Jede legt Schrift, Größe, Auszeichnung
 * und Farbe fest, dazu den Absatz: Einzüge, Abstand vor und nach und Zeilenabstand. Die Werte sind zunächst die von Word; man kann sie ändern (Rechtsklick auf die Vorlage), und sie gelten
 * dann für alle Absätze dieser Art, die nicht selbst anders formatiert sind (wie in Word).
 *
 * Im Editor wirken sie über CSS-Variablen an der Fläche (`styleCssVars`, editor.css), im Export als Vorlagen der .docx.
 */
export type StyleId = "paragraph" | "noSpacing" | "h1" | "h2" | "h3" | "title" | "subtitle" | "quote" | "intenseQuote" | "caption" | "footnote" | "endnote";

/** In der Reihenfolge der Galerie (wie in Word: Standard, Kein Leerraum, Überschriften, Titel, ...) */
export const STYLE_IDS: StyleId[] = ["paragraph", "noSpacing", "h1", "h2", "h3", "title", "subtitle", "quote", "intenseQuote", "caption", "footnote", "endnote"];

export const STYLE_LABELS: Record<StyleId, string> = {
  paragraph: "Standard",
  noSpacing: "Kein Leerraum",
  h1: "Überschrift 1",
  h2: "Überschrift 2",
  h3: "Überschrift 3",
  title: "Titel",
  subtitle: "Untertitel",
  quote: "Zitat",
  intenseQuote: "Intensives Zitat",
  caption: "Beschriftung",
  footnote: "Fußnotentext",
  endnote: "Endnotentext",
};

/** Die Vorlagen für Absätze außer Standard und Überschriften: ein Absatz nennt sie in seinem Attribut `paraStyle` */
export const NAMED_STYLES = ["noSpacing", "title", "subtitle", "quote", "intenseQuote", "caption"] as const;

export type NamedStyle = (typeof NAMED_STYLES)[number];

export const isNamedStyle = (value: unknown): value is NamedStyle => typeof value === "string" && (NAMED_STYLES as readonly string[]).includes(value);

/**
 * Wie Word die Vorlagen nennt (Name in der .docx, immer englisch) und wie ihre Kennung dort heißt, wenn der Editor sie schreibt.
 * Daran erkennt der Import sie wieder.
 */
export const WORD_STYLE_NAMES: Record<NamedStyle, { id: string; name: string }> = {
  noSpacing: { id: "NoSpacing", name: "No Spacing" },
  title: { id: "Title", name: "Title" },
  subtitle: { id: "Subtitle", name: "Subtitle" },
  quote: { id: "Quote", name: "Quote" },
  intenseQuote: { id: "IntenseQuote", name: "Intense Quote" },
  caption: { id: "Caption", name: "caption" },
};

/** Die Ausrichtung, die Word der Vorlage mitgibt (Zitate stehen mittig); sie steht als Ausrichtung am Absatz, nicht in der Vorlage */
export const STYLE_ALIGN: Partial<Record<StyleId, "center">> = { quote: "center", intenseQuote: "center" };

export interface StyleDef {
  /** Ein Name aus DOC_FONTS */
  fontFamily: string;
  /** Punkt, in halben Schritten */
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Sechs Hex-Ziffern ohne #; null: automatisch (Textfarbe des Papiers, in Word "Automatisch") */
  color: string | null;
  /** Einzug links und rechts in Twips (1/20 pt; 567 = 1 cm) */
  indentLeft: number;
  indentRight: number;
  /** Einzug der ersten Zeile in Twips: größer als 0 rückt sie ein, kleiner als 0 steht sie links vom Rest ("hängend") */
  firstLine: number;
  /** Abstand vor und nach dem Absatz in Twips */
  spaceBefore: number;
  spaceAfter: number;
  /** Zeilenabstand wie in Word (w:line, Vielfaches von 1/240 der Zeilenhöhe; 240 = einfach, 259 = 1,08) */
  lineSpacing: number;
  /** Nummerierung (nur Überschrift 1 bis 3, siehe numbering.ts); null: keine */
  numbering: NumberingDef | null;
}

export type DocStyles = Record<StyleId, StyleDef>;

/** Zeilenabstand 1,08 (Word: "Mehrfach 1,08" = 259/240) */
export const LINE_108 = 259;

const base = { fontFamily: DEFAULT_FONT, bold: false, italic: false, underline: false, indentLeft: 0, indentRight: 0, firstLine: 0, lineSpacing: LINE_108, numbering: null };

/**
 * Die Vorlagen von Word (Office-Design): Normal (8 pt nach dem Absatz), Überschrift 1 bis 3 (12, 2 und 2 pt davor) und die
 * Vorlagen der Galerie: Kein Leerraum (einfacher Zeilenabstand, nichts danach), Titel (28 pt), Untertitel (grau), Zitat und
 * Intensives Zitat (kursiv, eingerückt, mittig), Beschriftung (kursiv, 9 pt).
 */
export const DEFAULT_STYLES: DocStyles = {
  paragraph: { ...base, fontSize: DEFAULT_SIZE_PT, color: null, spaceBefore: 0, spaceAfter: 160 },
  noSpacing: { ...base, fontSize: DEFAULT_SIZE_PT, color: null, spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 },
  h1: { ...base, fontSize: 16, color: "2F5496", spaceBefore: 240, spaceAfter: 0 },
  h2: { ...base, fontSize: 13, color: "2F5496", spaceBefore: 40, spaceAfter: 0 },
  h3: { ...base, fontSize: 12, color: "1F3763", spaceBefore: 40, spaceAfter: 0 },
  title: { ...base, fontSize: 28, color: null, spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 },
  subtitle: { ...base, fontSize: DEFAULT_SIZE_PT, color: "5A5A5A", spaceBefore: 0, spaceAfter: 160 },
  quote: { ...base, fontSize: DEFAULT_SIZE_PT, italic: true, color: "404040", indentLeft: 864, indentRight: 864, spaceBefore: 200, spaceAfter: 160 },
  intenseQuote: { ...base, fontSize: DEFAULT_SIZE_PT, italic: true, color: "4472C4", indentLeft: 864, indentRight: 864, spaceBefore: 360, spaceAfter: 360 },
  caption: { ...base, fontSize: 9, italic: true, color: "44546A", spaceBefore: 0, spaceAfter: 200, lineSpacing: 240 },
  footnote: { ...base, fontSize: 10, color: null, spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 },
  endnote: { ...base, fontSize: 10, color: null, spaceBefore: 0, spaceAfter: 0, lineSpacing: 240 },
};

/** Grenzen der Absatzwerte (Twips); Word erlaubt Einzüge bis 22 Zoll und Abstände bis 1584 pt */
export const MAX_INDENT_TWIPS = 31680;
export const MAX_SPACE_TWIPS = 31680;
export const MIN_LINE_SPACING = 12;
export const MAX_LINE_SPACING = 1584;

export const sameStyle = (a: StyleDef, b: StyleDef) =>
  a.fontFamily === b.fontFamily &&
  a.fontSize === b.fontSize &&
  a.bold === b.bold &&
  a.italic === b.italic &&
  a.underline === b.underline &&
  a.color === b.color &&
  a.indentLeft === b.indentLeft &&
  a.indentRight === b.indentRight &&
  a.firstLine === b.firstLine &&
  a.spaceBefore === b.spaceBefore &&
  a.spaceAfter === b.spaceAfter &&
  a.lineSpacing === b.lineSpacing &&
  sameNumbering(a.numbering, b.numbering);

export const sameNumbering = (a: NumberingDef | null, b: NumberingDef | null) =>
  a === b || (!!a && !!b && a.format === b.format && a.text === b.text && a.start === b.start && a.follow === b.follow);

export const sameStyles = (a: DocStyles, b: DocStyles) => STYLE_IDS.every((id) => sameStyle(a[id], b[id]));

/**
 * Die Vorlagen nach dem Ändern von `id`. Fuß- und Endnotentext beruhen in Word auf Standard: Schrift und Farbe gehen mit,
 * solange sie keine eigenen haben.
 */
export function withStyle(styles: DocStyles, id: StyleId, value: StyleDef): DocStyles {
  const next = { ...styles, [id]: value };
  if (id === "paragraph") {
    for (const note of ["footnote", "endnote"] as const) {
      const own = styles[note];
      next[note] = {
        ...own,
        fontFamily: own.fontFamily === styles.paragraph.fontFamily ? value.fontFamily : own.fontFamily,
        color: own.color === styles.paragraph.color ? value.color : own.color,
      };
    }
  }
  return next;
}

/** Die Formatvorlage eines Absatzes (Standard oder die, die er nennt) oder einer Überschrift (Ebene 1 bis 3) */
export function styleIdOf(type: string, level?: number, named?: unknown): StyleId {
  if (type === "heading") return level && level >= 1 && level <= 3 ? (`h${level}` as StyleId) : "paragraph";
  return isNamedStyle(named) ? named : "paragraph";
}

/**
 * Prüft Formatvorlagen aus einer Datei. Fehlende Vorlagen und Felder gelten als unverändert (Standard von Word);
 * ungültige Werte sind ein Fehler.
 */
export function checkStyles(raw: unknown): DocStyles {
  if (raw === undefined || raw === null) return DEFAULT_STYLES;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("Die Formatvorlagen in der Datei sind ungültig.");
  const out = {} as DocStyles;
  for (const id of STYLE_IDS) {
    const given = (raw as Record<string, unknown>)[id];
    const def = DEFAULT_STYLES[id];
    if (given === undefined) {
      out[id] = def;
      continue;
    }
    if (typeof given !== "object" || given === null || Array.isArray(given)) throw new Error(`Die Formatvorlage „${STYLE_LABELS[id]}“ in der Datei ist ungültig.`);
    const s = given as Record<string, unknown>;
    const bad = () => new Error(`Die Formatvorlage „${STYLE_LABELS[id]}“ in der Datei ist ungültig.`);
    const family = s.fontFamily ?? def.fontFamily;
    if (typeof family !== "string" || !findFont(family)) throw bad();
    const size = s.fontSize ?? def.fontSize;
    if (typeof size !== "number" || !(size >= MIN_SIZE_PT && size <= MAX_SIZE_PT)) throw bad();
    const flag = (key: "bold" | "italic" | "underline") => {
      const v = s[key] ?? def[key];
      if (typeof v !== "boolean") throw bad();
      return v;
    };
    const color = s.color === undefined ? def.color : s.color;
    if (color !== null && !(typeof color === "string" && /^[0-9A-Fa-f]{6}$/.test(color))) throw bad();
    /** Eine ganze Zahl in Twips in den Grenzen; fehlt sie, gilt der Wert von Word */
    const twips = (key: keyof StyleDef, min: number, max: number): number => {
      const v = s[key] ?? def[key];
      if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw bad();
      return Math.round(v);
    };
    /** Nummerierung: fehlt sie, gibt es keine; sie ist nur für Überschriften erlaubt */
    const numbering = ((): NumberingDef | null => {
      const raw = s.numbering;
      if (raw === undefined || raw === null) return null;
      if (levelOfStyle(id) === null || typeof raw !== "object" || Array.isArray(raw)) throw bad();
      const n = raw as Record<string, unknown>;
      if (!NUM_FORMATS.includes(n.format as never) || !NUM_FOLLOWS.includes(n.follow as never)) throw bad();
      if (typeof n.text !== "string" || n.text.length > MAX_NUM_TEXT) throw bad();
      if (typeof n.start !== "number" || !Number.isInteger(n.start) || n.start < 0 || n.start > MAX_NUM_START) throw bad();
      return { format: n.format as NumberingDef["format"], text: n.text, start: n.start, follow: n.follow as NumberingDef["follow"] };
    })();
    out[id] = {
      numbering,
      indentLeft: twips("indentLeft", -MAX_INDENT_TWIPS, MAX_INDENT_TWIPS),
      indentRight: twips("indentRight", -MAX_INDENT_TWIPS, MAX_INDENT_TWIPS),
      firstLine: twips("firstLine", -MAX_INDENT_TWIPS, MAX_INDENT_TWIPS),
      spaceBefore: twips("spaceBefore", 0, MAX_SPACE_TWIPS),
      spaceAfter: twips("spaceAfter", 0, MAX_SPACE_TWIPS),
      lineSpacing: twips("lineSpacing", MIN_LINE_SPACING, MAX_LINE_SPACING),
      fontFamily: findFont(family)!.name,
      fontSize: clampSize(size),
      bold: flag("bold"),
      italic: flag("italic"),
      underline: flag("underline"),
      color: color === null ? null : (color as string).toUpperCase(),
    };
  }
  return out;
}

/** Kurzname der Vorlage in den CSS-Variablen */
export const SHORT: Record<StyleId, string> = { paragraph: "p", noSpacing: "ns", h1: "h1", h2: "h2", h3: "h3", title: "ti", subtitle: "su", quote: "qu", intenseQuote: "iq", caption: "ca", footnote: "fn", endnote: "en" };

/** Die Endungen der CSS-Variablen jeder Vorlage (siehe `styleCssVars`) */
const VAR_NAMES = ["family", "size", "lhf", "shrink", "weight", "italic", "deco", "color", "ind-left", "ind-right", "first", "before", "after", "lm"] as const;

/**
 * Ein Absatz mit einer Vorlage übernimmt ihre Werte, indem er die Variablen von Standard (`--st-p-…`) auf die der Vorlage
 * umbiegt: editor.css liest bei jedem Absatz nur diese, und so gilt alles, was dort für Absätze steht, auch für ihn.
 */
export function namedStyleVars(id: NamedStyle | "footnote" | "endnote"): string {
  return VAR_NAMES.map((n) => `--st-p-${n}: var(--st-${SHORT[id]}-${n})`).join("; ");
}

/**
 * CSS-Variablen für die Fläche: Schrift, Größe, Zeilenhöhe (`lhf`, siehe fonts.ts), Auszeichnung und Farbe jeder Vorlage
 * sowie Einzüge, Abstände und Zeilenabstand (`lm`).
 * editor.css liest sie bei den Absätzen und Überschriften.
 */
export function styleCssVars(styles: DocStyles): CSSProperties {
  const vars: Record<string, string> = {};
  for (const id of STYLE_IDS) {
    const s = styles[id];
    const font = findFont(s.fontFamily) ?? findFont(DEFAULT_FONT)!;
    const k = `--st-${SHORT[id]}`;
    vars[`${k}-family`] = fontCss(font);
    vars[`${k}-size`] = `${s.fontSize}pt`;
    vars[`${k}-lhf`] = String(font.lineFactor);
    vars[`${k}-shrink`] = String(spaceShrinkEm(font));
    vars[`${k}-weight`] = s.bold ? "700" : "400";
    vars[`${k}-italic`] = s.italic ? "italic" : "normal";
    vars[`${k}-deco`] = s.underline ? "underline" : "none";
    // "Automatisch": Der Wert bleibt leer, damit editor.css in dunkel schattierten Zellen weiß schreiben kann
    vars[`${k}-color`] = s.color ? `#${s.color}` : "initial";
    // Absatz: Twips sind 1/20 pt
    vars[`${k}-ind-left`] = `${s.indentLeft / 20}pt`;
    vars[`${k}-ind-right`] = `${s.indentRight / 20}pt`;
    vars[`${k}-first`] = `${s.firstLine / 20}pt`;
    vars[`${k}-before`] = `${s.spaceBefore / 20}pt`;
    vars[`${k}-after`] = `${s.spaceAfter / 20}pt`;
    vars[`${k}-lm`] = String(s.lineSpacing / 240);
  }
  Object.assign(vars, numberingCssVars(styles));
  return vars as CSSProperties;
}
