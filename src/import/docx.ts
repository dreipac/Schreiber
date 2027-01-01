import { borderAttrs, type Border, type Side } from "../editor/table/borders";
import { DEFAULT_MARGINS } from "../editor/extensions/Tables";
import type { JSONContent } from "@tiptap/react";
import { DocumentFormatError } from "../document/format";
import { DEFAULT_TAB_TWIPS, cleanTabStops, type TabKind, type TabLeader, type TabStop } from "../editor/tabs";
import { DEFAULT_TOC, TOC_EMPTY, TOC_TITLE, type TocLeader, type TocOptions } from "../editor/extensions/TableOfContents";
import { captionListTitle } from "../editor/extensions/Captions";
import { PARA_KEYS, cleanPara, type ParaFormat } from "../editor/extensions/ParagraphFormat";
import { cleanCrop, type Crop } from "../editor/crop";
import { DEFAULT_TEXT_SIZE, TEXT_PAD_X, TEXT_PAD_Y, isShapeKind, packRuns, type FullRun, type Shape, type ShapeKind } from "../editor/shapes";
import { AUTO_COLOR, HIGHLIGHT_COLORS } from "../editor/colors";
import { isBookmarkName, isSafeLink } from "../editor/links";
import { clampSize, findFont } from "../editor/fonts";
import { MAX_NUM_START, MAX_NUM_TEXT, type NumFollow, type NumFormat, type NumberingDef } from "../editor/numbering";
import { EMPTY_HEADER_FOOTER, ZONES, normalizePart, zones, type HeaderFooter, type PartContent, type Zone } from "../editor/headerFooter";
import { A4, DEFAULT_PAGE_SETUP, type PageSetup } from "../editor/page";
import { DEFAULT_NOTES, MAX_NOTE_START, NOTE_FORMATS, WORD_NOTE_FORMATS, sameNotes, type NoteNumbering, type NoteSettings } from "../editor/notes";
import { DEFAULT_STYLES, NAMED_STYLES, STYLE_IDS, WORD_STYLE_NAMES, type DocStyles, type NamedStyle, type StyleDef } from "../editor/styles";
import { el, els, findDesc, isEl, parseXml, textOf, type XmlChild, type XmlElement } from "./xml";

/**
 * Import einer Word-Datei (.docx) in das Dokument des Editors (TipTap-JSON). Das Gegenstück zu src/export/docx.ts.
 *
 * Der Editor kennt nur, was dieses Programm braucht: Absätze und Überschriften 1 bis 3, fett, kursiv, unterstrichen,
 * Schriftart und -größe, Ausrichtung, Listen, Tabellen, Bilder, Kopf- und Fußzeile, Inhaltsverzeichnis. Alles, was Word
 * darüber hinaus kann (Kommentare, ...), wird nicht übernommen, und `warnings` sagt dem Anwender, was fehlt.
 *
 * Wie sieht ein Text in Word aus? Die Schrift eines Laufs ergibt sich aus Standardwerten des Dokuments, der Formatvorlage
 * des Absatzes, der Zeichenvorlage und der Formatierung am Lauf selbst. Der Editor legt die Formatvorlagen darunter
 * (`styles`: Standard und Überschrift 1 bis 3, aus den Vorlagen der Datei gelesen) und speichert am Text nur den
 * Unterschied dazu. So sieht der Text im Editor aus wie in Word und lässt sich genauso wieder nach Word exportieren.
 */

export interface ImportedDocument {
  content: JSONContent;
  page: PageSetup;
  headerFooter: HeaderFooter;
  styles: DocStyles;
  /** Was aus der Datei nicht übernommen werden konnte, für den Anwender formuliert */
  warnings: string[];
}

/** "note": der Text einer Fuß- oder Endnote */
type Mode = "body" | "cell" | "part" | "note";

/** Eine Auszeichnung am Text (fett, kursiv, ...) */
interface Mark {
  type: string;
  attrs?: Record<string, unknown>;
}

// --- Eigenschaften ------------------------------------------------------------------------------

interface RunProps {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  font?: string;
  /** Punkt */
  size?: number;
  /** Hex ohne #, null: automatisch */
  color?: string | null;
  hidden?: boolean;
  strike?: boolean;
  /** Textmarker bzw. Schattierung des Laufs als Hex, null: ausdrücklich keine */
  highlight?: string | null;
  shade?: string | null;
  script?: "superscript" | "subscript" | null;
  caps?: boolean;
}

interface ParaProps {
  align?: "left" | "center" | "right" | "justify";
  numId?: string;
  ilvl?: number;
  /** Gliederungsebene ab 0 */
  outline?: number;
  /** Abstand vor und nach dem Absatz in Twips und Zeilenabstand (240 = einfach) */
  before?: number;
  after?: number;
  line?: number;
  /** Einzüge in Twips; `firstLine` ist negativ bei einem hängenden Einzug */
  indentLeft?: number;
  indentRight?: number;
  firstLine?: number;
  lineRule?: string;
  /** Kein Abstand zwischen Absätzen derselben Vorlage (Word: "Listenabsatz") */
  contextual?: boolean;
  /** "Seitenumbruch davor" */
  pageBreakBefore?: boolean;
  /** Tabulatoren (Position in Twips, Art, Füllzeichen wie in der Datei) */
  tabs?: { pos: number; type: string; leader?: string }[];
}

interface StyleInfo {
  id: string;
  type: string;
  name: string;
  basedOn?: string;
  isDefault: boolean;
  /** Tabellenvorlagen: ob sie Rahmen zeichnet (undefined: sagt nichts dazu) */
  borders?: XmlElement;
  /** Tabellenvorlagen: Zellbegrenzungen */
  cellMargins?: XmlElement;
  run: RunProps;
  para: ParaProps;
}

/** Nur die gesetzten Werte von `over` überschreiben `base` */
function merge<T extends object>(base: T, over: T): T {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

/** Das Füllzeichen eines Eintrags im Verzeichnis: das des rechten Tabulators. Ohne einen sagt der Absatz nichts. */
function leaderOf(pPr: XmlElement | undefined): TocLeader | null {
  const tab = els(el(pPr, "w:tabs"), "w:tab").find((t) => t.attrs["w:val"] === "right" || t.attrs["w:val"] === "end");
  if (!tab) return null;
  const leader = tab.attrs["w:leader"] ?? "none";
  return leader === "none" ? "none" : leader === "underscore" || leader === "hyphen" ? "line" : "dot";
}

/** Wie hoch ein Textfeld ungefähr wird, wenn die Datei keine Höhe nennt (es passt sich seinem Text an): Zeilen nach Zeichenbreite */
function estimateHeight(content: { text?: string; textSize?: number }, width: number): number {
  const sizePx = ((content.textSize ?? DEFAULT_TEXT_SIZE) * 96) / 72;
  const perLine = Math.max(1, Math.floor((width - 2 * TEXT_PAD_X) / (sizePx * 0.5)));
  const lines = (content.text ?? "").split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
  return Math.ceil(lines * sizePx * 1.22 + 2 * TEXT_PAD_Y);
}

/** Ob außerhalb von Textfeldern ein Bild im Element steht */
function figureOutside(node: XmlElement): boolean {
  return node.children.some((c) => isEl(c) && c.name !== "mc:AlternateContent" && (c.name === "a:blip" || c.name === "v:imagedata" || figureOutside(c)));
}

/** Der Text eines Elements ohne den in Zeichnungen und Textfeldern darin */
function textOutside(node: XmlElement): string {
  let text = "";
  for (const c of node.children) {
    if (!isEl(c) || c.name === "mc:AlternateContent" || c.name === "w:drawing" || c.name === "w:pict") continue;
    text += c.name === "w:t" ? textOf(c) : textOutside(c);
  }
  return text;
}

/** Die Bezeichnung eines Feldes `SEQ Abbildung \* ARABIC`; null, wenn nur ein Zähler ohne Namen oder mit Zusatz, den der Editor nicht kennt */
function seqLabel(instr: string): string | null {
  const m = /^\s*SEQ\s+(?:"([^"]+)"|([^\s\\"]+))/i.exec(instr);
  // Römische oder alphabetische Zahlen, Zähler zurücksetzen (\r, \s) und wiederholen (\c) gibt es im Editor nicht
  if (!m || /\\[rsc]\b/i.test(instr) || /\\\*\s*(roman|alphabetic|ordinal|cardtext|ordtext|hex|dollartext)/i.test(instr)) return null;
  return m[1] ?? m[2];
}

/** Die Bezeichnung, die ein Abbildungsverzeichnis sammelt (`TOC \c "Abbildung"`); null bei einem Inhaltsverzeichnis */
function captionLabelOf(instr: string): string | null {
  const m = /\\c\s+"([^"]+)"/.exec(instr) ?? /\\c\s+([^\s\\]+)/.exec(instr);
  return m ? m[1] : null;
}

/** Der Text jedes Absatzes mit einem Beschriftungsfeld dieser Bezeichnung, in Lesereihenfolge (auch in Tabellen) */
function captionParagraphs(nodes: JSONContent[], label: string, out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.type === "paragraph" || n.type === "heading") {
      const field = (n.content ?? []).find((c) => c.type === "captionNumber");
      if (field?.attrs?.label === label) out.push((n.content ?? []).map((c) => (c.type === "captionNumber" ? String(c.attrs?.n) : (c.text ?? ""))).join("").trim());
    } else if (n.content) captionParagraphs(n.content, label, out);
  }
  return out;
}

/** Ebenen (`\o "1-2"`) und Seitenzahlen (`\n`) aus der Feldanweisung des Verzeichnisses */
function tocFrom(instr: string, leader: TocLeader | null): TocOptions {
  const upper = Number(/\\o\s+"?\s*\d\s*-\s*(\d)/.exec(instr)?.[1] ?? DEFAULT_TOC.levels);
  const levels = Math.min(3, Math.max(1, upper));
  const without = /\\n(?:\s+"?\s*(\d)\s*-\s*(\d))?/.exec(instr);
  const numbers = !without || (without[1] !== undefined && (Number(without[1]) > 1 || Number(without[2]) < levels));
  return { levels, numbers, leader: leader ?? DEFAULT_TOC.leader };
}

/** `<w:b/>` heißt an, `w:val` 0, false oder off heißt aus */
const onOff = (e: XmlElement) => !["0", "false", "off"].includes(e.attrs["w:val"] ?? "");

interface Theme {
  minor?: string;
  major?: string;
  /** Farben des Designs (dk1, lt1, accent1, ...) als Hex */
  colors?: Record<string, string>;
}

/** Die Farbnamen, die Formen benutzen, und wie sie im Design heißen */
const THEME_ALIAS: Record<string, string> = { tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" };

/** Hellt eine Farbe auf oder dunkelt sie ab (a:lumMod und a:lumOff, in Tausendstel Prozent) */
function luminance(hex: string, mod: number, off: number): string {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const chroma = max - min;
  const s = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * l - 1));
  const h = chroma === 0 ? 0 : max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  const light = Math.min(1, Math.max(0, l * mod + off));
  const c = (1 - Math.abs(2 * light - 1)) * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const parts = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return parts.map((v) => Math.round((v + light - c / 2) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Die Farbe einer Zeichnung (a:srgbClr, a:schemeClr, a:sysClr, a:prstClr); null, wenn es keine einfache Farbe ist */
function drawingColor(holder: XmlElement | undefined, theme: Theme): string | null {
  const color = holder?.children.find((c): c is XmlElement => isEl(c) && /^a:(srgb|scheme|sys|prst)Clr$/.test(c.name));
  if (!color) return null;
  const val = color.attrs.val ?? "";
  let hex: string | undefined;
  if (color.name === "a:srgbClr") hex = val;
  else if (color.name === "a:sysClr") hex = color.attrs.lastClr;
  else if (color.name === "a:prstClr") hex = val === "black" ? "000000" : val === "white" ? "FFFFFF" : undefined;
  else hex = theme.colors?.[THEME_ALIAS[val] ?? val];
  if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return null;
  const part = (name: string, fallback: number) => {
    const v = el(color, name)?.attrs.val;
    return v === undefined ? fallback : Number(v) / 100000;
  };
  const mod = part("a:lumMod", 1);
  const off = part("a:lumOff", 0);
  return mod === 1 && off === 0 ? hex.toUpperCase() : luminance(hex, mod, off);
}

function themeFont(ref: string | undefined, theme: Theme): string | undefined {
  if (!ref) return undefined;
  return ref.startsWith("minor") ? theme.minor : ref.startsWith("major") ? theme.major : undefined;
}

function readRun(rPr: XmlElement | undefined, theme: Theme): RunProps {
  const p: RunProps = {};
  for (const c of els(rPr)) {
    const val = c.attrs["w:val"];
    switch (c.name) {
      case "w:b":
        p.bold = onOff(c);
        break;
      case "w:i":
        p.italic = onOff(c);
        break;
      case "w:u":
        p.underline = val !== "none";
        break;
      case "w:rFonts": {
        const font = themeFont(c.attrs["w:asciiTheme"] ?? c.attrs["w:hAnsiTheme"], theme) ?? c.attrs["w:ascii"] ?? c.attrs["w:hAnsi"];
        if (font) p.font = font;
        break;
      }
      case "w:sz": {
        const size = Number(val) / 2;
        if (Number.isFinite(size) && size > 0) p.size = size;
        break;
      }
      case "w:color":
        if (val === "auto") p.color = null;
        else if (val && /^[0-9a-f]{6}$/i.test(val)) p.color = val.toUpperCase() === "000000" ? null : val.toUpperCase();
        break;
      case "w:vanish":
        p.hidden = onOff(c);
        break;
      case "w:strike":
      case "w:dstrike":
        p.strike = onOff(c);
        break;
      case "w:highlight":
        p.highlight = HIGHLIGHT_COLORS.find((h) => h.val === val)?.hex ?? null;
        break;
      case "w:shd": {
        // Schattierung am Text (so speichern manche Programme den Textmarker); Weiß ist das Papier
        const fill = c.attrs["w:fill"]?.toUpperCase() ?? "";
        p.shade = /^[0-9A-F]{6}$/.test(fill) && fill !== "FFFFFF" ? fill : null;
        break;
      }
      case "w:vertAlign":
        p.script = val === "superscript" || val === "subscript" ? val : null;
        break;
      case "w:caps":
      case "w:smallCaps":
        p.caps = onOff(c);
        break;
    }
  }
  return p;
}

function readPara(pPr: XmlElement | undefined): ParaProps {
  const p: ParaProps = {};
  if (!pPr) return p;
  const jc = el(pPr, "w:jc")?.attrs["w:val"];
  if (jc) p.align = jc === "center" ? "center" : jc === "right" || jc === "end" ? "right" : jc === "both" || jc === "distribute" || jc === "justify" ? "justify" : "left";
  const numPr = el(pPr, "w:numPr");
  if (numPr) {
    const id = el(numPr, "w:numId")?.attrs["w:val"];
    if (id !== undefined) p.numId = id;
    const lvl = el(numPr, "w:ilvl")?.attrs["w:val"];
    if (lvl !== undefined) p.ilvl = Math.max(0, Number(lvl) || 0);
  }
  const tabs = els(el(pPr, "w:tabs"), "w:tab");
  if (tabs.length) p.tabs = tabs.map((t) => ({ pos: Number(t.attrs["w:pos"]) || 0, type: t.attrs["w:val"] ?? "left", leader: t.attrs["w:leader"] }));
  const contextual = el(pPr, "w:contextualSpacing");
  if (contextual) p.contextual = onOff(contextual);
  const pageBreak = el(pPr, "w:pageBreakBefore");
  if (pageBreak) p.pageBreakBefore = onOff(pageBreak);
  const outline = el(pPr, "w:outlineLvl")?.attrs["w:val"];
  if (outline !== undefined && Number.isFinite(Number(outline))) p.outline = Number(outline);
  const ind = el(pPr, "w:ind");
  if (ind) {
    const num = (...keys: string[]) => {
      for (const k of keys) if (ind.attrs[k] !== undefined && Number.isFinite(Number(ind.attrs[k]))) return Number(ind.attrs[k]);
      return undefined;
    };
    const left = num("w:left", "w:start");
    const right = num("w:right", "w:end");
    const hanging = num("w:hanging");
    const first = hanging !== undefined ? -hanging : num("w:firstLine");
    if (left !== undefined) p.indentLeft = left;
    if (right !== undefined) p.indentRight = right;
    if (first !== undefined) p.firstLine = first;
  }
  const spacing = el(pPr, "w:spacing");
  if (spacing) {
    if (spacing.attrs["w:before"] !== undefined) p.before = Number(spacing.attrs["w:before"]) || 0;
    if (spacing.attrs["w:after"] !== undefined) p.after = Number(spacing.attrs["w:after"]) || 0;
    if (spacing.attrs["w:line"] !== undefined) p.line = Number(spacing.attrs["w:line"]) || undefined;
    if (spacing.attrs["w:lineRule"] !== undefined) p.lineRule = spacing.attrs["w:lineRule"];
  }
  return p;
}

const drawn = (side: XmlElement) => !["nil", "none"].includes(side.attrs["w:val"] ?? "none");

/** Eine Rahmenseite (`w:top` usw.) als Linie des Editors; Linienarten, die es hier nicht gibt, werden zur ähnlichsten */
function borderFrom(side: XmlElement): Border {
  if (!drawn(side)) return "none";
  const val = side.attrs["w:val"];
  const style = /double|triple/i.test(val) ? "double" : val === "dotted" ? "dotted" : /dash|dot/i.test(val) ? "dashed" : "single";
  const color = side.attrs["w:color"] ?? "";
  return { style, size: Math.min(96, Math.max(2, Number(side.attrs["w:sz"]) || 4)), color: /^[0-9a-f]{6}$/i.test(color) ? color.toUpperCase() : "000000" };
}

/** Die Angabe für eine Seite; neuere Dateien schreiben links und rechts als `start` und `end` */
const borderElement = (borders: XmlElement | undefined, side: Side) => el(borders, `w:${side}`) ?? (side === "left" ? el(borders, "w:start") : side === "right" ? el(borders, "w:end") : undefined);

interface FramedCell {
  node: JSONContent;
  r0: number;
  r1: number;
  c0: number;
  c1: number;
  sides: Record<Side, { border: Border; explicit: boolean }>;
}

/**
 * Gemeinsame Kanten auf einen Wert bringen (im Editor gehören sie beiden Zellen): Eine Angabe an der Zelle geht vor der
 * der Tabelle; sagen beide Zellen etwas, gewinnt die gezeichnete Linie. Dann die Attribute setzen.
 */
function applyBorders(cells: FramedCell[]): void {
  const join = (a: FramedCell, sideA: Side, b: FramedCell, sideB: Side) => {
    const x = a.sides[sideA];
    const y = b.sides[sideB];
    const winner = x.explicit !== y.explicit ? (x.explicit ? x : y) : y.border === "none" ? x : y;
    a.sides[sideA] = winner;
    b.sides[sideB] = winner;
  };
  for (const b of cells) {
    for (const a of cells) {
      if (a.c1 === b.c0 && a.r0 < b.r1 && a.r1 > b.r0) join(a, "right", b, "left");
      if (a.r1 === b.r0 && a.c0 < b.c1 && a.c1 > b.c0) join(a, "bottom", b, "top");
    }
  }
  for (const cell of cells) {
    const { borderless, borders } = borderAttrs({ top: cell.sides.top.border, right: cell.sides.right.border, bottom: cell.sides.bottom.border, left: cell.sides.left.border });
    Object.assign(cell.node.attrs!, borderless ? { borderless } : {}, borders ? { borders } : {});
  }
}

// --- Schriften -----------------------------------------------------------------------------------

/** Heller Schnitt der Standardschrift; wird still als Calibri gezeichnet (so schreibt Word die Überschriften) */
const SILENT = new Set(["calibri light", "liberation sans", "liberation serif", "liberation mono"]);
const SANS = ["verdana", "tahoma", "segoe ui", "trebuchet ms", "century gothic", "helvetica", "liberation sans", "open sans", "roboto", "dejavu sans", "noto sans", "lucida sans", "franklin gothic", "gill sans", "arial narrow", "arial black", "microsoft sans serif", "arimo"];
const SERIF = ["times", "liberation serif", "garamond", "bookman old style", "baskerville", "dejavu serif", "noto serif", "tinos", "century schoolbook"];
const CAMBRIA_LIKE = ["georgia", "constantia", "palatino linotype", "palatino", "book antiqua"];
const MONO = ["consolas", "lucida console", "courier", "liberation mono", "cascadia code", "cascadia mono", "dejavu sans mono", "monaco", "menlo", "source code pro", "cousine"];

// --- Bilder --------------------------------------------------------------------------------------

const IMAGE_MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp" };

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Größe des Bildes in Pixeln aus den Kopfdaten; null, wenn sie sich nicht lesen lässt */
function imageSize(b: Uint8Array, mime: string): { width: number; height: number } | null {
  const u16be = (o: number) => (b[o] << 8) | b[o + 1];
  const u32be = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u16le = (o: number) => b[o] | (b[o + 1] << 8);
  const i32le = (o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) | 0;
  if (mime === "image/png" && b.length >= 24) return { width: u32be(16), height: u32be(20) };
  if (mime === "image/gif" && b.length >= 10) return { width: u16le(6), height: u16le(8) };
  if (mime === "image/bmp" && b.length >= 26) return { width: Math.abs(i32le(18)), height: Math.abs(i32le(22)) };
  if (mime === "image/jpeg") {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) return null;
      const marker = b[o + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { width: u16be(o + 7), height: u16be(o + 5) };
      o += 2 + u16be(o + 2);
    }
  }
  return null;
}

/** In welchen Platzhalter führt dieser Tabulator? */
function zoneOfStop(stop: { pos: number; type: string }, width: number): Zone {
  if (stop.type === "center") return "center";
  if (stop.type === "right" || stop.type === "end") return "right";
  const ratio = stop.pos / Math.max(1, width);
  return ratio < 0.25 ? "left" : ratio < 0.75 ? "center" : "right";
}

/** Leerraum am Anfang und Ende eines Textes entfernen (vor und hinter den Tabulatoren steht oft eines) */
function trimInline(nodes: JSONContent[]): JSONContent[] | undefined {
  const out = nodes.map((n) => ({ ...n }));
  const first = out[0];
  if (first?.type === "text") first.text = (first.text ?? "").replace(/^\s+/, "");
  const last = out[out.length - 1];
  if (last?.type === "text") last.text = (last.text ?? "").replace(/\s+$/, "");
  const kept = out.filter((n) => n.type !== "text" || n.text);
  return kept.length ? kept : undefined;
}

/** Pfad innerhalb der .docx, ausgehend vom Ordner `base` ("word/") */
function resolvePath(base: string, target: string): string {
  const parts = (target.startsWith("/") ? target.slice(1) : base + target).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}

// --- Der Import ----------------------------------------------------------------------------------

interface NumLevel {
  fmt: string;
  start: number;
  /** Aufbau der Zahl, z. B. "%1.%2" */
  text: string;
  /** Was auf die Nummer folgt: tab, space oder nothing */
  suff: string;
  /** Absatzwerte der Ebene (Einzug) */
  para: ParaProps;
  /** Die mit der Ebene verknüpfte Absatzvorlage */
  pStyle?: string;
}

/** Zählarten von Word, die der Editor kennt */
const NUM_FORMAT_OF: Record<string, NumFormat | undefined> = { decimal: "decimal", lowerLetter: "lowerLetter", upperLetter: "upperLetter", lowerRoman: "lowerRoman", upperRoman: "upperRoman" };

const ROMAN: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];

/** Eine Zahl in der Zählart einer Nummerierung von Word */
function formatNumber(n: number, fmt: string): string {
  if (fmt === "lowerLetter" || fmt === "upperLetter") {
    let s = "";
    for (let v = n; v > 0; v = Math.floor((v - 1) / 26)) s = String.fromCharCode(97 + ((v - 1) % 26)) + s;
    return fmt === "upperLetter" ? s.toUpperCase() : s;
  }
  if (fmt === "lowerRoman" || fmt === "upperRoman") {
    let s = "";
    let v = n;
    for (const [value, sym] of ROMAN) while (v >= value) { s += sym; v -= value; }
    return fmt === "upperRoman" ? s.toUpperCase() : s;
  }
  if (fmt === "decimalZero") return String(n).padStart(2, "0");
  return String(n);
}

interface ListItem {
  ilvl: number;
  ordered: boolean;
  start: number;
  numId: string;
  paragraph: JSONContent;
}

interface ParagraphResult {
  blocks: JSONContent[];
  list?: { numId: string; ilvl: number; ordered: boolean; start: number };
  /** Der Absatz gehört zum Inhaltsverzeichnis (steht schon darin oder fängt es an) und entfällt */
  dropped: boolean;
  tocStarted: boolean;
  /** Absatz mit der Vorlage "Inhaltsverzeichnisüberschrift" */
  tocHeading: boolean;
}

interface FieldState {
  instr: string;
  phase: "instr" | "result";
  kind: "page" | "pages" | "toc" | "seq" | "other";
  /** Das Ziel eines Feldes HYPERLINK */
  link?: string;
}

interface Media {
  bytes: Uint8Array;
  mime: string;
}

interface Walk {
  base: StyleDef;
  paraRun: RunProps;
  mode: Mode;
  blocks: JSONContent[];
  inline: JSONContent[];
  /** Schließt den Absatz davor ab (ein Bild beendet ihn) */
  flush: () => void;
  /** Leerraum am Anfang des nächsten Textes weglassen (hinter einer Überschriftennummer, die schon ein Leerzeichen hat) */
  trimLead?: boolean;
  /** Formen, die an diesem Absatz verankert sind */
  shapes: Shape[];
  /** Lesezeichen, auf die ein Verweis im Text zeigt und die in diesem Absatz beginnen */
  bookmarks: string[];
  /** Ziel des Hyperlinks, in dem man gerade ist */
  link?: string;
}

const FLAGS: [string, string][] = [
  ["caps", "Großbuchstaben und Kapitälchen"],
  ["hidden", "Ausgeblendeter Text"],
  ["internalLinks", "Verweise auf Stellen im Dokument (der Text bleibt erhalten)"],
  ["badLinks", "Links auf Dateien oder Programme (der Text bleibt erhalten)"],
  ["tracked", "Änderungsverfolgung (Löschungen sind entfernt, Einfügungen übernommen)"],
  ["footnotes", "Fußnoten oder Endnoten ohne Text"],
  ["noteContent", "Listen, Tabellen und Bilder in Fuß- und Endnoten (der Text bleibt)"],
  ["noteFormat", "Besondere Einstellungen der Fuß- und Endnoten (unbekannte Zählart, eigene Zeichen, Fußnoten direkt unter dem Text)"],
  ["comments", "Kommentare"],
  ["shapes", "Formen, Diagramme, Textfelder und Gleichungen"],
  ["wrap", "Text, der um ein Textfeld oder Bild herumfließt (es liegt jetzt über dem Text)"],
  ["textFormat", "Verschiedene Ausrichtung im Text eines Textfeldes (es gilt die des ersten Absatzes)"],
  ["imageFormat", "Bilder in Formaten außer PNG, JPEG, GIF und BMP"],
  ["floatingPart", "Frei positionierte Bilder in Kopf- und Fußzeile (sie stehen jetzt in der Zeile links, in der Mitte oder rechts)"],
  ["background", "Hintergrundbilder und große Grafiken in Kopf- und Fußzeile"],
  ["floating", "Frei positionierte Bilder (sie stehen jetzt im Text)"],
  ["columnbreak", "Spaltenumbrüche"],
  ["columns", "Spaltensatz (der Text steht in einer Spalte)"],
  ["fields", "Felder wie Datum oder Querverweis (sie sind jetzt fester Text)"],
  ["sections", "Mehrere Abschnitte (es gelten die Seitenmaße des letzten)"],
  ["tabBar", "Senkrechte Striche an Tabstopps (die Tabstopps bleiben, der Strich fehlt)"],
  ["numbering", "Nummerierung einzelner Überschriften, die von ihrer Formatvorlage abweicht (der Editor nummeriert alle Überschriften einer Vorlage gleich)"],
  ["layout", "Genaue und Mindest-Zeilenabstände sowie eigene Abstände und Einzüge in Kopf- und Fußzeile"],
  ["heading4", "Überschriften ab Ebene 4 (sie sind jetzt normaler Text)"],
    ["nestedTable", "Verschachtelte Tabellen (ihr Text steht jetzt in der äußeren Zelle)"],
  ["headerEven", "Andere Kopf- und Fußzeilen für gerade Seiten"],
];

class Importer {
  readonly flags = new Set<string>();
  private readonly replaced = new Map<string, string>();
  private styleMap = new Map<string, StyleInfo>();
  private docRun: RunProps = {};
  private docPara: ParaProps = {};
  private defaultParaStyle = "Normal";
  private theme: Theme = {};
  private numbering = new Map<string, { abstractId: string; overrides: Map<number, number> }>();
  private abstracts = new Map<string, Map<number, NumLevel>>();
  private headingCounters = new Map<string, number[]>();
  /** Ein Seitenumbruch steht aus: der nächste Absatz beginnt oben auf einer Seite */
  private breakPending = false;
  private media = new Map<string, Media>();
  /** Die Texte der Fuß- und Endnoten aus word/footnotes.xml und word/endnotes.xml, je Art und Kennung */
  private readonly notes = new Map<string, JSONContent[]>();
  private readonly noteCount = { footnote: 0, endnote: 0 };
  /** Welche Art gerade gelesen wird (Modus "note"): sie bestimmt die Vorlage */
  private noteKind: "footnote" | "endnote" = "footnote";
  /** Ziele der Hyperlinks, je Beziehung des gerade gelesenen Teils */
  private links = new Map<string, string>();
  readonly styles: DocStyles = Object.fromEntries(STYLE_IDS.map((id) => [id, { ...DEFAULT_STYLES[id] }])) as DocStyles;
  private contentWidthPx = 624;
  private page: PageSetup = DEFAULT_PAGE_SETUP;
  private counters = new Map<string, number>();
  private fields: FieldState[] = [];
  private tocStarted = false;
  /** Die Feldanweisung des Verzeichnisses, das gerade anfängt */
  private tocInstr = "";
  /** Die Verzeichnisse des Textes in Reihenfolge: Feldanweisung, Füllzeichen ihrer ersten Einträge und Titel */
  private readonly tocs: { instr: string; leader: TocLeader | null; title: string | null }[] = [];
  /** Wie weit die Beschriftungen je Bezeichnung gezählt sind (Felder `SEQ Abbildung`) */
  private readonly seq = new Map<string, number>();
  /** Die Namen der Lesezeichen, auf die ein Verweis im Text zeigt (nur diese übernimmt der Editor) */
  private targets = new Set<string>();
  /** Alle Lesezeichen des Textes: ein Verweis auf eines, das es nicht gibt, hat kein Ziel und bleibt Text mit Hinweis */
  private existing = new Set<string>();

  /** Sucht im Text die Ziele von Verweisen auf Stellen im Dokument: Hyperlinks mit `w:anchor` und Querverweise (REF, PAGEREF) */
  findTargets(node: XmlElement): void {
    const add = (name: string | undefined) => {
      if (name && isBookmarkName(name) && !name.startsWith("_Toc")) this.targets.add(name);
    };
    const fromInstr = (instr: string) => add(/^\s*(?:REF|PAGEREF)\s+("?)([^\s"\\]+)\1/i.exec(instr)?.[2]);
    for (const c of node.children) {
      if (!isEl(c)) continue;
      if (c.name === "w:hyperlink" && !c.attrs["r:id"]) add(c.attrs["w:anchor"]);
      else if (c.name === "w:fldSimple") fromInstr(c.attrs["w:instr"] ?? "");
      else if (c.name === "w:instrText") fromInstr(textOf(c));
      else if (c.name === "w:bookmarkStart") this.existing.add(c.attrs["w:name"] ?? "");
      this.findTargets(c);
    }
  }

  // ---- Vorbereitung

  setTheme(xml: XmlElement | undefined) {
    const scheme = findDesc(xml, "a:fontScheme");
    const colors: Record<string, string> = {};
    for (const c of findDesc(xml, "a:clrScheme")?.children ?? []) {
      if (!isEl(c)) continue;
      const hex = el(c, "a:srgbClr")?.attrs.val ?? el(c, "a:sysClr")?.attrs.lastClr;
      if (hex) colors[c.name.replace(/^a:/, "")] = hex;
    }
    this.theme = {
      minor: findDesc(el(scheme, "a:minorFont"), "a:latin")?.attrs.typeface,
      major: findDesc(el(scheme, "a:majorFont"), "a:latin")?.attrs.typeface,
      colors,
    };
  }

  setStyles(xml: XmlElement | undefined) {
    if (!xml) return;
    const defaults = el(xml, "w:docDefaults");
    this.docRun = readRun(el(el(defaults, "w:rPrDefault"), "w:rPr"), this.theme);
    this.docPara = readPara(el(el(defaults, "w:pPrDefault"), "w:pPr"));
    for (const s of els(xml, "w:style")) {
      const id = s.attrs["w:styleId"];
      if (!id) continue;
      const info: StyleInfo = {
        id,
        type: s.attrs["w:type"] ?? "paragraph",
        name: el(s, "w:name")?.attrs["w:val"] ?? id,
        basedOn: el(s, "w:basedOn")?.attrs["w:val"],
        isDefault: s.attrs["w:default"] === "1" || s.attrs["w:default"] === "true",
        run: readRun(el(s, "w:rPr"), this.theme),
        para: readPara(el(s, "w:pPr")),
        borders: el(el(s, "w:tblPr"), "w:tblBorders"),
        cellMargins: el(el(s, "w:tblPr"), "w:tblCellMar"),
      };
      this.styleMap.set(id, info);
      if (info.type === "paragraph" && info.isDefault) this.defaultParaStyle = id;
    }
  }

  setNumbering(xml: XmlElement | undefined) {
    for (const a of els(xml, "w:abstractNum")) {
      const levels = new Map<number, NumLevel>();
      for (const l of els(a, "w:lvl")) {
        levels.set(Number(l.attrs["w:ilvl"]) || 0, {
          fmt: el(l, "w:numFmt")?.attrs["w:val"] ?? "decimal",
          start: Number(el(l, "w:start")?.attrs["w:val"] ?? 1) || 1,
          text: el(l, "w:lvlText")?.attrs["w:val"] ?? "",
          suff: el(l, "w:suff")?.attrs["w:val"] ?? "tab",
          para: readPara(el(l, "w:pPr")),
          pStyle: el(l, "w:pStyle")?.attrs["w:val"],
        });
      }
      this.abstracts.set(a.attrs["w:abstractNumId"] ?? "", levels);
    }
    for (const n of els(xml, "w:num")) {
      const overrides = new Map<number, number>();
      for (const o of els(n, "w:lvlOverride")) {
        const start = el(o, "w:startOverride")?.attrs["w:val"];
        if (start !== undefined) overrides.set(Number(o.attrs["w:ilvl"]) || 0, Number(start) || 1);
      }
      this.numbering.set(n.attrs["w:numId"] ?? "", { abstractId: el(n, "w:abstractNumId")?.attrs["w:val"] ?? "", overrides });
    }
  }

  /** Bilder und Link-Ziele des Teils, der als Nächstes gelesen wird (Text, Kopf- oder Fußzeile) */
  setRelations(media: Map<string, Media>, links: Map<string, string>) {
    this.media = media;
    this.links = links;
  }

  setPage(page: PageSetup) {
    this.page = page;
    this.contentWidthPx = (page.width - page.marginLeft - page.marginRight) / 15;
  }

  /** Leitet die Formatvorlagen des Editors aus den Vorlagen der Datei ab (Standard und Überschrift 1 bis 3) */
  deriveStyles() {
    const normal = merge(this.docRun, this.chainRun(this.defaultParaStyle));
    this.styles.paragraph = this.styleDef(normal, DEFAULT_STYLES.paragraph, merge(this.docPara, this.chainPara(this.defaultParaStyle)));
    for (const level of [1, 2, 3] as const) {
      const id = [...this.styleMap.values()].find((s) => s.type === "paragraph" && (s.id.toLowerCase() === `heading${level}` || s.name.toLowerCase() === `heading ${level}`))?.id;
      if (!id) continue;
      const para = merge(this.docPara, this.chainPara(id));
      const def = this.styleDef(merge(this.docRun, this.chainRun(id)), DEFAULT_STYLES[`h${level}`], para);
      const numbering = this.styleNumbering(id, level, para);
      if (numbering) {
        def.numbering = numbering.def;
        // Ohne eigenen Einzug in der Vorlage gilt der der Ebene (so wirkt es in Word)
        const own = this.chainPara(id);
        if (own.indentLeft === undefined && own.firstLine === undefined) {
          def.indentLeft = numbering.para.indentLeft ?? def.indentLeft;
          def.firstLine = numbering.para.firstLine ?? def.firstLine;
        }
        this.numberedHeadings.set(level, numbering.numId);
      }
      this.styles[`h${level}`] = def;
    }
    this.deriveNoteStyle("footnote");
    this.deriveNoteStyle("endnote");
    // Die Vorlagen der Galerie (Titel, Untertitel, Zitat, ...), soweit die Datei sie enthält; sonst gelten die von Word
    for (const id of NAMED_STYLES) {
      const info = [...this.styleMap.values()].find((s) => s.type === "paragraph" && (s.name.toLowerCase() === WORD_STYLE_NAMES[id].name.toLowerCase() || s.id === WORD_STYLE_NAMES[id].id));
      if (!info) continue;
      this.styles[id] = this.styleDef(merge(this.docRun, this.chainRun(info.id)), DEFAULT_STYLES[id], merge(this.docPara, this.chainPara(info.id)));
    }
  }

  /** Die Vorlagen "Fußnotentext" und "Endnotentext"; fehlt eine, gilt wie in Word Standard in 10 pt ohne Abstand */
  private deriveNoteStyle(kind: "footnote" | "endnote") {
    const name = `${kind} text`;
    const id = kind === "footnote" ? "FootnoteText" : "EndnoteText";
    const info = [...this.styleMap.values()].find((s) => s.type === "paragraph" && (s.name.toLowerCase() === name || s.id === id));
    this.styles[kind] = info
      ? this.styleDef(merge(this.docRun, this.chainRun(info.id)), DEFAULT_STYLES[kind], merge(this.docPara, this.chainPara(info.id)))
      : { ...this.styles.paragraph, fontSize: DEFAULT_STYLES[kind].fontSize, spaceBefore: 0, spaceAfter: 0, lineSpacing: 240, numbering: null };
  }

  /** Liest die Texte der Fuß- oder Endnoten (vor dem Text, der auf sie verweist) */
  readNotes(root: XmlElement | undefined, kind: "footnote" | "endnote") {
    this.noteKind = kind;
    for (const note of els(root, `w:${kind}`)) {
      // Die Trennstriche stehen auch in dieser Datei
      if ((note.attrs["w:type"] ?? "normal") !== "normal") continue;
      const paragraphs = this.blocks(note.children, "note").filter((b) => b.type === "paragraph");
      this.notes.set(`${kind}:${note.attrs["w:id"] ?? ""}`, paragraphs.length ? paragraphs : [{ type: "paragraph" }]);
    }
  }

  /** Womit gezählt wird: die Angaben des Dokuments (settings.xml), darüber die des Abschnitts */
  noteSettings(settings: XmlElement | undefined, sectPr: XmlElement | undefined): NoteSettings {
    const read = (tag: "w:footnotePr" | "w:endnotePr", fallback: NoteNumbering): NoteNumbering => {
      const out = { ...fallback };
      for (const properties of [el(settings, tag), el(sectPr, tag)]) {
        const value = (name: string) => el(properties, name)?.attrs["w:val"];
        const fmt = value("w:numFmt");
        const format = NOTE_FORMATS.find((f) => WORD_NOTE_FORMATS[f] === fmt);
        if (format) out.format = format;
        else if (fmt !== undefined) this.flags.add("noteFormat");
        const start = Number(value("w:numStart"));
        if (Number.isInteger(start) && start >= 1 && start <= MAX_NOTE_START) out.start = start;
        const restart = value("w:numRestart");
        // "Je Abschnitt" ist bei nur einem Abschnitt dasselbe wie fortlaufend
        if (restart !== undefined) out.restartEachPage = tag === "w:footnotePr" && restart === "eachPage";
        if (value("w:pos") === "beneathText") this.flags.add("noteFormat");
      }
      return out;
    };
    return { foot: read("w:footnotePr", DEFAULT_NOTES.foot), end: read("w:endnotePr", DEFAULT_NOTES.end) };
  }

  /** Welche Vorlage der Galerie ein Absatz trägt (seine Vorlage oder eine, auf der sie beruht); null: keine */
  private namedStyleOf(styleId: string | undefined): NamedStyle | null {
    for (const s of this.chain(styleId, "paragraph").reverse()) {
      const hit = NAMED_STYLES.find((n) => s.name.toLowerCase() === WORD_STYLE_NAMES[n].name.toLowerCase());
      if (hit) return hit;
    }
    return null;
  }

  /** Die Ebenen (1 bis 3), deren Überschrift-Vorlage die Nummerierung trägt, mit der Nummerierung (numId) */
  private numberedHeadings = new Map<number, string>();

  /**
   * Die Nummerierung, die an der Vorlage einer Überschrift hängt (Mehrstufige Liste, mit der Überschrift verknüpft). Der
   * Editor kennt sie, wenn die Vorlage die Ebene `level` der Liste ist und die Zählart bekannt ist; sonst null (dann wird die
   * Nummer, wie Word sie zählt, als Text vor die Überschrift gesetzt).
   */
  private styleNumbering(styleId: string, level: number, para: ParaProps): { def: NumberingDef; para: ParaProps; numId: string } | null {
    if (!para.numId || para.numId === "0") return null;
    const num = this.numbering.get(para.numId);
    const levels = num ? this.abstracts.get(num.abstractId) : undefined;
    if (!num || !levels) return null;
    // Die Ebene: ausdrücklich im Stil, sonst die Ebene, die mit dieser Vorlage verknüpft ist
    const linked = [...levels].find(([, l]) => l.pStyle === styleId)?.[0];
    const ilvl = para.ilvl ?? linked ?? 0;
    const lvl = levels.get(ilvl);
    if (!lvl || ilvl !== level - 1) return null;
    const format = NUM_FORMAT_OF[lvl.fmt];
    if (!format || !lvl.text || lvl.text.length > MAX_NUM_TEXT) return null;
    const follow: NumFollow = lvl.suff === "space" ? "space" : lvl.suff === "nothing" ? "none" : "tab";
    const start = Math.min(MAX_NUM_START, Math.max(0, num.overrides.get(ilvl) ?? lvl.start));
    return { def: { format, text: lvl.text, start, follow }, para: lvl.para, numId: para.numId };
  }

  /** Die Absatzwerte einer Vorlage; was die Datei nicht nennt, gilt wie in Word als 0 und einfacher Zeilenabstand */
  private styleDef(run: RunProps, fallback: StyleDef, para: ParaProps): StyleDef {
    const font = run.font ? this.mapFont(run.font) : fallback.fontFamily;
    // Genaue und Mindest-Zeilenabstände kennt der Editor nicht: es bleibt der Wert von Word, mit Hinweis
    const exact = (para.lineRule ?? "auto") !== "auto";
    if (exact) this.flags.add("layout");
    return {
      numbering: null,
      indentLeft: para.indentLeft ?? 0,
      indentRight: para.indentRight ?? 0,
      firstLine: para.firstLine ?? 0,
      spaceBefore: para.before ?? 0,
      spaceAfter: para.after ?? 0,
      lineSpacing: exact ? fallback.lineSpacing : para.line ?? 240,
      fontFamily: font,
      fontSize: run.size ? clampSize(run.size) : fallback.fontSize,
      bold: run.bold ?? false,
      italic: run.italic ?? false,
      underline: run.underline ?? false,
      color: run.color ?? null,
    };
  }

  private mapFont(name: string): string {
    const known = findFont(name);
    if (known) return known.name;
    const low = name.toLowerCase();
    let to = "Calibri";
    if (SERIF.some((f) => low.includes(f))) to = "Times New Roman";
    else if (CAMBRIA_LIKE.some((f) => low.includes(f))) to = "Cambria";
    else if (MONO.some((f) => low.includes(f))) to = "Courier New";
    else if (low.startsWith("arial") || SANS.some((f) => low.includes(f))) to = "Arial";
    if (!SILENT.has(low)) this.replaced.set(name, to);
    return to;
  }

  // ---- Vorlagen auflösen

  private chain(id: string | undefined, type: string): StyleInfo[] {
    const out: StyleInfo[] = [];
    const seen = new Set<string>();
    let cur = id ? this.styleMap.get(id) : undefined;
    while (cur && !seen.has(cur.id) && out.length < 30) {
      seen.add(cur.id);
      if (cur.type === type) out.unshift(cur);
      cur = cur.basedOn ? this.styleMap.get(cur.basedOn) : undefined;
    }
    return out;
  }

  private chainRun(id: string | undefined, type = "paragraph"): RunProps {
    return this.chain(id, type).reduce<RunProps>((acc, s) => merge(acc, s.run), {});
  }

  private chainPara(id: string | undefined): ParaProps {
    return this.chain(id, "paragraph").reduce<ParaProps>((acc, s) => merge(acc, s.para), {});
  }

  // ---- Kopf- und Fußzeile, Seite

  /**
   * Kopf- oder Fußzeile: Jeder Absatz wird an seinen Tabulatoren zerlegt, die Teile kommen in die Platzhalter links, Mitte
   * und rechts. Welcher Tabulator wohin führt, bestimmen die Tabulatoren des Absatzes und seiner Vorlage (Mitte und rechter
   * Rand in der Vorlage "Kopfzeile" von Word); ohne sie gilt der erste als Mitte und der zweite als rechts. Ein Absatz ohne
   * Tabulator kommt nach seiner Ausrichtung in einen Platzhalter.
   */
  headerFooterPart(root: XmlElement | undefined, widthTwips: number): PartContent | null {
    if (!root) return null;
    const paragraphs = this.blocks(root.children, "part").filter((b) => b.type === "paragraph");
    const lines: Record<Zone, JSONContent[]> = { left: [], center: [], right: [] };
    for (const p of paragraphs) {
      const stops = ((p.attrs?.__stops as { pos: number; type: string }[] | undefined) ?? []).filter((s) => s.pos > 0);
      const align = p.attrs?.textAlign;
      let zone: Zone = align === "center" ? "center" : align === "right" ? "right" : "left";
      let tab = 0;
      const parts: Record<Zone, JSONContent[]> = { left: [], center: [], right: [] };
      for (const n of p.content ?? []) {
        if (n.type === "__tab") {
          const stop = stops[tab++];
          zone = stop ? zoneOfStop(stop, widthTwips) : stops.length ? "right" : tab === 1 ? "center" : "right";
        } else if (n.type === "__zone") zone = n.attrs?.zone as Zone;
        // ein frei positioniertes Bild: in seinen Platzhalter, ohne den des folgenden Textes zu ändern
        else if (n.type === "__float") parts[n.attrs?.zone as Zone].push(...(n.content ?? []));
        else parts[zone].push(n);
      }
      for (const z of ZONES) lines[z].push({ type: "paragraph", content: trimInline(parts[z]) });
    }
    // Leere Zeilen am Ende fallen weg
    let count = lines.left.length;
    while (count > 0 && ZONES.every((z) => !lines[z][count - 1].content?.length)) count--;
    const docs = Object.fromEntries(ZONES.map((z) => [z, count ? { type: "doc", content: lines[z].slice(0, count) } : null])) as Partial<PartContent>;
    return normalizePart(zones(docs));
  }

  // ---- Blöcke

  /** Wandelt Absätze, Listen und Tabellen um */
  blocks(children: XmlChild[], mode: Mode): JSONContent[] {
    const out: JSONContent[] = [];
    let list: ListItem[] = [];
    let held: { node: JSONContent; text: string; flags: Set<string> } | null = null;

    const flushList = () => {
      if (list.length) out.push(...this.buildLists(list));
      list = [];
    };
    const flushHeld = () => {
      if (held) out.push(held.node);
      held = null;
    };

    /** Eine Beschriftung aus einem Textfeld, die hinter das Bild gehört, das nach ihrem Absatz folgt */
    let pending: { nodes: XmlChild[]; after: number; blocks: JSONContent[] } | null = null;

    const visit = (nodes: XmlChild[]) => {
      for (let at = 0; at < nodes.length; at++) {
        const c = nodes[at];
        if (!isEl(c)) continue;
        switch (c.name) {
          case "w:p": {
            // Ein Textfeld, das nur eine Beschriftung ist (ohne Rahmen und Farbe), wird ein Absatz im Text
            const box = mode === "part" || mode === "note" ? null : this.textBoxBlocks(c, mode);
            if (box) {
              if (pending) {
                flushList();
                out.push(...(pending as { blocks: JSONContent[] }).blocks);
                pending = null;
              }
              if (box.figure) {
                // Das Bild steht im selben Absatz: der Absatz wird wie sonst gelesen. Die Beschriftung stand in Word weit unter
                // dem Absatz (unter dem Bild); die leeren Absätze danach halten diesen Platz frei, sie kommt hinter die, die bis
                // zu ihrer Höhe reichen.
                let after = at;
                if (box.offset > 0) {
                  const unit = this.emptyParagraphHeight();
                  let used = unit;
                  for (let i = at + 1; i < nodes.length; i++) {
                    const n = nodes[i];
                    if (!isEl(n)) continue;
                    if (n.name !== "w:p" || textOutside(n).trim() || findDesc(n, "w:drawing") || findDesc(n, "w:pict") || findDesc(n, "w:sectPr")) break;
                    if (used + unit > box.offset + unit / 2) break;
                    used += unit;
                    after = i;
                  }
                }
                pending = { nodes, after, blocks: box.blocks };
              } else {
                flushList();
                flushHeld();
                // Eine Beschriftung steht unter ihrem Bild: folgt in den nächsten Absätzen eins, kommt sie dahinter
                const figure = nodes.findIndex((n, i) => i > at && i <= at + 6 && isEl(n) && n.name === "w:p" && this.isFigure(n));
                if (figure > 0) pending = { nodes, after: figure, blocks: box.blocks };
                else out.push(...box.blocks);
                break;
              }
            }
            const before = new Set(this.flags);
            const res = this.paragraph(c, mode);
            if (res.dropped) {
              // Was im Verzeichnis steht (Links, Tabulatoren, Farben), wird neu aufgebaut und geht nicht verloren
              this.flags.clear();
              before.forEach((f) => this.flags.add(f));
              if (res.tocStarted && mode === "body") {
                flushList();
                const info = this.tocs[this.tocs.length - 1];
                const label = captionLabelOf(info.instr);
                const title = held as { node: JSONContent; text: string; flags: Set<string> } | null;
                info.title = title?.text.trim() || (label === null ? TOC_TITLE : null);
                let breakBefore = this.breakPending || title?.node.attrs?.pageBreakBefore === true;
                this.breakPending = false;
                if (!title) {
                  // Der Titel steht oft als gewöhnlicher Absatz davor ("Inhaltsverzeichnis"): er wird der Titel des Verzeichnisses.
                  // Ein Abbildungsverzeichnis hat oft eine Überschrift davor, die selbst im Inhaltsverzeichnis steht: sie bleibt
                  // stehen, und das Verzeichnis hat dann keinen eigenen Titel.
                  const prev = out[out.length - 1];
                  const prevText = (prev?.content ?? []).map((t) => t.text ?? "").join("").trim();
                  const named = label === null ? /^(inhaltsverzeichnis|inhaltsübersicht|inhalt|table of contents|contents)$/i.test(prevText) : /verzeichnis$|^(list of (figures|tables)|figures|tables)$/i.test(prevText);
                  if ((prev?.type === "paragraph" || (prev?.type === "heading" && label === null)) && named) {
                    out.pop();
                    info.title = prevText;
                    breakBefore ||= prev.attrs?.pageBreakBefore === true;
                  }
                }
                if (title) {
                  // Der Titel wird zum Text des Verzeichnisses: seine Farbe und Abstände gehen nicht verloren
                  this.flags.clear();
                  title.flags.forEach((f) => this.flags.add(f));
                }
                held = null;
                const attrs = { ...(label === null ? {} : { kind: "captions", label, levels: 1 }), ...(breakBefore ? { pageBreakBefore: true } : {}) };
                out.push({ type: "tableOfContents", attrs: Object.keys(attrs).length ? attrs : undefined, content: [] });
              }
              break;
            }
            if (res.tocHeading && mode === "body" && res.blocks.length === 1) {
              flushList();
              flushHeld();
              held = { node: res.blocks[0], text: res.blocks[0].content?.map((t) => t.text ?? "").join("") ?? "", flags: before };
              break;
            }
            flushHeld();
            if (res.list && mode === "note") this.flags.add("noteContent");
            if (res.list && res.blocks.length === 1 && res.blocks[0].type === "paragraph" && mode !== "part" && mode !== "note") {
              list.push({ ...res.list, paragraph: res.blocks[0] });
            } else {
              flushList();
              out.push(...res.blocks);
            }
            break;
          }
          case "w:tbl":
            flushList();
            flushHeld();
            if (mode === "body") {
              this.breakParagraph(out);
              const table = this.table(c);
              if (table) out.push(table);
            } else {
              // Der Editor hat Tabellen nur im Text, nicht in Zellen oder Kopfzeilen: der Text bleibt. Eine Tabelle aus einer
              // Zelle ohne Rahmen und Farbe (Word nimmt sie oft für ein Bild mit Beschriftung) ist nur ein Behälter: nichts geht verloren.
              if (mode === "note") this.flags.add("noteContent");
              else if (!this.isWrapper(c)) this.flags.add("nestedTable");
              for (const row of els(c, "w:tr")) for (const tc of els(row, "w:tc")) out.push(...this.blocks(tc.children, mode));
            }
            break;
          case "w:sdt":
            visit(el(c, "w:sdtContent")?.children ?? []);
            break;
          case "w:customXml":
          case "w:ins":
          case "w:moveTo":
            visit(c.children);
            break;
          case "mc:AlternateContent":
            this.flags.add("shapes");
            break;
        }
        if (pending && pending.nodes === nodes && pending.after === at) {
          flushList();
          flushHeld();
          out.push(...pending.blocks);
          pending = null;
        }
      }
    };
    visit(children);
    flushList();
    flushHeld();
    // Ein Bild kam nicht mehr: die Beschriftung steht am Ende statt zu verschwinden
    if (pending) out.push(...(pending as { blocks: JSONContent[] }).blocks);
    return out;
  }

  /** Ob die Tabelle nur eine Zelle hat und diese weder Rahmen noch Füllung: ein Behälter, dessen Inhalt in der Zelle darüber aufgeht */
  private isWrapper(tbl: XmlElement): boolean {
    const rows = els(tbl, "w:tr");
    const cells = rows.length === 1 ? els(rows[0], "w:tc") : [];
    if (cells.length !== 1) return false;
    const tcPr = el(cells[0], "w:tcPr");
    const none = (v: string | undefined) => v === undefined || v === "nil" || v === "none";
    const sides = ["w:top", "w:left", "w:bottom", "w:right"];
    const own = el(tcPr, "w:tcBorders");
    const table = el(el(tbl, "w:tblPr"), "w:tblBorders");
    let noBorders: boolean;
    if (own && sides.every((s) => el(own, s) && none(el(own, s)?.attrs["w:val"]))) noBorders = true;
    else if (table && sides.every((s) => none(el(table, s)?.attrs["w:val"]))) noBorders = true;
    else {
      // Ohne eigene Angaben gilt die Tabellenvorlage; nur die Vorlage "Normale Tabelle" hat keine Rahmen
      const style = el(el(tbl, "w:tblPr"), "w:tblStyle")?.attrs["w:val"];
      noBorders = !own && !table && (style === undefined || style === "TableNormal" || this.styleMap.get(style)?.name.toLowerCase() === "normal table");
    }
    const fill = el(tcPr, "w:shd")?.attrs["w:fill"];
    return noBorders && (fill === undefined || fill === "auto" || fill === "FFFFFF");
  }

  /** Ob der Absatz ein Bild trägt und sonst nichts (Text oder Zeichnung): eine Abbildung, zu der eine Beschriftung gehören kann */
  private isFigure(p: XmlElement): boolean {
    return !!findDesc(p, "a:blip") && !textOutside(p).trim();
  }

  /** Die Textfelder, die als Absatz gelesen wurden: sie gelten nicht noch einmal als Form */
  private readonly boxes = new Set<XmlElement>();

  /**
   * Ein Textfeld, das nur eine Beschriftung ist: allein in seinem Absatz, ohne Rahmen, ohne Farbe (oder weiß). Word hängt
   * solche Beschriftungen an ein Bild; als Textfeld hätte der Editor sie sonst nicht. Gibt die Absätze des Textfeldes zurück,
   * die an die Stelle des Absatzes treten, sonst null.
   */
  private textBoxBlocks(p: XmlElement, mode: Mode): { blocks: JSONContent[]; figure: boolean; offset: number } | null {
    const alt = findDesc(p, "mc:AlternateContent");
    const drawing = el(el(alt, "mc:Choice"), "w:drawing");
    const anchor = el(drawing, "wp:anchor");
    const wsp = findDesc(anchor, "wps:wsp");
    const box = findDesc(wsp, "w:txbxContent");
    if (!alt || !anchor || !wsp || !box || textOutside(p).trim() || !textOf(box).trim()) return null;
    if (anchor.attrs.behindDoc === "1" || findDesc(box, "w:tbl") || findDesc(box, "w:drawing") || findDesc(box, "w:pict")) return null;
    // Ohne Rahmen; Füllung keine oder weiß
    const properties = el(wsp, "wps:spPr");
    const style = el(wsp, "wps:style");
    const line = el(properties, "a:ln");
    if (line ? !el(line, "a:noFill") : style && el(style, "a:lnRef")?.attrs.idx !== "0") return null;
    if (el(properties, "a:gradFill") || el(properties, "a:blipFill") || el(properties, "a:pattFill")) return null;
    const solid = el(properties, "a:solidFill");
    if (solid ? drawingColor(solid, this.theme) !== "FFFFFF" : !el(properties, "a:noFill") && style && el(style, "a:fillRef")?.attrs.idx !== "0") return null;

    // In der Mitte der Spalte wie das Bild darüber: die Beschriftung wird mittig gesetzt
    const horizontal = el(anchor, "wp:positionH");
    const align = el(horizontal, "wp:align");
    const posOffset = el(horizontal, "wp:posOffset");
    const offset = posOffset ? Number(textOf(posOffset)) / 9525 : NaN;
    const width = (Number(el(anchor, "wp:extent")?.attrs.cx) || 0) / 9525;
    const centered = align ? textOf(align).trim() === "center" : Number.isFinite(offset) && width > 0 && Math.abs(offset + width / 2 - this.contentWidthPx / 2) < 8;

    const blocks: JSONContent[] = [];
    for (const inner of els(box, "w:p")) {
      for (const b of this.paragraph(inner, mode).blocks) {
        if (centered && (b.type === "paragraph" || b.type === "heading") && !b.attrs?.textAlign) b.attrs = { ...b.attrs, textAlign: "center" };
        blocks.push(b);
      }
    }
    if (!blocks.length) return null;
    this.boxes.add(alt);
    const down = el(el(anchor, "wp:positionV"), "wp:posOffset");
    return { blocks, figure: figureOutside(p), offset: down ? Number(textOf(down)) / 9525 || 0 : 0 };
  }

  /** Wie hoch ein leerer Absatz in Standard ungefähr ist (px): eine Zeile samt Abstand danach */
  private emptyParagraphHeight(): number {
    const st = this.styles.paragraph;
    return ((st.fontSize * 96) / 72) * 1.22 * (st.lineSpacing / 240) + st.spaceAfter / 15;
  }

  /** Steht ein Seitenumbruch aus und der nächste Block kann ihn nicht tragen (Tabelle, Liste): ein leerer Absatz trägt ihn */
  private breakParagraph(out: JSONContent[]): void {
    if (!this.breakPending) return;
    this.breakPending = false;
    out.push({ type: "paragraph", attrs: { pageBreakBefore: true } });
  }

  /** Die Verzeichnisse aus den Überschriften bzw. Beschriftungen des Textes (Inhalts- und Abbildungsverzeichnis) */
  fillToc(content: JSONContent[]): void {
    const headings: { level: number; text: string }[] = [];
    for (const b of content) {
      if (b.type !== "heading") continue;
      const text = (b.content ?? []).map((t) => t.text ?? "").join("").trim();
      if (text) headings.push({ level: Math.min(3, Math.max(1, Number(b.attrs?.level) || 1)), text });
    }
    let next = 0;
    for (const b of content) {
      if (b.type !== "tableOfContents") continue;
      const info = this.tocs[next++];
      const label = typeof b.attrs?.label === "string" && b.attrs.kind === "captions" ? b.attrs.label : null;
      const options = tocFrom(info?.instr ?? "", info?.leader ?? null);
      // Nur was von der Vorgabe abweicht, steht am Block
      const changed = Object.fromEntries(Object.entries(options).filter(([k, v]) => v !== DEFAULT_TOC[k as keyof TocOptions] && !(label !== null && k === "levels")));
      if (Object.keys(changed).length) b.attrs = { ...b.attrs, ...changed };
      let shown: { level: number; text: string; index: number }[];
      let empty = TOC_EMPTY;
      if (label !== null) {
        // Die Beschriftungen stehen mit ihrer Nummer im Text; der Eintrag ist der ganze Absatz
        shown = captionParagraphs(content, label).map((text, index) => ({ level: 1, text, index }));
        empty = `Es wurden keine Einträge für das ${captionListTitle(label)} gefunden.`;
      } else {
        // `index` zählt über alle Überschriften, auch die, deren Ebene das Verzeichnis nicht zeigt
        shown = headings.map((h, i) => ({ ...h, index: i })).filter((h) => h.level <= options.levels);
      }
      const title = info?.title ?? (label === null ? TOC_TITLE : "");
      b.content = [
        { type: "tocTitle", ...(title ? { content: [{ type: "text", text: title }] } : {}) },
        ...(shown.length
          ? shown.map((h) => ({ type: "tocEntry", attrs: { level: h.level, page: null, index: h.index }, content: [{ type: "text", text: h.text }] }))
          : [{ type: "tocEntry", attrs: { level: 0, page: null, index: 0 }, content: [{ type: "text", text: empty }] }]),
      ];
    }
  }

  /**
   * Die Nummer einer nummerierten Überschrift ("1.2"): Der Editor kennt keine automatische Nummerierung von Überschriften,
   * also wird die Nummer, wie Word sie zählt, als Text vor die Überschrift gesetzt.
   */
  private headingLabel(numId: string, ilvl: number): string {
    const num = this.numbering.get(numId);
    const levels = num ? this.abstracts.get(num.abstractId) : undefined;
    const level = levels?.get(ilvl);
    if (!num || !levels || !level || level.fmt === "bullet" || level.fmt === "none" || !level.text) return "";
    const start = (l: number) => num.overrides.get(l) ?? levels.get(l)?.start ?? 1;
    const counters = this.headingCounters.get(numId) ?? [];
    for (let l = 0; l < ilvl; l++) counters[l] ??= start(l);
    counters[ilvl] = counters[ilvl] === undefined ? start(ilvl) : counters[ilvl] + 1;
    counters.length = ilvl + 1;
    this.headingCounters.set(numId, counters);
    return level.text.replace(/%(\d)/g, (_, d: string) => formatNumber(counters[Number(d) - 1] ?? 1, levels.get(Number(d) - 1)?.fmt ?? "decimal")).trim();
  }

  // ---- Listen

  private levelInfo(numId: string, ilvl: number): { ordered: boolean; start: number } | null {
    const num = this.numbering.get(numId);
    if (!num) return null;
    const lvl = this.abstracts.get(num.abstractId)?.get(ilvl);
    if (!lvl) return null;
    return { ordered: lvl.fmt !== "bullet" && lvl.fmt !== "none", start: num.overrides.get(ilvl) ?? lvl.start };
  }

  /** Eine Folge von Listenabsätzen als verschachtelte Listen */
  private buildLists(items: ListItem[]): JSONContent[] {
    const out: JSONContent[] = [];
    interface Open {
      node: JSONContent;
      ordered: boolean;
    }
    const stack: Open[] = [];
    const makeList = (item: ListItem): Open => {
      const key = `${item.numId}:${item.ilvl}`;
      // Word zählt Nummern über unterbrochene Listen hinweg weiter; tiefere Ebenen fangen wieder an
      const start = item.start + (this.counters.get(key) ?? 0);
      const node: JSONContent = item.ordered ? { type: "orderedList", attrs: start !== 1 ? { start } : undefined, content: [] } : { type: "bulletList", content: [] };
      return { node, ordered: item.ordered };
    };

    for (const item of items) {
      const target = Math.min(item.ilvl, stack.length);
      while (stack.length > target + 1) stack.pop();
      if (stack.length === target + 1 && stack[target].ordered !== item.ordered) {
        stack.pop();
      }
      if (stack.length === target) {
        const open = makeList(item);
        if (target === 0) out.push(open.node);
        else {
          const parentItems = stack[target - 1].node.content!;
          parentItems[parentItems.length - 1].content!.push(open.node);
        }
        stack.push(open);
      }
      stack[target].node.content!.push({ type: "listItem", content: [item.paragraph] });
      const key = `${item.numId}:${item.ilvl}`;
      this.counters.set(key, (this.counters.get(key) ?? 0) + 1);
      for (let l = item.ilvl + 1; l <= 8; l++) this.counters.delete(`${item.numId}:${l}`);
    }
    return out;
  }

  // ---- Absätze

  /** Die Tabulatoren eines Absatzes: die der Vorlagen, dann die des Absatzes; "clear" entfernt einen */
  private tabStops(styleId: string | undefined, pPr: XmlElement | undefined): { pos: number; type: string; leader?: string }[] {
    const map = new Map<number, { type: string; leader?: string }>();
    const apply = (tabs?: { pos: number; type: string; leader?: string }[]) => {
      for (const t of tabs ?? []) {
        if (t.type === "clear") map.delete(t.pos);
        else map.set(t.pos, { type: t.type, leader: t.leader });
      }
    };
    for (const s of this.chain(styleId, "paragraph")) apply(s.para.tabs);
    apply(readPara(pPr).tabs);
    return [...map].map(([pos, t]) => ({ pos, ...t })).sort((x, y) => x.pos - y.pos);
  }

  /** Die Tabstopps des Absatzes im Modell des Editors. Senkrechte Striche ("bar") zeichnet der Editor nicht. */
  private tabStopsOf(styleId: string | undefined, pPr: XmlElement | undefined): TabStop[] | null {
    const stops: TabStop[] = [];
    for (const t of this.tabStops(styleId, pPr)) {
      if (t.type === "bar") {
        this.flags.add("tabBar");
        continue;
      }
      // Einen Tabstopp ganz links oder außerhalb des Bereichs, den Word zulässt, gibt es im Editor nicht
      const type: TabKind = t.type === "center" ? "center" : t.type === "right" || t.type === "end" ? "right" : t.type === "decimal" ? "decimal" : "left";
      const leader: TabLeader = t.leader === "dot" || t.leader === "middleDot" ? "dot" : t.leader === "hyphen" ? "hyphen" : t.leader === "underscore" || t.leader === "heavy" ? "underscore" : "none";
      stops.push({ pos: t.pos, type, leader });
    }
    return cleanTabStops(stops);
  }

  private paragraph(p: XmlElement, mode: Mode): ParagraphResult {
    const pPr = el(p, "w:pPr");
    const direct = readPara(pPr);
    this.paraHasText = !!textOutside(p).trim();
    const styleId = el(pPr, "w:pStyle")?.attrs["w:val"] ?? this.defaultParaStyle;
    const style = this.styleMap.get(styleId);
    const para = merge(merge(merge(this.docPara, this.cellPara), this.chainPara(styleId)), direct);
    const tocHeading = styleId === "TOCHeading" || style?.name.toLowerCase() === "toc heading";

    // Ein Abschnittswechsel auf eine neue Seite wirkt nach diesem Absatz; "Seitenumbruch davor" gilt für ihn selbst
    const sect = el(pPr, "w:sectPr");
    const sectionBreak = !!sect && (el(sect, "w:type")?.attrs["w:val"] ?? "nextPage") !== "continuous";
    if (mode === "body" && para.pageBreakBefore) this.breakPending = true;

    // Überschrift: aus dem Namen der Vorlage oder der Gliederungsebene
    let level: number | undefined;
    const nameMatch = /^heading (\d)$/.exec(style?.name.toLowerCase() ?? "");
    if (nameMatch) level = Number(nameMatch[1]);
    else if (para.outline !== undefined && para.outline <= 8) level = para.outline + 1;
    if (tocHeading) level = undefined;
    let kind: "paragraph" | "heading" = "paragraph";
    if (level && level <= 3 && mode === "body") kind = "heading";
    else if (level && level > 3 && mode === "body") this.flags.add("heading4");

    // Titel, Untertitel, Zitat, ... bleiben, was sie sind: der Absatz nennt die Vorlage, Abweichungen davon stehen am Text
    const named = kind === "paragraph" && mode !== "part" && mode !== "note" ? this.namedStyleOf(styleId) : null;
    const base = mode === "note" ? this.styles[this.noteKind] : kind === "heading" ? this.styles[`h${level}` as "h1"] : named ? this.styles[named] : this.styles.paragraph;
    const paraRun = merge(merge(this.docRun, this.cellRun), this.chainRun(styleId));
    const insideToc = this.fields.some((f) => f.kind === "toc");
    this.tocStarted = false;

    const numbered = !!para.numId && para.numId !== "0" && kind !== "heading" && !!this.levelInfo(para.numId, para.ilvl ?? 0);
    // Bilder stehen in Word in Absätzen mit einfachem Zeilenabstand (der Export schreibt sie so); das ist keine Abweichung
    const own = findDesc(p, "pic:pic") || findDesc(p, "v:imagedata") ? {} : this.paraOverrides(para, base, mode, numbered);
    const attrs = (extra?: Record<string, unknown>) => {
      const a: Record<string, unknown> = { ...extra, ...own };
      if (named) a.paraStyle = named;
      if (para.align && para.align !== "left") a.textAlign = para.align;
      if (mode === "part") a.__stops = this.tabStops(styleId, pPr);
      else {
        const tabStops = this.tabStopsOf(styleId, pPr);
        if (tabStops) a.tabStops = tabStops;
      }
      // Auch ein Listeneintrag trägt den Umbruch selbst: ein leerer Absatz davor stünde auf der neuen Seite
      if (this.breakPending && mode === "body" && !insideToc && !this.tocStarted) {
        a.pageBreakBefore = true;
        this.breakPending = false;
      }
      return Object.keys(a).length ? a : undefined;
    };
    const walk: Walk = {
      base,
      paraRun,
      mode,
      blocks: [],
      inline: [],
      shapes: [],
      bookmarks: [],
      flush: () => {
        if (!walk.inline.length) return;
        walk.blocks.push(kind === "heading" ? { type: "heading", attrs: attrs({ level }), content: walk.inline } : { type: "paragraph", attrs: attrs(), content: walk.inline });
        walk.inline = [];
      },
    };
    // Nummerierte Überschrift: Hängt die Nummerierung an der Vorlage, zählt der Editor sie selbst. Sonst wird die Nummer, wie
    // Word sie zählt, Text vor der Überschrift.
    const styleNumId = kind === "heading" ? this.numberedHeadings.get(level!) : undefined;
    if (styleNumId !== undefined && para.numId !== styleNumId) this.flags.add("numbering");
    if (kind === "heading" && para.numId && para.numId !== "0" && styleNumId === undefined) {
      const label = this.headingLabel(para.numId, Math.min(para.ilvl ?? 0, 8));
      if (label) {
        this.addText(walk, `${label} `, []);
        walk.trimLead = true;
      }
    }
    this.inlineChildren(p.children, walk, attrs);
    walk.flush();
    if (walk.blocks.length === 0) walk.blocks.push(kind === "heading" ? { type: "heading", attrs: attrs({ level }) } : { type: "paragraph", attrs: attrs() });
    if (walk.shapes.length || walk.bookmarks.length) {
      let anchor = walk.blocks.find((b) => b.type === "paragraph" || b.type === "heading");
      if (!anchor) walk.blocks.unshift((anchor = { type: "paragraph", attrs: attrs() }));
      anchor.attrs = { ...anchor.attrs, ...(walk.shapes.length ? { shapes: walk.shapes } : {}), ...(walk.bookmarks.length ? { bookmarks: walk.bookmarks } : {}) };
    }

    // Liste?
    let list: ParagraphResult["list"];
    if (para.numId && para.numId !== "0") {
      if (kind !== "heading") {
        const info = this.levelInfo(para.numId, para.ilvl ?? 0);
        if (info) list = { numId: para.numId, ilvl: Math.min(para.ilvl ?? 0, 8), ordered: info.ordered, start: info.start };
      }
    }

    if (sectionBreak && mode === "body") this.breakPending = true;
    // Ein Verzeichnis fängt an: es bekommt seinen Platz in der Reihenfolge; das Füllzeichen nennt der erste seiner Einträge
    if (this.tocStarted && mode === "body") this.tocs.push({ instr: this.tocInstr, leader: null, title: null });
    const current = this.tocs[this.tocs.length - 1];
    if ((insideToc || this.tocStarted) && mode === "body" && current && current.leader === null) current.leader = leaderOf(pPr);
    return { blocks: walk.blocks, list, dropped: insideToc || this.tocStarted, tocStarted: this.tocStarted, tocHeading };
  }

  /**
   * Was der Absatz an Abständen, Zeilenabstand und Einzügen anders hat, als der Editor es bei seiner Vorlage zeigt. In
   * Tabellenzellen zeigt er keinen Abstand und einfachen Zeilenabstand, in Listen keinen Abstand zwischen den Einträgen und
   * den Einzug der Liste. Kopf- und Fußzeile kennen keine eigenen Werte: dort gibt es einen Hinweis.
   */
  private paraOverrides(para: ParaProps, base: StyleDef, mode: Mode, listItem: boolean): ParaFormat {
    const exact = (para.lineRule ?? "auto") !== "auto";
    if (exact) this.flags.add("layout");
    const tight = mode === "cell" || mode === "part";
    const have = {
      spaceBefore: para.before ?? 0,
      spaceAfter: para.after ?? 0,
      lineSpacing: exact ? undefined : (para.line ?? 240),
      indentLeft: para.indentLeft ?? 0,
      indentRight: para.indentRight ?? 0,
      firstLine: para.firstLine ?? 0,
    };
    const want = {
      spaceBefore: tight ? 0 : base.spaceBefore,
      spaceAfter: tight ? 0 : base.spaceAfter,
      lineSpacing: tight ? 240 : base.lineSpacing,
      indentLeft: mode === "part" ? 0 : base.indentLeft,
      indentRight: mode === "part" ? 0 : base.indentRight,
      firstLine: mode === "part" ? 0 : base.firstLine,
    };
    if (listItem) {
      // Ohne "Listenabsatz" (kein Abstand zwischen gleichen Absätzen) steht der Abstand auch zwischen den Einträgen
      want.spaceBefore = 0;
      want.spaceAfter = 0;
      if (para.contextual) have.spaceBefore = have.spaceAfter = 0;
      have.indentLeft = want.indentLeft;
      have.indentRight = want.indentRight;
      have.firstLine = want.firstLine;
    }
    const own: ParaFormat = {};
    for (const key of PARA_KEYS) {
      const value = cleanPara(key, have[key]);
      if (value !== null && value !== want[key]) own[key] = value;
    }
    if (mode === "part" && Object.keys(own).length) {
      this.flags.add("layout");
      return {};
    }
    return own;
  }

  /** Die Auszeichnungen eines Laufs: nur, was von der Vorlage des Absatzes abweicht */
  private marks(eff: RunProps, w: Walk): Mark[] {
    const base = w.base;
    const marks: Mark[] = [];
    if ((eff.bold ?? false) && !base.bold) marks.push({ type: "bold" });
    if ((eff.italic ?? false) && !base.italic) marks.push({ type: "italic" });
    if ((eff.underline ?? false) && !base.underline) marks.push({ type: "underline" });
    const style: Record<string, unknown> = {};
    if (eff.font) {
      const font = this.mapFont(eff.font);
      if (font !== base.fontFamily) style.fontFamily = font;
    }
    if (eff.size) {
      const size = clampSize(eff.size);
      if (size !== base.fontSize) style.fontSize = size;
    }
    if (eff.bold === false && base.bold) style.boldOff = true;
    if (eff.italic === false && base.italic) style.italicOff = true;
    // Schwarz und "Automatisch" sind null; weicht das von einer farbigen Vorlage ab, gilt ausdrücklich "Automatisch"
    if (eff.color !== undefined && eff.color !== base.color) style.color = eff.color ?? AUTO_COLOR;
    if (Object.keys(style).length) marks.push({ type: "textStyle", attrs: style });

    if (eff.strike) marks.push({ type: "strike" });
    if (eff.script) marks.push({ type: eff.script });
    const highlight = eff.highlight ?? eff.shade;
    if (highlight) marks.push({ type: "highlight", attrs: { color: highlight } });
    const link = this.currentLink(w);
    if (link) marks.push({ type: "link", attrs: { href: link } });
    if (eff.caps) this.flags.add("caps");
    return marks;
  }

  private currentLink(w: Walk): string | undefined {
    for (let i = this.fields.length - 1; i >= 0; i--) if (this.fields[i].phase === "result" && this.fields[i].link) return this.fields[i].link;
    return w.link;
  }

  /** Das Ziel eines Querverweises (REF oder PAGEREF mit \h): ein Link auf das Lesezeichen. Der Text bleibt fest, folgen lässt sich der Verweis. */
  private refLink(instr: string): string | undefined {
    const m = /^\s*(?:REF|PAGEREF)\s+("?)([^\s"\\]+)\1(.*)$/is.exec(instr);
    if (!m || !/\\h\b/i.test(m[3]) || !isBookmarkName(m[2]) || m[2].startsWith("_Toc") || !this.existing.has(m[2])) return undefined;
    return `#${m[2]}`;
  }

  /** Das Ziel eines Links, wenn Schreiber ihm folgen darf; sonst eine Meldung */
  private safeLink(url: string | undefined): string | undefined {
    if (isSafeLink(url)) return url;
    this.flags.add("badLinks");
    return undefined;
  }

  /** Das Ziel aus der Feldanweisung `HYPERLINK "…"`; ein reiner Sprung im Dokument (`\l`) hat keines */
  private fieldLink(instr: string): string | undefined {
    if (!/^\s*HYPERLINK\b/i.test(instr)) return undefined;
    const url = /^\s*HYPERLINK\s+"([^"]*)"/i.exec(instr)?.[1] ?? /^\s*HYPERLINK\s+([^\s\\"]+)/i.exec(instr)?.[1];
    if (url) return this.safeLink(url);
    this.flags.add("internalLinks");
    return undefined;
  }

  private addText(w: Walk, text: string, marks: Mark[]) {
    if (w.trimLead) {
      text = text.replace(/^\s+/, "");
      if (text) w.trimLead = false;
    }
    if (!text) return;
    const last = w.inline[w.inline.length - 1];
    if (last?.type === "text" && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += text;
    else w.inline.push(marks.length ? { type: "text", text, marks } : { type: "text", text });
  }

  /** Ob gerade Text ausgegeben werden darf (nicht in der Anweisung eines Feldes, nicht im Ergebnis von Seitenzahl oder Verzeichnis) */
  private get visible(): boolean {
    return !this.fields.some((f) => f.phase === "instr" || f.kind !== "other");
  }

  private inlineChildren(children: XmlChild[], w: Walk, attrs: (extra?: Record<string, unknown>) => Record<string, unknown> | undefined) {
    for (const c of children) {
      if (!isEl(c)) continue;
      switch (c.name) {
        case "w:r":
          this.run(c, w, attrs);
          break;
        case "w:hyperlink": {
          const rid = c.attrs["r:id"];
          const before = w.link;
          if (rid) {
            const url = this.links.get(rid);
            const anchor = c.attrs["w:anchor"];
            w.link = this.safeLink(url && anchor && !url.includes("#") ? `${url}#${anchor}` : url);
          } else if (c.attrs["w:anchor"]) {
            // Ein Verweis auf eine Stelle im Dokument; die Stelle ist das Lesezeichen im Absatz. Die Ziele von Verzeichnissen
            // (_Toc…) gibt es im Editor nicht: dort baut der Editor die Einträge selbst auf.
            const name = c.attrs["w:anchor"];
            if (isBookmarkName(name) && !name.startsWith("_Toc") && this.existing.has(name) && w.mode !== "part" && w.mode !== "note") w.link = `#${name}`;
            else this.flags.add("internalLinks");
          }
          this.inlineChildren(c.children, w, attrs);
          w.link = before;
          break;
        }
        case "w:bookmarkStart": {
          const name = c.attrs["w:name"];
          if (w.mode !== "part" && w.mode !== "note" && this.targets.has(name ?? "") && isBookmarkName(name) && !w.bookmarks.includes(name)) w.bookmarks.push(name);
          break;
        }
        case "w:ins":
        case "w:moveTo":
          this.flags.add("tracked");
          this.inlineChildren(c.children, w, attrs);
          break;
        case "w:del":
        case "w:moveFrom":
          this.flags.add("tracked");
          break;
        case "w:smartTag":
        case "w:customXml":
        case "w:sdt":
        case "w:sdtContent":
        case "w:bdo":
        case "w:dir":
          this.inlineChildren(c.name === "w:sdt" ? (el(c, "w:sdtContent")?.children ?? []) : c.children, w, attrs);
          break;
        case "w:fldSimple": {
          const kind = this.classify(c.attrs["w:instr"] ?? "", w.mode);
          if (kind === "toc") {
            this.tocStarted = true;
            this.tocInstr = c.attrs["w:instr"] ?? "";
          }
          if (kind === "page" || kind === "pages") {
            if (this.visible) this.fieldNode(kind, c, w);
          } else if (kind === "seq") {
            if (this.visible) this.captionNode(c.attrs["w:instr"] ?? "", el(c, "w:r") ?? c, w);
          } else if (kind === "other") {
            const instr = c.attrs["w:instr"] ?? "";
            const before = w.link;
            if (/^\s*HYPERLINK\b/i.test(instr)) w.link = this.fieldLink(instr);
            else {
              this.flags.add("fields");
              w.link = this.refLink(instr) ?? w.link;
            }
            this.inlineChildren(c.children, w, attrs);
            w.link = before;
          }
          break;
        }
        case "w:commentRangeStart":
          this.flags.add("comments");
          break;
        case "mc:AlternateContent":
          if (!this.boxes.has(c)) this.flags.add("shapes");
          break;
      }
    }
  }

  private classify(instr: string, mode: Mode = "body"): FieldState["kind"] {
    const word = instr.trim().split(/\s+/)[0]?.toUpperCase();
    // Seitenzahlen gibt es nur im Text und in Kopf- und Fußzeile
    if (word === "PAGE" && mode !== "note") return "page";
    if (word === "NUMPAGES" && mode !== "note") return "pages";
    // Das Inhaltsverzeichnis und das Abbildungsverzeichnis (\c) werden neu aufgebaut; Verzeichnisse nach Formatvorlagen (\t),
    // Beschriftungen ohne Nummer (\a) und Lesezeichen (\b) bleiben, wie sie sind
    if (word === "TOC" && !/\\[tab]\b/.test(instr)) return "toc";
    // Die Zahl einer Beschriftung (Abbildung 1) zählt der Editor selbst
    if (word === "SEQ" && mode !== "part" && mode !== "note" && seqLabel(instr)) return "seq";
    return "other";
  }

  /** Die Zahl einer Beschriftung als Feld des Editors; das zwischengespeicherte Ergebnis der Datei wird nicht übernommen */
  private captionNode(instr: string, run: XmlElement, w: Walk) {
    const label = seqLabel(instr);
    if (!label) return;
    const n = (this.seq.get(label) ?? 0) + 1;
    this.seq.set(label, n);
    const eff = merge(w.paraRun, readRun(el(run, "w:rPr"), this.theme));
    const marks = this.marks(eff, w);
    w.inline.push({ type: "captionNumber", attrs: { label, n }, ...(marks.length ? { marks } : {}) });
  }

  private fieldNode(kind: "page" | "pages", run: XmlElement, w: Walk) {
    const eff = merge(w.paraRun, readRun(el(run, "w:rPr"), this.theme));
    const marks = this.marks(eff, w);
    w.inline.push({ type: kind === "page" ? "pageNumber" : "pageCount", ...(marks.length ? { marks } : {}) });
  }

  private run(r: XmlElement, w: Walk, attrs: (extra?: Record<string, unknown>) => Record<string, unknown> | undefined) {
    const direct = readRun(el(r, "w:rPr"), this.theme);
    const charStyle = el(el(r, "w:rPr"), "w:rStyle")?.attrs["w:val"];
    let fromStyle = this.chainRun(charStyle, "character");
    // Die Vorlage "Hyperlink" (blau, unterstrichen) zeigt der Editor bei einem Link selbst
    if (this.currentLink(w) && this.styleMap.get(charStyle ?? "")?.name.toLowerCase() === "hyperlink") fromStyle = { ...fromStyle, color: undefined, underline: undefined };
    const eff = merge(merge(w.paraRun, fromStyle), direct);
    if (eff.hidden) {
      if (textOf(r).trim()) this.flags.add("hidden");
      return;
    }
    let marks: Mark[] | null = null;
    const markList = () => (marks ??= this.marks(eff, w));

    for (const c of r.children) {
      if (!isEl(c)) continue;
      switch (c.name) {
        case "w:t":
          if (this.visible) this.addText(w, textOf(c), markList());
          break;
        case "w:tab":
          if (this.visible) {
            if (w.mode === "part") w.inline.push({ type: "__tab" });
            // Sonst ein Tabulatorzeichen; wohin es springt, bestimmen die Tabstopps des Absatzes (Attribut tabStops)
            else this.addText(w, "\t", markList());
          }
          break;
        case "w:ptab":
          // Absoluter Tabulator (Kopf- und Fußzeilen aus Word: Mitte und rechts)
          if (this.visible && w.mode === "part") {
            const a = c.attrs["w:alignment"];
            w.inline.push({ type: "__zone", attrs: { zone: a === "center" ? "center" : a === "right" ? "right" : "left" } });
          }
          break;
        case "w:noBreakHyphen":
          if (this.visible) this.addText(w, "-", markList());
          break;
        case "w:br":
        case "w:cr":
          if (c.attrs["w:type"] === "column") this.flags.add("columnbreak");
          else if (c.attrs["w:type"] === "page") {
            // Was danach kommt, beginnt eine neue Seite; steht der Umbruch allein im Absatz, bleibt dieser leer auf der alten Seite
            if (w.mode === "body" && this.visible) {
              const had = w.inline.length > 0;
              w.flush();
              if (!had && w.blocks.length === 0) w.blocks.push({ type: "paragraph", attrs: attrs() });
              this.breakPending = true;
            }
          } else if (this.visible) w.inline.push({ type: "hardBreak" });
          break;
        case "w:instrText": {
          const top = this.fields[this.fields.length - 1];
          if (top && top.phase === "instr") {
            top.instr += textOf(c);
            top.kind = this.classify(top.instr, w.mode);
            if (top.kind === "toc") {
              this.tocStarted = true;
              this.tocInstr = top.instr;
            }
          }
          break;
        }
        case "w:fldChar": {
          const type = c.attrs["w:fldCharType"];
          if (type === "begin") this.fields.push({ instr: "", phase: "instr", kind: "other" });
          else if (type === "separate") {
            const top = this.fields[this.fields.length - 1];
            if (top) {
              top.phase = "result";
              if (top.kind === "other") {
                if (/^\s*HYPERLINK\b/i.test(top.instr)) top.link = this.fieldLink(top.instr);
                else {
                  this.flags.add("fields");
                  top.link = this.refLink(top.instr);
                }
              }
              // Seitenzahl und Seitenanzahl: das Feld selbst, nicht sein zwischengespeichertes Ergebnis
              const outer = this.fields.slice(0, -1).every((f) => f.phase === "result" && f.kind === "other");
              if ((top.kind === "page" || top.kind === "pages") && outer) this.fieldNode(top.kind, r, w);
              if (top.kind === "seq" && outer) this.captionNode(top.instr, r, w);
            }
          } else if (type === "end") this.fields.pop();
          // Ab hier kann ein anderer Link gelten
          marks = null;
          break;
        }
        case "w:drawing":
        case "w:pict":
          if (this.visible) {
            const shape = c.name === "w:drawing" && findDesc(c, "wps:wsp") ? this.shape(c, w) : null;
            if (shape) {
              w.shapes.push(shape);
              break;
            }
            const image = this.image(c, w);
            if (image?.type === "__shape") {
              // Ein frei stehendes Bild hängt wie eine Form am Absatz
              w.shapes.push(image.attrs!.shape as Shape);
              break;
            }
            if (image && w.mode === "note") this.flags.add("noteContent");
            else if (image && w.mode === "part") w.inline.push(image);
            else if (image) {
              w.flush();
              w.blocks.push({ ...image, attrs: { ...image.attrs, ...attrs() } });
            }
          }
          break;
        case "w:footnoteReference":
        case "w:endnoteReference": {
          if (!this.visible || (w.mode !== "body" && w.mode !== "cell")) break;
          const kind = c.name === "w:endnoteReference" ? "endnote" : "footnote";
          const content = this.notes.get(`${kind}:${c.attrs["w:id"] ?? ""}`);
          if (!content) {
            this.flags.add("footnotes");
            break;
          }
          if (c.attrs["w:customMarkFollows"]) this.flags.add("noteFormat");
          // Hochgestellt ist die Nummer immer; was darüber hinaus am Zeichen steht (Schrift, Größe), bleibt
          const own = markList().filter((m) => m.type !== "superscript" && m.type !== "subscript" && m.type !== "link");
          const n = ++this.noteCount[kind];
          const fid = `fn-w${this.noteCount.footnote + this.noteCount.endnote}`;
          w.inline.push({ type: "footnote", attrs: { fid, n, content, ...(kind === "endnote" ? { end: true } : {}) }, ...(own.length ? { marks: own } : {}) });
          break;
        }
        case "w:commentReference":
          this.flags.add("comments");
          break;
        case "w:object":
          this.flags.add("shapes");
          break;
        case "mc:AlternateContent": {
          // Ein Textfeld, das schon als Absatz gelesen wurde, ist erledigt
          if (this.boxes.has(c)) break;
          // Die neue Fassung (Choice) einer Zeichnung; die alte (Fallback) ist dieselbe noch einmal
          const drawing = el(el(c, "mc:Choice"), "w:drawing");
          const shape = drawing && this.visible ? this.shape(drawing, w) : null;
          if (shape) w.shapes.push(shape);
          else this.flags.add("shapes");
          break;
        }
      }
    }
  }

  // ---- Formen

  /**
   * Eine frei verankerte Form, die Schreiber kennt (shapes.ts): einfarbig oder gar nicht gefüllt, nicht gedreht, ohne
   * Text; sonst null. Die senkrechte Lage muss sich auf den Absatz beziehen, waagrecht gehen Papier, Ränder und Spalte.
   */
  private shape(drawing: XmlElement, w: Walk): Shape | null {
    const anchor = el(drawing, "wp:anchor");
    const wsp = findDesc(anchor, "wps:wsp");
    if (!anchor || !wsp || w.mode !== "body") return null;
    const txbx = findDesc(wsp, "w:txbxContent");
    // Bilder und Tabellen in einem Textfeld kennt der Editor nicht; Text ja
    if (txbx && (findDesc(txbx, "w:drawing") || findDesc(txbx, "w:pict") || findDesc(txbx, "w:tbl"))) return null;
    const content = txbx ? this.textOfBox(txbx) : null;
    const properties = el(wsp, "wps:spPr");
    const preset = el(properties, "a:prstGeom")?.attrs.prst;
    const straight = preset === "line" || preset === "straightConnector1";
    if (!straight && !isShapeKind(preset)) return null;
    // Eine Linie hat keinen Text
    if (straight && content) return null;
    const xfrm = el(properties, "a:xfrm");
    if (Number(xfrm?.attrs.rot)) return null;
    let flipH = xfrm?.attrs.flipH === "1" || xfrm?.attrs.flipH === "true";
    let flipV = xfrm?.attrs.flipV === "1" || xfrm?.attrs.flipV === "true";
    const extent = el(anchor, "wp:extent");
    const width = (Number(extent?.attrs.cx) || 0) / 9525;
    let height = (Number(extent?.attrs.cy) || 0) / 9525;
    // Ein Textfeld, das sich seinem Text anpasst (spAutoFit), hat in der Datei oft keine Höhe: aus dem Text geschätzt
    if (content && width > 0 && height < 1) height = estimateHeight(content.fields, width);

    // Kontur: die eigene Angabe, sonst die aus der Formart ("style"), deren Stärke aus dem Design kommt
    const line = el(properties, "a:ln");
    const style = el(wsp, "wps:style");
    const lineRef = el(style, "a:lnRef");
    const themed = lineRef && lineRef.attrs.idx !== "0" ? lineRef : undefined;
    const stroke = el(line, "a:noFill") ? null : drawingColor(el(line, "a:solidFill") ?? themed, this.theme);
    const themeWidth = themed?.attrs.idx === "1" ? 6350 : themed?.attrs.idx === "3" ? 19050 : themed ? 12700 : 9525;
    const strokeWidth = (Number(line?.attrs.w) || themeWidth) / 9525;

    let kind: ShapeKind;
    let fill: string | null = null;
    if (straight) {
      const arrow = (name: string) => (el(line, name)?.attrs.type ?? "none") !== "none";
      const head = arrow("a:headEnd");
      const tail = arrow("a:tailEnd");
      kind = head && tail ? "lineDouble" : head || tail ? "lineArrow" : "line";
      // Unsere Pfeilspitze sitzt am Ende: eine am Anfang dreht die Linie um
      if (head && !tail) [flipH, flipV] = [!flipH, !flipV];
      if (!stroke || (width <= 0 && height <= 0)) return null;
    } else {
      kind = preset as ShapeKind;
      if (el(properties, "a:gradFill") || el(properties, "a:blipFill") || el(properties, "a:pattFill")) return null;
      if (!el(properties, "a:noFill")) {
        const own = el(properties, "a:solidFill");
        const fillRef = el(style, "a:fillRef");
        fill = drawingColor(own ?? (fillRef && fillRef.attrs.idx !== "0" ? fillRef : undefined), this.theme);
        // eine Füllung, die wir nicht lesen können, lieber nicht durch eine leere Form ersetzen
        if (own && !fill) return null;
      }
      // Ein Textfeld ohne Füllung und Kontur ist trotzdem da (sein Text); sonst wäre die Form unsichtbar
      if ((!fill && !stroke && !content) || !(width > 0)) return null;
      if (!(height > 0) && !content) return null;
    }

    const position = (name: string) => {
      const p = el(anchor, name);
      const offset = el(p, "wp:posOffset");
      const align = el(p, "wp:align");
      return { from: p?.attrs.relativeFrom ?? "", offset: offset ? Number(textOf(offset)) / 9525 : undefined, align: align ? textOf(align) : undefined };
    };
    const horizontal = position("wp:positionH");
    const vertical = position("wp:positionV");
    if (vertical.from !== "paragraph" && vertical.from !== "line") return null;
    const left = this.page.marginLeft / 15;
    const box =
      horizontal.from === "page" ? { start: 0, size: this.page.width / 15 } : horizontal.from === "margin" || horizontal.from === "column" ? { start: left, size: this.contentWidthPx } : null;
    if (!box) return null;
    const x =
      horizontal.offset !== undefined ? box.start + horizontal.offset : horizontal.align === "right" ? box.start + box.size - width : horizontal.align === "center" ? box.start + (box.size - width) / 2 : box.start;
    const round = (n: number) => Math.round(n * 100) / 100;
    // Text neben einem Textfeld fließt in Word um es herum; im Editor liegt die Form darüber
    if (content && anchor.attrs.behindDoc !== "1" && !el(anchor, "wp:wrapNone")) this.flags.add("wrap");
    const anchorTop = el(wsp, "wps:bodyPr")?.attrs.anchor === "t" || (!el(wsp, "wps:bodyPr")?.attrs.anchor && el(wsp, "wps:cNvSpPr")?.attrs.txBox === "1");
    return {
      kind,
      x: round(x),
      y: round(vertical.offset ?? 0),
      width: round(width),
      height: round(height),
      fill,
      stroke,
      strokeWidth: round(strokeWidth),
      behind: anchor.attrs.behindDoc === "1",
      ...(flipH ? { flipH } : {}),
      ...(flipV ? { flipV } : {}),
      ...(content
        ? {
            ...Object.fromEntries(Object.entries(content.fields).filter(([, v]) => v !== undefined)),
            ...(content.align === "center" || content.align === "right" ? { textAlign: content.align } : {}),
            ...(anchorTop ? { textTop: true } : {}),
          }
        : {}),
    };
  }

  /**
   * Der Text eines Textfeldes und seine Schrift: ein Absatz je Zeile; Größe, Farbe, fett und kursiv je Stück. Die
   * Ausrichtung vom ersten Text (die Form hat nur eine); weicht später eine ab, steht ein Hinweis dabei.
   */
  private textOfBox(box: XmlElement): { fields: ReturnType<typeof packRuns>; align?: "left" | "center" | "right" | "justify" } | null {
    const paras = els(box, "w:p");
    if (!paras.map((p) => textOutside(p)).join("").trim()) return null;
    const lines: FullRun[] = [];
    const aligns = new Set<string>();
    let align: "left" | "center" | "right" | "justify" | undefined;
    paras.forEach((p, i) => {
      const pPr = el(p, "w:pPr");
      const styleId = el(pPr, "w:pStyle")?.attrs["w:val"] ?? this.defaultParaStyle;
      const base = merge(this.docRun, this.chainRun(styleId));
      const paraAlign = merge(merge(this.docPara, this.chainPara(styleId)), readPara(pPr)).align;
      if (i) lines.push({ ...(lines[lines.length - 1] ?? { bold: false, italic: false, size: DEFAULT_TEXT_SIZE, color: "auto" }), text: "\n" });
      if (textOutside(p).trim()) {
        aligns.add(paraAlign ?? "left");
        if (aligns.size === 1) align = paraAlign;
      }
      const collect = (n: XmlElement) => {
        for (const c of n.children) {
          if (!isEl(c)) continue;
          if (c.name === "w:r") {
            const text = textOutside(c);
            if (!text) continue;
            const rPr = el(c, "w:rPr");
            const eff = merge(base, readRun(rPr, this.theme));
            // Schwarz heißt sonst "automatisch"; auf dunkler Füllung wäre das weiß
            const black = el(rPr, "w:color")?.attrs["w:val"] === "000000";
            lines.push({ text, bold: !!eff.bold, italic: !!eff.italic, size: eff.size ?? DEFAULT_TEXT_SIZE, color: black ? "000000" : (eff.color ?? "auto") });
          } else if (c.name !== "mc:AlternateContent" && c.name !== "w:drawing" && c.name !== "w:pict") collect(c);
        }
      };
      collect(p);
    });
    // Leerraum am Ende gehört nicht zum Text
    while (lines.length && !lines[lines.length - 1].text.trimEnd()) lines.pop();
    if (lines.length) lines[lines.length - 1] = { ...lines[lines.length - 1], text: lines[lines.length - 1].text.trimEnd() };
    // Die Form hat nur eine Ausrichtung
    if (aligns.size > 1) this.flags.add("textFormat");
    return { fields: packRuns({}, lines), align };
  }

  // ---- Bilder

  private image(node: XmlElement, w: Walk): JSONContent | null {
    let rid: string | undefined;
    let widthPx = 0;
    let heightPx = 0;
    let alt = "";
    let crop: Crop | null = null;
    let anchor: XmlElement | undefined;
    /** Ein frei verankertes Bild im Text (nicht in Kopf- oder Fußzeile) */
    let floating: XmlElement | undefined;
    if (node.name === "w:drawing") {
      const holder = el(node, "wp:inline") ?? el(node, "wp:anchor");
      const blip = findDesc(holder, "a:blip");
      rid = blip?.attrs["r:embed"];
      if (!holder || !rid) {
        this.flags.add("shapes");
        return null;
      }
      if (holder.name === "wp:anchor") {
        if (w.mode === "part") anchor = holder;
        else floating = holder;
      }
      // Zuschnitt in Tausendstel Prozent je Kante
      const source = findDesc(holder, "a:srcRect")?.attrs;
      if (source) crop = cleanCrop({ l: Number(source.l ?? 0) / 100000, t: Number(source.t ?? 0) / 100000, r: Number(source.r ?? 0) / 100000, b: Number(source.b ?? 0) / 100000 });
      const extent = el(holder, "wp:extent");
      widthPx = (Number(extent?.attrs.cx) || 0) / 9525;
      heightPx = (Number(extent?.attrs.cy) || 0) / 9525;
      alt = el(holder, "wp:docPr")?.attrs.descr ?? "";
    } else {
      // Älteres VML-Bild
      const data = findDesc(node, "v:imagedata");
      rid = data?.attrs["r:id"];
      if (!rid) {
        this.flags.add("shapes");
        return null;
      }
      const style = findDesc(node, "v:shape")?.attrs.style ?? "";
      const unit = (name: string) => {
        const m = new RegExp(`${name}:\\s*([\\d.]+)(pt|px|in|cm|mm)?`).exec(style);
        if (!m) return 0;
        const v = Number(m[1]);
        return m[2] === "px" ? v : m[2] === "in" ? v * 96 : m[2] === "cm" ? (v * 96) / 2.54 : m[2] === "mm" ? (v * 96) / 25.4 : (v * 96) / 72;
      };
      widthPx = unit("width");
      heightPx = unit("height");
      alt = data?.attrs["o:title"] ?? "";
    }
    const media = this.media.get(rid);
    if (!media) {
      this.flags.add("imageFormat");
      return null;
    }
    const natural = imageSize(media.bytes, media.mime);
    if (!(widthPx > 0 && heightPx > 0)) {
      if (!natural) return null;
      widthPx = natural.width;
      heightPx = natural.height;
    }
    // Ein verankertes Bild bleibt frei stehen, wo Word es hinlegt (Größe wie in der Datei, auch breiter als der Text)
    if (floating) {
      const shape = this.pictureShape(floating, { src: `data:${media.mime};base64,${toBase64(media.bytes)}`, alt, crop, natural }, widthPx, heightPx);
      if (shape) return { type: "__shape", attrs: { shape } };
    }
    // Nicht breiter als der Text, wie im Editor
    if (widthPx > this.contentWidthPx) {
      heightPx = (heightPx * this.contentWidthPx) / widthPx;
      widthPx = this.contentWidthPx;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    if (w.mode === "part") {
      const inline: JSONContent = { type: "inlineImage", attrs: { src: `data:${media.mime};base64,${toBase64(media.bytes)}`, alt, width: round(widthPx), height: round(heightPx) } };
      if (!anchor) return inline;
      // Ein Hintergrundbild oder eine hohe Grafik würde in der Zeile den ganzen Text verschieben
      if (heightPx > this.page.height / 15 / 4) {
        this.flags.add("background");
        return null;
      }
      this.flags.add("floatingPart");
      return { type: "__float", attrs: { zone: this.floatZone(anchor, widthPx) }, content: [inline] };
    }
    // Ein verankertes Bild allein in seinem Absatz steht im Editor als Bild in einer Zeile, ausgerichtet wie in Word (links,
    // mittig, rechts). Mit Text daneben, hinter dem Text oder irgendwo auf der Seite bleibt es ein Hinweis.
    let align: "left" | "center" | "right" | null = null;
    if (floating) {
      align = this.figureAlign(floating, widthPx);
      // Fließt Text um das Bild (Quadrat, Kontur, Durchlauf), liegt es im Editor in einer eigenen Zeile: der Text darum und die
      // Höhe der Seite ändern sich, auch wenn nichts fehlt. Nur "oben und unten" ist dasselbe wie eine Zeile für sich.
      if (!align || el(floating, "wp:wrapSquare") || el(floating, "wp:wrapTight") || el(floating, "wp:wrapThrough")) this.flags.add("floating");
    }
    return {
      type: "image",
      attrs: {
        src: `data:${media.mime};base64,${toBase64(media.bytes)}`,
        alt,
        width: round(widthPx),
        height: round(heightPx),
        naturalWidth: natural?.width ?? round(widthPx),
        naturalHeight: natural?.height ?? round(heightPx),
        ...(crop ? { crop } : {}),
        ...(align && align !== "left" ? { textAlign: align } : {}),
      },
    };
  }

  /**
   * Ein verankertes Bild als frei stehende Bildform (shapes.ts), wenn der Editor es dort zeigen kann: waagrecht zu Papier,
   * Rand oder Spalte, senkrecht zum Absatz oder zur Zeile. Steht "Text oben und unten" dabei, bleibt es ein Bild in der Zeile
   * (dann rückt der Text darunter nach, wie in Word); sonst null.
   */
  private pictureShape(anchor: XmlElement, img: { src: string; alt: string; crop: Crop | null; natural: { width: number; height: number } | null }, width: number, height: number): Shape | null {
    if (el(anchor, "wp:wrapTopAndBottom") && anchor.attrs.behindDoc !== "1") return null;
    const read = (name: string) => {
      const p = el(anchor, name);
      const offset = el(p, "wp:posOffset");
      const align = el(p, "wp:align");
      return { from: p?.attrs.relativeFrom ?? "", offset: offset ? Number(textOf(offset)) / 9525 : undefined, align: align ? textOf(align).trim() : undefined };
    };
    const h = read("wp:positionH");
    const v = read("wp:positionV");
    if ((v.from !== "paragraph" && v.from !== "line") || (v.align && v.align !== "top") || !(width > 0 && height > 0)) return null;
    const area = h.from === "page" ? { start: 0, size: this.page.width / 15 } : h.from === "margin" || h.from === "column" ? { start: this.page.marginLeft / 15, size: this.contentWidthPx } : null;
    if (!area) return null;
    const x = h.offset !== undefined ? area.start + h.offset : h.align === "right" || h.align === "outside" ? area.start + area.size - width : h.align === "center" ? area.start + (area.size - width) / 2 : area.start;
    if (!Number.isFinite(x) || (v.offset !== undefined && !Number.isFinite(v.offset))) return null;
    // Text, der in Word neben dem Bild steht, fließt im Editor nicht darum: er läuft darunter durch
    if (this.paraHasText && anchor.attrs.behindDoc !== "1" && !el(anchor, "wp:wrapNone")) this.flags.add("wrap");
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      kind: "rect",
      x: round(x),
      y: round(v.offset ?? 0),
      width: round(width),
      height: round(height),
      fill: null,
      stroke: null,
      strokeWidth: 1.33,
      behind: anchor.attrs.behindDoc === "1",
      image: { src: img.src, ...(img.alt ? { alt: img.alt } : {}), ...(img.crop ? { crop: img.crop } : {}), ...(img.natural ? { naturalWidth: img.natural.width, naturalHeight: img.natural.height } : {}) },
    };
  }

  /** Ob der Text des Absatzes, in dem gerade gelesen wird, Zeichen enthält (ohne Zeichnungen und Textfelder) */
  private paraHasText = false;
  /** Wie viele eigene Tabulatorstopps der Absatz hat, in dem gerade gelesen wird */
  /** Absatz- und Zeichenwerte der Tabellenvorlage, solange der Inhalt einer Zelle gelesen wird */
  private cellPara: ParaProps = {};
  private cellRun: RunProps = {};

  /**
   * Wo ein verankertes Bild in der Zeile steht, wenn der Editor es dort zeigen kann: allein im Absatz (sonst fließt Text
   * darum), nicht hinter dem Text, und links, mittig oder rechts im Text (Ausrichtung oder passender Versatz).
   */
  private figureAlign(anchor: XmlElement, width: number): "left" | "center" | "right" | null {
    if (this.paraHasText || anchor.attrs.behindDoc === "1" || el(anchor, "wp:wrapNone")) return null;
    const horizontal = el(anchor, "wp:positionH");
    const align = el(horizontal, "wp:align");
    if (align) {
      const value = textOf(align).trim();
      return value === "center" ? "center" : value === "right" || value === "outside" ? "right" : value === "left" || value === "inside" ? "left" : null;
    }
    const posOffset = el(horizontal, "wp:posOffset");
    const from = horizontal?.attrs.relativeFrom;
    if (!posOffset || (from !== "margin" && from !== "column")) return null;
    const offset = Number(textOf(posOffset)) / 9525;
    if (!Number.isFinite(offset) || !(width > 0)) return null;
    const room = this.contentWidthPx - width;
    if (Math.abs(offset) < 8) return "left";
    if (Math.abs(offset - room) < 8) return "right";
    if (Math.abs(offset - room / 2) < 8) return "center";
    return null;
  }

  /** In welchen Platzhalter ein frei positioniertes Bild einer Kopf- oder Fußzeile gehört */
  private floatZone(anchor: XmlElement, width: number): Zone {
    const position = el(anchor, "wp:positionH");
    const align = el(position, "wp:align");
    if (align) {
      const value = textOf(align);
      return value === "center" ? "center" : value === "right" || value === "outside" ? "right" : "left";
    }
    const offset = el(position, "wp:posOffset");
    const from = position?.attrs.relativeFrom;
    const base = from === "page" || from === "leftMargin" ? -this.page.marginLeft / 15 : from === "rightMargin" ? this.contentWidthPx : 0;
    const middle = (base + (offset ? Number(textOf(offset)) / 9525 : 0) + width / 2) / this.contentWidthPx;
    return middle < 1 / 3 ? "left" : middle < 2 / 3 ? "center" : "right";
  }

  // ---- Tabellen

  private table(tbl: XmlElement): JSONContent | null {
    interface Cell {
      col: number;
      span: number;
      merge: "restart" | "continue" | null;
      tc: XmlElement;
    }
    const grid = els(el(tbl, "w:tblGrid"), "w:gridCol").map((c) => Number(c.attrs["w:w"]) || 0);
    const rows: Cell[][] = [];
    for (const tr of els(tbl, "w:tr")) {
      let col = Number(el(el(tr, "w:trPr"), "w:gridBefore")?.attrs["w:val"]) || 0;
      const cells: Cell[] = [];
      for (const tc of els(tr, "w:tc")) {
        const tcPr = el(tc, "w:tcPr");
        const span = Math.max(1, Number(el(tcPr, "w:gridSpan")?.attrs["w:val"]) || 1);
        const vm = el(tcPr, "w:vMerge");
        cells.push({ col, span, merge: vm ? (vm.attrs["w:val"] === "restart" ? "restart" : "continue") : null, tc });
        col += span;
      }
      rows.push(cells);
    }
    const columns = Math.max(0, ...rows.map((cells) => cells.reduce((m, c) => Math.max(m, c.col + c.span), 0)));
    if (columns === 0) return null;

    // Spaltenbreiten: das Raster der Tabelle, sonst die Breiten der Zellen der ersten Zeile, sonst gleich breit
    const widths = Array.from({ length: columns }, (_, i) => grid[i] ?? 0);
    if (widths.some((x) => !x)) {
      const first = rows[0] ?? [];
      for (const c of first) {
        const w = Number(el(el(c.tc, "w:tcPr"), "w:tcW")?.attrs["w:w"]) || 0;
        for (let i = 0; i < c.span; i++) if (!widths[c.col + i]) widths[c.col + i] = Math.round(w / c.span);
      }
    }
    // Rahmen je Seite: die der Tabelle, sonst die ihrer Vorlage (und deren Grundlagen); eine Zelle kann davon abweichen.
    // Nennt die Tabelle nur die inneren Linien (insideH, insideV), kommen die äußeren aus der Vorlage ("Tabellenraster").
    const tblPr = el(tbl, "w:tblPr");
    const tableBorders: XmlElement[] = [];
    const own = el(tblPr, "w:tblBorders");
    if (own) tableBorders.push(own);
    let tableStyle = this.styleMap.get(el(tblPr, "w:tblStyle")?.attrs["w:val"] ?? "");
    for (let i = 0; tableStyle && i < 30; i++) {
      if (tableStyle.borders) tableBorders.push(tableStyle.borders);
      tableStyle = this.styleMap.get(tableStyle.basedOn ?? "");
    }
    // Zellbegrenzungen je Seite: an der Tabelle, sonst an ihrer Vorlage, sonst die üblichen von Word
    const margins = { ...DEFAULT_MARGINS };
    for (const side of ["top", "bottom", "left", "right"] as const) {
      const from = (mar: XmlElement | undefined) => el(mar, `w:${side}`) ?? (side === "left" ? el(mar, "w:start") : side === "right" ? el(mar, "w:end") : undefined);
      let found = from(el(tblPr, "w:tblCellMar"));
      let style = this.styleMap.get(el(tblPr, "w:tblStyle")?.attrs["w:val"] ?? "");
      for (let i = 0; !found && style && i < 30; i++) {
        found = from(style.cellMargins);
        style = this.styleMap.get(style.basedOn ?? "");
      }
      const value = Number(found?.attrs["w:w"]);
      if (found && value >= 0) margins[side] = value;
    }
    const usualMargins = (["top", "bottom", "left", "right"] as const).every((side) => margins[side] === DEFAULT_MARGINS[side]);
    const rowProps = els(tbl, "w:tr").map((tr) => el(tr, "w:trPr"));

    const fromTable = (name: string): Border => {
      for (const source of tableBorders) {
        const side = el(source, `w:${name}`) ?? (name === "left" ? el(source, "w:start") : name === "right" ? el(source, "w:end") : undefined);
        if (side) return borderFrom(side);
      }
      return "none";
    };

    const fallback = Math.floor((this.contentWidthPx * 15) / columns);
    const px = widths.map((x) => Math.round(((x || fallback) / 15) * 100) / 100);

    const outRows: JSONContent[] = [];
    const framed: FramedCell[] = [];
    rows.forEach((cells, r) => {
      const out: JSONContent[] = [];
      for (const cell of cells) {
        if (cell.merge === "continue") continue;
        let rowspan = 1;
        // Die untere Linie einer hohen Zelle steht an ihrer letzten Fortsetzung
        let last = cell;
        if (cell.merge === "restart") {
          for (let k = r + 1; k < rows.length; k++) {
            const below = rows[k].find((c) => c.col === cell.col);
            if (below?.merge === "continue") {
              rowspan++;
              last = below;
            }
            else break;
          }
        }
        const fill = el(el(cell.tc, "w:tcPr"), "w:shd")?.attrs["w:fill"];
        const background = fill && /^[0-9a-f]{6}$/i.test(fill) ? fill.toUpperCase() : null;
        // Bilder sind in einer Zelle höchstens so breit wie sie (ohne die 0,19 cm Abstand links und rechts)
        const colwidth = px.slice(cell.col, cell.col + cell.span);
        const textWidth = this.contentWidthPx;
        this.contentWidthPx = Math.max(16, colwidth.reduce((a, b) => a + b, 0) - (margins.left + margins.right) / 15);
        // Die Tabellenvorlage setzt Abstände und Schrift der Absätze in ihren Zellen (Tabellenraster: kein Abstand nach dem
        // Absatz, einfacher Zeilenabstand); sie gelten vor der Absatzvorlage "Standard", die nichts Eigenes sagt
        const saved = [this.cellPara, this.cellRun] as const;
        const tableStyles = this.chain(el(tblPr, "w:tblStyle")?.attrs["w:val"], "table");
        this.cellPara = tableStyles.reduce<ParaProps>((acc, s) => merge(acc, s.para), {});
        this.cellRun = tableStyles.reduce<RunProps>((acc, s) => merge(acc, s.run), {});
        const content = this.blocks(cell.tc.children, "cell");
        [this.cellPara, this.cellRun] = saved;
        this.contentWidthPx = textWidth;
        const vAlign = el(el(cell.tc, "w:tcPr"), "w:vAlign")?.attrs["w:val"];
        const valign = vAlign === "center" || vAlign === "bottom" ? vAlign : null;
        const node: JSONContent = { type: "tableCell", attrs: { colspan: cell.span, rowspan, colwidth, background, ...(valign ? { valign } : {}) }, content: content.length ? content : [{ type: "paragraph" }] };
        out.push(node);
        const place = { r0: r, r1: r + rowspan, c0: cell.col, c1: cell.col + cell.span };
        const outer: Record<Side, boolean> = { top: place.r0 === 0, bottom: place.r1 === rows.length, left: place.c0 === 0, right: place.c1 === columns };
        const side = (name: Side) => {
          const own = borderElement(el(el((name === "bottom" ? last : cell).tc, "w:tcPr"), "w:tcBorders"), name);
          if (own) return { border: borderFrom(own), explicit: true };
          return { border: fromTable(outer[name] ? name : name === "top" || name === "bottom" ? "insideH" : "insideV"), explicit: false };
        };
        framed.push({ node, ...place, sides: { top: side("top"), right: side("right"), bottom: side("bottom"), left: side("left") } });
      }
      // Zeilenhöhe: in Word "mindestens" (auch "genau" wird hier so behandelt)
      const height = Number(el(rowProps[r], "w:trHeight")?.attrs["w:val"]) || 0;
      if (out.length) outRows.push({ type: "tableRow", ...(height > 0 ? { attrs: { rowHeight: Math.round((height / 15) * 100) / 100 } } : {}), content: out });
    });
    applyBorders(framed);
    return outRows.length ? { type: "table", ...(usualMargins ? {} : { attrs: { cellMargins: margins } }), content: outRows } : null;
  }

  // ---- Meldungen

  warnings(): string[] {
    const out = FLAGS.filter(([key]) => this.flags.has(key)).map(([, text]) => text);
    if (this.replaced.size) {
      const list = [...this.replaced].slice(0, 4).map(([from, to]) => `${from} → ${to}`);
      out.push(`Schriften, die Schreiber nicht kennt, sind ersetzt (${list.join(", ")}${this.replaced.size > 4 ? ", …" : ""})`);
    }
    return out;
  }
}

/** Liest eine .docx-Datei. Wirft `DocumentFormatError` mit einer Meldung für den Anwender, wenn sie sich nicht öffnen lässt. */
export async function importDocx(input: Uint8Array): Promise<ImportedDocument> {
  // Magic: .docx ist ein ZIP ("PK"); das alte .doc und kennwortgeschützte Dateien sind ein OLE-Container (D0 CF 11 E0)
  if (input.length >= 4 && input[0] === 0xd0 && input[1] === 0xcf && input[2] === 0x11 && input[3] === 0xe0) {
    throw new DocumentFormatError("Das ist eine ältere Word-Datei (.doc) oder eine mit Kennwort geschützte. Speichere sie in Word als .docx (ohne Kennwort), dann lässt sie sich öffnen.");
  }
  const { default: JSZip } = await import("jszip");
  let zip;
  try {
    zip = await JSZip.loadAsync(input);
  } catch {
    throw new DocumentFormatError("Das ist keine Word-Datei (.docx).");
  }
  const read = async (path: string) => zip.file(path)?.async("string");
  const parse = async (path: string): Promise<XmlElement | undefined> => {
    const text = await read(path);
    if (text === undefined) return undefined;
    try {
      return parseXml(text);
    } catch {
      throw new DocumentFormatError(`Die Datei ist beschädigt (${path} lässt sich nicht lesen).`);
    }
  };

  const document = await parse("word/document.xml");
  const body = el(document, "w:body");
  if (!document || !body) throw new DocumentFormatError("Das ist keine Word-Datei (.docx): der Text des Dokuments fehlt.");

  const imp = new Importer();
  imp.setTheme(await parse("word/theme/theme1.xml"));
  imp.setStyles(await parse("word/styles.xml"));
  imp.setNumbering(await parse("word/numbering.xml"));
  imp.deriveStyles();

  // Beziehungen je Teil: Bilder, Link-Ziele, Kopf- und Fußzeilen
  const relations = async (part: string) => {
    const rels = new Map<string, { type: string; target: string }>();
    const links = new Map<string, string>();
    for (const r of els(await parse(`word/_rels/${part}.rels`), "Relationship")) {
      if (r.attrs.TargetMode === "External") {
        if (r.attrs.Type?.endsWith("/hyperlink")) links.set(r.attrs.Id ?? "", r.attrs.Target ?? "");
        continue;
      }
      rels.set(r.attrs.Id ?? "", { type: r.attrs.Type ?? "", target: resolvePath("word/", r.attrs.Target ?? "") });
    }
    const media = new Map<string, Media>();
    for (const [id, rel] of rels) {
      if (!rel.type.endsWith("/image")) continue;
      const mime = IMAGE_MIME[rel.target.split(".").pop()?.toLowerCase() ?? ""];
      const bytes = mime ? await zip.file(rel.target)?.async("uint8array") : undefined;
      if (mime && bytes) media.set(id, { bytes, mime });
    }
    return { rels, media, links };
  };
  const main = await relations("document.xml");
  imp.setRelations(main.media, main.links);
  const { rels } = main;

  // Seite: der Abschnitt am Ende des Textes
  let page: PageSetup = { ...A4, marginTop: 1440, marginRight: 1440, marginBottom: 1440, marginLeft: 1440 };
  const sectPr = el(body, "w:sectPr");
  const size = el(sectPr, "w:pgSz");
  const margin = el(sectPr, "w:pgMar");
  if (size && margin) {
    const n = (v: string | undefined, fallback: number) => {
      const x = Math.abs(Number(v));
      return Number.isFinite(x) && v !== undefined ? x : fallback;
    };
    const candidate: PageSetup = {
      width: n(size.attrs["w:w"], A4.width),
      height: n(size.attrs["w:h"], A4.height),
      marginTop: n(margin.attrs["w:top"], 1440),
      marginRight: n(margin.attrs["w:right"], 1440),
      marginBottom: n(margin.attrs["w:bottom"], 1440),
      marginLeft: n(margin.attrs["w:left"], 1440),
    };
    // Dieselbe Bedingung wie beim Lesen einer .schreiber-Datei: mindestens ein Zeichen Platz
    if (candidate.width - candidate.marginLeft - candidate.marginRight >= 720 && candidate.height - candidate.marginTop - candidate.marginBottom >= 720) page = candidate;
  }
  imp.setPage(page);
  if (Number(el(sectPr, "w:cols")?.attrs["w:num"]) > 1) imp.flags.add("columns");
  const sections = els(body, "w:p").filter((p) => el(el(p, "w:pPr"), "w:sectPr")).length;
  if (sections > 0) imp.flags.add("sections");

  // Fuß- und Endnoten haben eigene Beziehungen (Links); danach gelten wieder die des Textes
  for (const kind of ["footnote", "endnote"] as const) {
    const notes = await parse(`word/${kind}s.xml`);
    if (!notes) continue;
    const own = await relations(`${kind}s.xml`);
    imp.setRelations(own.media, own.links);
    imp.readNotes(notes, kind);
    imp.setRelations(main.media, main.links);
  }
  const settings = await parse("word/settings.xml");
  const numbering = imp.noteSettings(settings, sectPr);
  if (!sameNotes(numbering, DEFAULT_NOTES)) page = { ...page, notes: numbering };
  // Abstand der Standardtabstopps (Word schreibt bei deutscher Einstellung 708 = 1,25 cm)
  const defaultTab = Number(el(settings, "w:defaultTabStop")?.attrs["w:val"]);
  if (Number.isFinite(defaultTab) && defaultTab >= 120 && defaultTab <= 7200 && defaultTab !== DEFAULT_TAB_TWIPS) page = { ...page, defaultTab: Math.round(defaultTab) };

  imp.findTargets(body);
  const content = imp.blocks(body.children, "body");
  imp.fillToc(content);
  if (content.length === 0) content.push({ type: "paragraph" });

  // Kopf- und Fußzeile (die für alle Seiten)
  let headerFooter = EMPTY_HEADER_FOOTER;
  const partOf = async (tag: "w:headerReference" | "w:footerReference", type: "default" | "first" = "default") => {
    const refs = els(sectPr, tag);
    if (refs.some((r) => r.attrs["w:type"] === "even")) imp.flags.add("headerEven");
    const ref = refs.find((r) => (r.attrs["w:type"] ?? "default") === type);
    const rel = ref ? rels.get(ref.attrs["r:id"] ?? "") : undefined;
    if (!rel) return null;
    const own = await relations(rel.target.split("/").pop()!);
    imp.setRelations(own.media, own.links);
    return imp.headerFooterPart(await parse(rel.target), page.width - page.marginLeft - page.marginRight);
  };
  headerFooter = { header: await partOf("w:headerReference"), footer: await partOf("w:footerReference") };
  // "Erste Seite anders" (w:titlePg): ohne eigene Kopf- oder Fußzeile für die erste Seite bleibt sie dort leer
  const titlePage = el(sectPr, "w:titlePg");
  if (titlePage && onOff(titlePage)) headerFooter.first = { header: await partOf("w:headerReference", "first"), footer: await partOf("w:footerReference", "first") };

  return { content: { type: "doc", content }, page, headerFooter, styles: imp.styles, warnings: imp.warnings() };
}
