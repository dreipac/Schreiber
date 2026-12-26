import type { JSONContent } from "@tiptap/react";
import type * as Docx from "docx";
import { DEFAULT_FONT, DEFAULT_SIZE_PT, findFont } from "../editor/fonts";
import type { PageSetup } from "../editor/page";

/**
 * Export als Word-Datei (.docx), direkt aus dem Dokument des Editors (TipTap-JSON, nicht aus HTML).
 *
 * Ziel: Die Datei sieht in Word so aus wie die Seite im Editor. Dafür sind die Formatvorlagen hier dieselben wie in
 * editor.css (Normal: Calibri 11 pt, 8 pt nach dem Absatz, Zeilenabstand 1,08; Überschriften mit Farben und Abständen;
 * Listen mit 1,27 cm Einzug je Ebene), Maße in Twips wie im Seitenmodell, und der Zeilenabstand ist die Zahl, die auch der
 * Editor rechnet. Die Bibliothek wird erst beim Export geladen.
 */

type D = typeof Docx;

export interface ExportOptions {
  /** Titel in den Dokumenteigenschaften */
  title?: string;
}

// --- Formatvorlagen, spiegeln editor.css -------------------------------------------------------

/** Halbe Punkte: Word speichert Schriftgrößen so */
const half = (pt: number) => Math.round(pt * 2);

const NORMAL = { sizePt: DEFAULT_SIZE_PT, afterTwips: 160 };
/** 1,08-facher Zeilenabstand in 240stel Zeilen */
const LINE_SPACING = 259;
const LIST_INDENT = 720;
const LIST_HANGING = 360;

const HEADINGS = {
  1: { sizePt: 16, color: "2F5496", beforeTwips: 240 },
  2: { sizePt: 13, color: "2F5496", beforeTwips: 40 },
  3: { sizePt: 12, color: "1F3763", beforeTwips: 40 },
} as const;

type HeadingLevel = keyof typeof HEADINGS;

// --- Aufzählungen --------------------------------------------------------------------------------

interface BulletGlyph {
  text: string;
  font: string;
}

/** Die Zeichen, die Word für Aufzählungen schreibt (Symbol und Wingdings liegen in Private-Use-Zeichen) */
const BULLETS: BulletGlyph[] = [
  { text: "\uF0B7", font: "Symbol" },
  { text: "o", font: "Courier New" },
  { text: "\uF0A7", font: "Wingdings" },
];

/** Wie der Editor: ab der vierten Ebene wiederholt sich die erste (siehe editor.css) */
const glyphIndex = (sameKindDepth: number) => (sameKindDepth > 2 ? 0 : sameKindDepth);
const NUMBER_FORMATS = ["decimal", "lowerLetter", "lowerRoman"] as const;

// --- Lesen des Dokuments -----------------------------------------------------------------------

interface Fmt {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  font?: string;
  sizePt?: number;
}

type Align = "left" | "center" | "right" | "justify";

interface Ctx {
  d: D;
  numbering: Docx.INumberingOptions["config"][number][];
  lists: number;
}

/** Entfernt Steuerzeichen, die in XML nicht erlaubt sind */
const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");

function fmtOf(node: JSONContent): Fmt {
  const fmt: Fmt = {};
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") fmt.bold = true;
    else if (mark.type === "italic") fmt.italics = true;
    else if (mark.type === "underline") fmt.underline = true;
    else if (mark.type === "textStyle") {
      const family = findFont(mark.attrs?.fontFamily as string | null | undefined);
      if (family) fmt.font = family.name;
      const size = mark.attrs?.fontSize;
      if (typeof size === "number" && size > 0) fmt.sizePt = size;
    } else throw new Error(`Die Formatierung „${mark.type}“ kann noch nicht nach Word exportiert werden.`);
  }
  return fmt;
}

function fontOptions(name: string): Docx.IFontAttributesProperties {
  return { ascii: name, hAnsi: name, cs: name, eastAsia: name };
}

function textRun(ctx: Ctx, node: JSONContent): Docx.TextRun {
  const f = fmtOf(node);
  return new ctx.d.TextRun({
    text: clean(node.text ?? ""),
    bold: f.bold,
    italics: f.italics,
    underline: f.underline ? { type: ctx.d.UnderlineType.SINGLE } : undefined,
    font: f.font ? fontOptions(f.font) : undefined,
    size: f.sizePt ? half(f.sizePt) : undefined,
  });
}

/**
 * Die Absatzmarke bekommt Schrift und Größe des Textes, wenn alle Läufe dieselben haben. So verhält sich Word, wenn man
 * einen ganzen Absatz markiert und umstellt; sonst bliebe die Marke bei 11 pt und machte die letzte Zeile höher.
 */
function markFormat(nodes: JSONContent[]): Pick<Fmt, "font" | "sizePt"> {
  const texts = nodes.filter((n) => n.type === "text");
  if (texts.length === 0) return {};
  const first = fmtOf(texts[0]);
  const same = texts.every((t) => {
    const f = fmtOf(t);
    return f.font === first.font && f.sizePt === first.sizePt;
  });
  return same ? { font: first.font, sizePt: first.sizePt } : {};
}

function inlineContent(ctx: Ctx, node: JSONContent): Docx.TextRun[] {
  const out: Docx.TextRun[] = [];
  for (const child of node.content ?? []) {
    if (child.type === "text") {
      if (child.text) out.push(textRun(ctx, child));
    } else if (child.type === "hardBreak") out.push(new ctx.d.TextRun({ break: 1 }));
    else throw new Error(`Der Inhalt „${child.type}“ kann noch nicht nach Word exportiert werden.`);
  }
  return out;
}

function alignmentOf(ctx: Ctx, node: JSONContent): Docx.IParagraphOptions["alignment"] {
  const a = node.attrs?.textAlign as Align | null | undefined;
  const { AlignmentType: A } = ctx.d;
  if (a === "center") return A.CENTER;
  if (a === "right") return A.RIGHT;
  if (a === "justify") return A.BOTH;
  return undefined;
}

function paragraphOptions(ctx: Ctx, node: JSONContent): Docx.IParagraphOptions {
  const mark = markFormat(node.content ?? []);
  return {
    children: inlineContent(ctx, node),
    alignment: alignmentOf(ctx, node),
    run: mark.font || mark.sizePt ? { font: mark.font ? fontOptions(mark.font) : undefined, size: mark.sizePt ? half(mark.sizePt) : undefined } : undefined,
  };
}

// --- Listen ------------------------------------------------------------------------------------

/** Legt für eine Liste eine eigene Nummerierung an, damit jede Liste wieder bei 1 beginnt */
function newNumbering(ctx: Ctx, ordered: boolean, depth: number, sameKindDepth: number, start: number): string {
  const { d } = ctx;
  const reference = `liste-${++ctx.lists}`;
  const levels: Docx.ILevelsOptions[] = [];
  for (let level = 0; level <= 8; level++) {
    // Ebenen unter und über der eigenen werden nie benutzt (jede Liste hat ihre eigene Nummerierung); sie zeigen, wie die
    // Zeichen weiterliefen, falls jemand in Word eine Ebene tiefer geht
    const kindDepth = Math.max(0, sameKindDepth + (level - depth));
    const indent = { left: LIST_INDENT * (level + 1), hanging: LIST_HANGING };
    if (ordered) {
      const format = NUMBER_FORMATS[glyphIndex(kindDepth)];
      levels.push({
        level,
        format: format === "decimal" ? d.LevelFormat.DECIMAL : format === "lowerLetter" ? d.LevelFormat.LOWER_LETTER : d.LevelFormat.LOWER_ROMAN,
        text: `%${level + 1}.`,
        alignment: d.AlignmentType.LEFT,
        start: level === depth ? start : 1,
        style: { paragraph: { indent } },
      });
    } else {
      const glyph = BULLETS[glyphIndex(kindDepth)];
      levels.push({
        level,
        format: d.LevelFormat.BULLET,
        text: glyph.text,
        alignment: d.AlignmentType.LEFT,
        style: { run: { font: fontOptions(glyph.font) }, paragraph: { indent } },
      });
    }
  }
  ctx.numbering.push({ reference, levels });
  return reference;
}

/** Zähler: wie viele Listen jeder Art über dieser Liste liegen */
interface Nesting {
  depth: number;
  bullet: number;
  ordered: number;
}

function listBlocks(ctx: Ctx, list: JSONContent, nesting: Nesting, out: Docx.Paragraph[]): void {
  const ordered = list.type === "orderedList";
  const depth = nesting.depth;
  const reference = newNumbering(ctx, ordered, depth, ordered ? nesting.ordered : nesting.bullet, ordered ? Number(list.attrs?.start ?? 1) || 1 : 1);
  const inner: Nesting = {
    depth: depth + 1,
    bullet: nesting.bullet + (ordered ? 0 : 1),
    ordered: nesting.ordered + (ordered ? 1 : 0),
  };
  if (depth > 8) throw new Error("Listen können in Word höchstens neun Ebenen tief sein.");

  for (const item of list.content ?? []) {
    if (item.type !== "listItem") throw new Error(`Der Inhalt „${item.type}“ steht in keiner Liste und kann nicht exportiert werden.`);
    let numbered = false;
    for (const child of item.content ?? []) {
      if (child.type === "paragraph") {
        out.push(
          new ctx.d.Paragraph({
            ...paragraphOptions(ctx, child),
            style: "ListParagraph",
            // Nur der erste Absatz eines Eintrags trägt das Zeichen; weitere stehen eingerückt darunter
            numbering: numbered ? undefined : { reference, level: depth },
            indent: numbered ? { left: LIST_INDENT * (depth + 1) } : undefined,
          }),
        );
        numbered = true;
      } else if (child.type === "bulletList" || child.type === "orderedList") {
        listBlocks(ctx, child, inner, out);
      } else throw new Error(`Der Inhalt „${child.type}“ in einer Liste kann noch nicht nach Word exportiert werden.`);
    }
  }
}

// --- Dokument ------------------------------------------------------------------------------------

function blocks(ctx: Ctx, doc: JSONContent): Docx.Paragraph[] {
  const out: Docx.Paragraph[] = [];
  for (const node of doc.content ?? []) {
    if (node.type === "paragraph") {
      out.push(new ctx.d.Paragraph({ ...paragraphOptions(ctx, node) }));
    } else if (node.type === "heading") {
      const level = Number(node.attrs?.level) as HeadingLevel;
      if (!(level in HEADINGS)) throw new Error(`Überschriften der Ebene ${node.attrs?.level} gibt es nicht.`);
      const H = ctx.d.HeadingLevel;
      out.push(new ctx.d.Paragraph({ ...paragraphOptions(ctx, node), heading: level === 1 ? H.HEADING_1 : level === 2 ? H.HEADING_2 : H.HEADING_3 }));
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      listBlocks(ctx, node, { depth: 0, bullet: 0, ordered: 0 }, out);
    } else throw new Error(`Der Inhalt „${node.type}“ kann noch nicht nach Word exportiert werden.`);
  }
  // Word verlangt mindestens einen Absatz
  if (out.length === 0) out.push(new ctx.d.Paragraph({}));
  return out;
}

/** Baut die Word-Datei und gibt ihre Bytes zurück */
export async function buildDocx(content: JSONContent, page: PageSetup, options: ExportOptions = {}): Promise<Uint8Array> {
  const d = await import("docx");
  const ctx: Ctx = { d, numbering: [], lists: 0 };
  const children = blocks(ctx, content);

  const heading = (level: HeadingLevel) => ({
    run: { font: fontOptions(DEFAULT_FONT), size: half(HEADINGS[level].sizePt), color: HEADINGS[level].color },
    paragraph: {
      keepNext: true,
      keepLines: true,
      spacing: { before: HEADINGS[level].beforeTwips, after: 0, line: LINE_SPACING, lineRule: d.LineRuleType.AUTO },
      outlineLevel: level - 1,
    },
  });

  const doc = new d.Document({
    creator: "Schreiber",
    title: options.title,
    lastModifiedBy: "Schreiber",
    // Word 2013 und neuer: gleiche Zeilen- und Abstandsregeln wie ein in Word 365 angelegtes Dokument
    compatibility: { version: 15 },
    styles: {
      default: {
        document: {
          run: { font: fontOptions(DEFAULT_FONT), size: half(NORMAL.sizePt), language: { value: "de-DE", eastAsia: "en-US", bidirectional: "ar-SA" } },
          paragraph: { spacing: { after: NORMAL.afterTwips, line: LINE_SPACING, lineRule: d.LineRuleType.AUTO } },
        },
        heading1: heading(1),
        heading2: heading(2),
        heading3: heading(3),
        // Wie in Word: kein Abstand zwischen Einträgen einer Liste, nach der Liste der normale Abstand
        listParagraph: { paragraph: { contextualSpacing: true, indent: { left: LIST_INDENT } } },
      },
    },
    numbering: { config: ctx.numbering },
    sections: [
      {
        properties: {
          page: {
            size: { width: page.width, height: page.height },
            margin: { top: page.marginTop, right: page.marginRight, bottom: page.marginBottom, left: page.marginLeft, header: 720, footer: 720, gutter: 0 },
          },
        },
        children,
      },
    ],
  });

  return d.Packer.pack(doc, "uint8array");
}
