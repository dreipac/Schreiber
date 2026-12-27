import type { CSSProperties } from "react";
import { DEFAULT_FONT, DEFAULT_SIZE_PT, MAX_SIZE_PT, MIN_SIZE_PT, clampSize, findFont, fontCss, spaceShrinkEm } from "./fonts";

/**
 * Die Formatvorlagen des Dokuments: Standard ("Normal") und Überschrift 1 bis 3. Jede legt Schrift, Größe, Auszeichnung
 * und Farbe fest. Die Werte sind zunächst die von Word; man kann sie ändern (Rechtsklick auf die Vorlage), und sie gelten
 * dann für alle Absätze dieser Art, die nicht selbst anders formatiert sind (wie in Word).
 *
 * Im Editor wirken sie über CSS-Variablen an der Fläche (`styleCssVars`, editor.css), im Export als Vorlagen der .docx.
 */
export type StyleId = "paragraph" | "h1" | "h2" | "h3";

export const STYLE_IDS: StyleId[] = ["paragraph", "h1", "h2", "h3"];

export const STYLE_LABELS: Record<StyleId, string> = {
  paragraph: "Standard",
  h1: "Überschrift 1",
  h2: "Überschrift 2",
  h3: "Überschrift 3",
};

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
}

export type DocStyles = Record<StyleId, StyleDef>;

const base = { fontFamily: DEFAULT_FONT, bold: false, italic: false, underline: false };

/** Die Vorlagen von Word (Office-Design): Normal und Überschrift 1 bis 3 */
export const DEFAULT_STYLES: DocStyles = {
  paragraph: { ...base, fontSize: DEFAULT_SIZE_PT, color: null },
  h1: { ...base, fontSize: 16, color: "2F5496" },
  h2: { ...base, fontSize: 13, color: "2F5496" },
  h3: { ...base, fontSize: 12, color: "1F3763" },
};

export const sameStyle = (a: StyleDef, b: StyleDef) =>
  a.fontFamily === b.fontFamily && a.fontSize === b.fontSize && a.bold === b.bold && a.italic === b.italic && a.underline === b.underline && a.color === b.color;

export const sameStyles = (a: DocStyles, b: DocStyles) => STYLE_IDS.every((id) => sameStyle(a[id], b[id]));

/** Die Formatvorlage eines Absatzes oder einer Überschrift (Ebene 1 bis 3) */
export function styleIdOf(type: string, level?: number): StyleId {
  return type === "heading" && level && level >= 1 && level <= 3 ? (`h${level}` as StyleId) : "paragraph";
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
    out[id] = {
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
const SHORT: Record<StyleId, string> = { paragraph: "p", h1: "h1", h2: "h2", h3: "h3" };

/**
 * CSS-Variablen für die Fläche: Schrift, Größe, Zeilenhöhe (`lhf`, siehe fonts.ts), Auszeichnung und Farbe jeder Vorlage.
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
    vars[`${k}-color`] = s.color ? `#${s.color}` : "var(--paper-text)";
  }
  return vars as CSSProperties;
}
