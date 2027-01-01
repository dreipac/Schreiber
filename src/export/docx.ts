import { sideOf, type LineStyle, type Side } from "../editor/table/borders";
import { DEFAULT_MARGINS, type CellMargins } from "../editor/extensions/Tables";
import type { JSONContent } from "@tiptap/react";
import type * as Docx from "docx";
import type * as DocxShapes from "docx/shapes";
import { HIGHLIGHT_COLORS, cleanColor } from "../editor/colors";
import { isBookmarkLink, isDocLink } from "../editor/links";
import { cleanBookmarks } from "../editor/extensions/Bookmarks";
import { paraFormatOf, type ParaFormat } from "../editor/extensions/ParagraphFormat";
import { findFont } from "../editor/fonts";
import { DEFAULT_TAB_TWIPS, cleanTabStops } from "../editor/tabs";
import { tocCaptionLabel, tocKind, tocOptions } from "../editor/extensions/TableOfContents";
import { captionListTitle } from "../editor/extensions/Captions";
import { cleanCrop } from "../editor/crop";
import { cleanShapes, runsOf, textColorOf, type ShapeKind } from "../editor/shapes";
import { EMPTY_HEADER_FOOTER, HEADER_DISTANCE_TWIPS, ZONES, hasContent, type HeaderFooter, type PartContent } from "../editor/headerFooter";
import type { PageSetup } from "../editor/page";
import { DEFAULT_NOTES, WORD_NOTE_FORMATS, type NoteNumbering, type NoteSettings } from "../editor/notes";
import { DEFAULT_STYLES, NAMED_STYLES, STYLE_ALIGN, WORD_STYLE_NAMES, isNamedStyle, type DocStyles, type StyleDef } from "../editor/styles";

/** Die Zeilen des Textes einer Form, jede in ihren Stücken */
function textLines(shape: Parameters<typeof runsOf>[0]) {
  const lines: ReturnType<typeof runsOf>[] = [[]];
  for (const run of runsOf(shape)) {
    run.text.split("\n").forEach((text, i) => {
      if (i) lines.push([]);
      // Auch eine leere Zeile behält ihre Schrift, sonst wäre sie in Word anders hoch
      if (text || !lines[lines.length - 1].length) lines[lines.length - 1].push({ ...run, text });
    });
  }
  return lines.map((line) => (line.length > 1 ? line.filter((run) => run.text) : line));
}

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
  /** Kopf- und Fußzeile (Standard: keine) */
  headerFooter?: HeaderFooter;
  /** Formatvorlagen (Standard: die von Word) */
  styles?: DocStyles;
}

// --- Formatvorlagen, spiegeln editor.css -------------------------------------------------------

/** Halbe Punkte: Word speichert Schriftgrößen so */
const half = (pt: number) => Math.round(pt * 2);

const LIST_INDENT = 720;
const LIST_HANGING = 360;

type HeadingLevel = 1 | 2 | 3;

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
  strike?: boolean;
  script?: "superscript" | "subscript";
  /** Texthervorhebung als Hex ohne "#" */
  highlight?: string;
  /** Ziel eines Hyperlinks */
  link?: string;
  font?: string;
  sizePt?: number;
  /** Hex ohne "#" oder "auto" */
  color?: string;
}

type Align = "left" | "center" | "right" | "justify";

interface Ctx {
  d: D;
  shapes: typeof DocxShapes;
  numbering: Docx.INumberingOptions["config"][number][];
  lists: number;
  /** Einfacher Zeilenabstand, kein Abstand nach dem Absatz (in Tabellenzellen sowie in Kopf- und Fußzeilen) */
  inCell: boolean;
  /** Breite des Textes zwischen den Rändern in Twips (für Tabellen ohne Spaltenbreiten) */
  contentWidth: number;
  /** Das Dokument hat ein Inhaltsverzeichnis: Überschriften bekommen Lesezeichen als Ziel der Einträge */
  toc: boolean;
  /** Wie viele Überschriften (mit Text) bisher gelesen wurden */
  headings: number;
  /** Die Bezeichnungen, für die das Dokument ein Abbildungsverzeichnis hat: ihre Beschriftungen bekommen Lesezeichen */
  captionLists: Set<string>;
  /** Die Texte der Fuß- und Endnoten in Lesereihenfolge; die Kennung in der Datei ist die Stelle darin ab 1 */
  footnotes: JSONContent[][];
  endnotes: JSONContent[][];
}

/** Name des Lesezeichens der n-ten Beschriftung einer Bezeichnung (Ziel der Einträge im Abbildungsverzeichnis) */
const captionBookmark = (label: string, n: number) => `_TocCaption_${label.replace(/[^A-Za-z0-9]/g, "_")}_${n}`;

/** Block des Dokuments: Absatz, Tabelle oder Inhaltsverzeichnis */
type Block = Docx.Paragraph | Docx.Table | Docx.TableOfContents;

/** Bilder, die Word aus einer Data-URL lesen kann: Typ in der .docx und Typ in der Data-URL */
const IMAGE_TYPES: Record<string, "png" | "jpg" | "gif" | "bmp"> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/bmp": "bmp" };

/** Zerlegt eine Data-URL in Typ und Bytes */
function decodeDataUrl(src: string): { type: "png" | "jpg" | "gif" | "bmp"; data: Uint8Array } {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(src);
  const type = match ? IMAGE_TYPES[match[1]] : undefined;
  if (!match || !type) throw new Error("Ein Bild liegt in einem Format vor, das Word nicht kennt (erlaubt: PNG, JPEG, GIF, BMP).");
  const binary = atob(match[2]);
  const data = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
  return { type, data };
}

/** Entfernt Steuerzeichen, die in XML nicht erlaubt sind */
const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");

function fmtOf(node: JSONContent): Fmt {
  const fmt: Fmt = {};
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") fmt.bold = true;
    else if (mark.type === "italic") fmt.italics = true;
    else if (mark.type === "underline") fmt.underline = true;
    else if (mark.type === "strike") fmt.strike = true;
    else if (mark.type === "superscript" || mark.type === "subscript") fmt.script = mark.type;
    else if (mark.type === "highlight") fmt.highlight = cleanColor(mark.attrs?.color) ?? undefined;
    else if (mark.type === "link") fmt.link = isDocLink(mark.attrs?.href) ? mark.attrs.href : undefined;
    else if (mark.type === "textStyle") {
      const family = findFont(mark.attrs?.fontFamily as string | null | undefined);
      if (family) fmt.font = family.name;
      // Ausdrücklich abgeschaltet (fett in einer fetten Überschrift): nur gilt, wenn der Text es nicht selbst hat
      if (mark.attrs?.boldOff === true && fmt.bold === undefined) fmt.bold = false;
      if (mark.attrs?.italicOff === true && fmt.italics === undefined) fmt.italics = false;
      const size = mark.attrs?.fontSize;
      if (typeof size === "number" && size > 0) fmt.sizePt = size;
      const color = cleanColor(mark.attrs?.color);
      if (color) fmt.color = color;
    } else throw new Error(`Die Formatierung „${mark.type}“ kann noch nicht nach Word exportiert werden.`);
  }
  return fmt;
}

function fontOptions(name: string): Docx.IFontAttributesProperties {
  return { ascii: name, hAnsi: name, cs: name, eastAsia: name };
}

/** Die Zeichenformate eines Laufs für die Bibliothek */
function runOptions(ctx: Ctx, f: Fmt): Docx.IRunOptions {
  // Die Farben des Textmarkers von Word heißen in der Datei beim Namen; jede andere wird zur Schattierung
  const marker = HIGHLIGHT_COLORS.find((c) => c.hex === f.highlight);
  return {
    bold: f.bold,
    italics: f.italics,
    underline: f.underline ? { type: ctx.d.UnderlineType.SINGLE } : undefined,
    strike: f.strike,
    superScript: f.script === "superscript" || undefined,
    subScript: f.script === "subscript" || undefined,
    highlight: marker?.val,
    shading: f.highlight && !marker ? { type: ctx.d.ShadingType.CLEAR, color: "auto", fill: f.highlight } : undefined,
    style: f.link ? "Hyperlink" : undefined,
    font: f.font ? fontOptions(f.font) : undefined,
    size: f.sizePt ? half(f.sizePt) : undefined,
    color: f.color,
  };
}

function textRun(ctx: Ctx, node: JSONContent): Docx.TextRun {
  const text = clean(node.text ?? "");
  // Ein Tabulator im Text ist in Word ein eigenes Element (`w:tab`), kein Zeichen im Text
  if (text.includes("\t")) return new ctx.d.TextRun({ ...runOptions(ctx, fmtOf(node)), children: text.split("\t").flatMap((part, i) => (i === 0 ? [part] : [new ctx.d.Tab(), part])) });
  return new ctx.d.TextRun({ ...runOptions(ctx, fmtOf(node)), text });
}

/**
 * Die Absatzmarke bekommt Schrift und Größe des Textes, wenn alle Läufe dieselben haben. So verhält sich Word, wenn man
 * einen ganzen Absatz markiert und umstellt; sonst bliebe die Marke bei 11 pt und machte die letzte Zeile höher.
 */
function markFormat(nodes: JSONContent[]): Pick<Fmt, "font" | "sizePt" | "color"> {
  const texts = nodes.filter((n) => n.type === "text");
  if (texts.length === 0) return {};
  const first = fmtOf(texts[0]);
  const same = texts.every((t) => {
    const f = fmtOf(t);
    return f.font === first.font && f.sizePt === first.sizePt;
  });
  const color = texts.every((t) => fmtOf(t).color === first.color) ? first.color : undefined;
  return { ...(same ? { font: first.font, sizePt: first.sizePt } : {}), color };
}

/** Die Formatierung der Absatzmarke für die Bibliothek, oder nichts */
function markRun(mark: Pick<Fmt, "font" | "sizePt" | "color">): Docx.IParagraphOptions["run"] {
  if (!mark.font && !mark.sizePt && !mark.color) return undefined;
  return { font: mark.font ? fontOptions(mark.font) : undefined, size: mark.sizePt ? half(mark.sizePt) : undefined, color: mark.color };
}

/** Seitenzahl und Seitenanzahl: Felder (PAGE und NUMPAGES), die Word beim Öffnen selbst ausrechnet */
function fieldRun(ctx: Ctx, node: JSONContent): Docx.TextRun {
  const { PageNumber } = ctx.d;
  return new ctx.d.TextRun({ ...runOptions(ctx, fmtOf(node)), children: [node.type === "pageNumber" ? PageNumber.CURRENT : PageNumber.TOTAL_PAGES] });
}

/**
 * Die Zahl einer Beschriftung als Feld `SEQ Abbildung \* ARABIC`, mit der Zahl, die der Editor zeigt, als Ergebnis (Word
 * zählt beim Aktualisieren selbst neu). Die Bibliothek setzt das Ergebnis in einen Lauf; er bekommt hier die Formatierung.
 */
function captionField(ctx: Ctx, node: JSONContent): Docx.ParagraphChild {
  const label = typeof node.attrs?.label === "string" && node.attrs.label ? node.attrs.label : "Abbildung";
  const result = { ...runOptions(ctx, fmtOf(node)), text: String(Number(node.attrs?.n) || 1) };
  return new ctx.d.SimpleField(` SEQ ${label} \\* ARABIC `, result as unknown as string);
}

/** Ein Bild in der Zeile (in Kopf- und Fußzeile, z. B. ein Logo) */
function inlineImageRun(ctx: Ctx, node: JSONContent): Docx.ImageRun {
  const { src, alt, width, height } = node.attrs ?? {};
  if (typeof src !== "string") throw new Error("Ein Bild hat keine Bilddaten.");
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0 && h > 0)) throw new Error("Ein Bild hat keine Größe.");
  const { type, data } = decodeDataUrl(src);
  return new ctx.d.ImageRun({
    type,
    data,
    transformation: { width: w, height: h },
    altText: { name: typeof alt === "string" && alt ? alt : "Bild", description: typeof alt === "string" ? alt : "", title: "" },
  });
}

function inlineContent(ctx: Ctx, node: JSONContent): Docx.ParagraphChild[] {
  const out: Docx.ParagraphChild[] = [];
  // Aufeinanderfolgende Läufe mit demselben Ziel sind ein Hyperlink
  let link: { href: string; runs: Docx.TextRun[] } | null = null;
  const closeLink = () => {
    // Ein Verweis auf eine Stelle im Dokument ("#Name") zeigt auf ein Lesezeichen, ein Web-Link auf eine Adresse
    if (link) out.push(isBookmarkLink(link.href) ? new ctx.d.InternalHyperlink({ anchor: link.href.slice(1), children: link.runs }) : new ctx.d.ExternalHyperlink({ link: link.href, children: link.runs }));
    link = null;
  };
  for (const child of node.content ?? []) {
    if (child.type === "text") {
      if (!child.text) continue;
      const href = fmtOf(child).link;
      if (link && link.href !== href) closeLink();
      if (href) (link ??= { href, runs: [] }).runs.push(textRun(ctx, child));
      else out.push(textRun(ctx, child));
      continue;
    }
    closeLink();
    if (child.type === "hardBreak") out.push(new ctx.d.TextRun({ break: 1 }));
    else if (child.type === "pageNumber" || child.type === "pageCount") out.push(fieldRun(ctx, child));
    else if (child.type === "captionNumber") out.push(captionField(ctx, child));
    else if (child.type === "inlineImage") out.push(inlineImageRun(ctx, child));
    else if (child.type === "footnote") {
      const end = child.attrs?.end === true;
      const list = end ? ctx.endnotes : ctx.footnotes;
      list.push((child.attrs?.content as JSONContent[] | null) ?? []);
      const reference = end ? new ctx.d.EndnoteIdReference(list.length) : new ctx.d.FootnoteReference(list.length);
      out.push(new ctx.d.TextRun({ ...runOptions(ctx, fmtOf(child)), style: end ? "EndnoteReference" : "FootnoteReference", children: [reference] }));
    }
    else throw new Error(`Der Inhalt „${child.type}“ kann noch nicht nach Word exportiert werden.`);
  }
  closeLink();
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

/** Abstände eines Absatzes: in Tabellenzellen die der Zelle, darüber die eigenen Werte */
function spacingOf(ctx: Ctx, own: ParaFormat): Docx.IParagraphOptions["spacing"] {
  const spacing = {
    // In Tabellenzellen wie im Editor: einfacher Zeilenabstand, kein Abstand nach dem Absatz
    ...(ctx.inCell ? { before: 0, after: 0, line: 240 } : {}),
    ...(own.spaceBefore !== undefined ? { before: own.spaceBefore } : {}),
    ...(own.spaceAfter !== undefined ? { after: own.spaceAfter } : {}),
    ...(own.lineSpacing !== undefined ? { line: own.lineSpacing } : {}),
  };
  if (Object.keys(spacing).length === 0) return undefined;
  return "line" in spacing ? { ...spacing, lineRule: ctx.d.LineRuleType.AUTO } : spacing;
}

/** Eigene Einzüge; was nicht abweicht, bleibt bei der Vorlage */
function indentOf(own: ParaFormat): Docx.IParagraphOptions["indent"] {
  const { indentLeft, indentRight, firstLine } = own;
  if (indentLeft === undefined && indentRight === undefined && firstLine === undefined) return undefined;
  return {
    ...(indentLeft !== undefined ? { left: indentLeft } : {}),
    ...(indentRight !== undefined ? { right: indentRight } : {}),
    ...(firstLine === undefined ? {} : firstLine < 0 ? { hanging: -firstLine } : { firstLine }),
  };
}

/** Die Tabstopps eines Absatzes, wie Word sie schreibt (Art, Stelle in Twips, Füllzeichen) */
function tabStopsOf(ctx: Ctx, attrs: JSONContent["attrs"]): Docx.IParagraphOptions["tabStops"] {
  const stops = cleanTabStops(attrs?.tabStops);
  if (!stops) return undefined;
  const { TabStopType, LeaderType } = ctx.d;
  const types = { left: TabStopType.LEFT, center: TabStopType.CENTER, right: TabStopType.RIGHT, decimal: TabStopType.DECIMAL } as const;
  const leaders = { none: undefined, dot: LeaderType.DOT, hyphen: LeaderType.HYPHEN, underscore: LeaderType.UNDERSCORE } as const;
  return stops.map((s) => ({ type: types[s.type], position: s.pos, ...(leaders[s.leader] ? { leader: leaders[s.leader] } : {}) }));
}

const EMU_PER_PX = 9525;

/** Die Namen der Formen bei der Bibliothek, wo sie anders heißen als in der Word-Datei */
const SHAPE_TYPES: Partial<Record<ShapeKind, string>> = {
  lineArrow: "line",
  lineDouble: "line",
  rect: "rectangle",
  roundRect: "roundedRectangle",
  rtTriangle: "rightTriangle",
  plus: "cross",
  homePlate: "pentagonArrow",
  wedgeRectCallout: "rectangularCallout",
  wedgeRoundRectCallout: "roundedRectangularCallout",
  wedgeEllipseCallout: "ellipticalCallout",
};

/** Die verankerten Formen eines Absatzes als frei stehende Word-Formen (Lage zum Papierrand und zur Oberkante des Absatzes) */
function shapeRuns(ctx: Ctx, node: JSONContent): Docx.ParagraphChild[] {
  const { d, shapes } = ctx;
  return (cleanShapes(node.attrs?.shapes) ?? []).map((s, index) => {
    // Ein frei stehendes Bild: ein verankertes Bild (Lage zum Papierrand und zur Oberkante des Absatzes), keine Form
    if (s.image) {
      const { type, data } = decodeDataUrl(s.image.src);
      const crop = s.image.crop;
      return new d.ImageRun({
        type,
        data,
        transformation: { width: s.width, height: s.height },
        ...(crop ? { crop: { left: crop.l * 100, top: crop.t * 100, right: crop.r * 100, bottom: crop.b * 100 } } : {}),
        altText: { name: s.image.alt || "Bild", description: s.image.alt ?? "", title: "" },
        outline: s.stroke ? { type: "solidFill", solidFillType: "rgb", value: s.stroke, width: Math.round(s.strokeWidth * 9525) } : undefined,
        floating: {
          horizontalPosition: { relative: d.HorizontalPositionRelativeFrom.PAGE, offset: Math.round(s.x * EMU_PER_PX) },
          verticalPosition: { relative: d.VerticalPositionRelativeFrom.PARAGRAPH, offset: Math.round(s.y * EMU_PER_PX) },
          behindDocument: s.behind,
          zIndex: index + 1,
          allowOverlap: true,
          wrap: { type: d.TextWrappingType.NONE },
        },
      }) as unknown as Docx.ParagraphChild;
    }
    return (
      new shapes.ShapeRun({
        type: (SHAPE_TYPES[s.kind] ?? s.kind) as "rectangle",
        transformation: { width: s.width, height: s.height, ...(s.flipH || s.flipV ? { flip: { horizontal: !!s.flipH, vertical: !!s.flipV } } : {}) },
        floating: {
          horizontalPosition: { relative: d.HorizontalPositionRelativeFrom.PAGE, offset: Math.round(s.x * EMU_PER_PX) },
          verticalPosition: { relative: d.VerticalPositionRelativeFrom.PARAGRAPH, offset: Math.round(s.y * EMU_PER_PX) },
          behindDocument: s.behind,
          // spätere Formen liegen wie im Editor oben
          zIndex: index + 1,
          allowOverlap: true,
          wrap: { type: d.TextWrappingType.NONE },
        },
        ...(s.fill ? { fill: s.fill } : {}),
        // Text in der Form: ein Absatz je Zeile, mit den Abständen von Words Textfeldern (7,2 pt links und rechts, 3,6 pt oben und unten)
        ...(s.text
          ? {
              children: textLines(s).map(
                (line) =>
                  new d.Paragraph({
                    alignment: s.textAlign === "center" ? d.AlignmentType.CENTER : s.textAlign === "right" ? d.AlignmentType.RIGHT : undefined,
                    spacing: { before: 0, after: 0, line: 240, lineRule: d.LineRuleType.AUTO },
                    children: line.map((run) => new d.TextRun({ text: clean(run.text), size: half(run.size), bold: run.bold || undefined, italics: run.italic || undefined, color: textColorOf({ fill: s.fill, textColor: run.color === "auto" ? undefined : run.color }) })),
                  }),
              ),
              textOptions: { verticalAlignment: s.textTop ? ("top" as const) : ("center" as const), margins: { top: 3.6, bottom: 3.6, left: 7.2, right: 7.2 } },
            }
          : {}),
        line: s.stroke
          ? {
              color: s.stroke,
              width: Math.round(s.strokeWidth * 75) / 100,
              ...(s.kind === "lineArrow" || s.kind === "lineDouble" ? { endArrow: "triangle" as const } : {}),
              ...(s.kind === "lineDouble" ? { startArrow: "triangle" as const } : {}),
            }
          : "none",
      }) as unknown as Docx.ParagraphChild
    );
  });
}

function paragraphOptions(ctx: Ctx, node: JSONContent): Docx.IParagraphOptions {
  // Ein leerer Absatz hat die Schrift, die er sich gemerkt hat (neue Tabellenzeile)
  const saved = node.attrs?.markFormat as JSONContent["marks"] | null | undefined;
  const mark = markFormat(node.content?.length ? node.content : saved ? [{ type: "text", text: "", marks: saved }] : []);
  const own = paraFormatOf(node.attrs);
  let children = [...shapeRuns(ctx, node), ...inlineContent(ctx, node)];
  // Eine Beschriftung, die im Abbildungsverzeichnis steht, ist ein Lesezeichen, auf das der Eintrag verweist
  const caption = (node.content ?? []).find((c) => c.type === "captionNumber");
  const label = typeof caption?.attrs?.label === "string" ? caption.attrs.label : "";
  if (caption && ctx.captionLists.has(label)) children = [new ctx.d.Bookmark({ id: captionBookmark(label, Number(caption.attrs?.n) || 1), children })];
  // Lesezeichen, auf die Verweise im Text zeigen
  for (const name of cleanBookmarks(node.attrs?.bookmarks) ?? []) children = [new ctx.d.Bookmark({ id: name, children })];
  return {
    children,
    // Die Vorlage der Galerie, die der Absatz nennt (Titel, Zitat, ...)
    style: isNamedStyle(node.attrs?.paraStyle) ? WORD_STYLE_NAMES[node.attrs.paraStyle].id : undefined,
    alignment: alignmentOf(ctx, node),
    pageBreakBefore: !ctx.inCell && node.attrs?.pageBreakBefore === true ? true : undefined,
    spacing: spacingOf(ctx, own),
    indent: indentOf(own),
    tabStops: tabStopsOf(ctx, node.attrs),
    run: markRun(mark),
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

function listBlocks(ctx: Ctx, list: JSONContent, nesting: Nesting, out: Block[]): void {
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
        const own = paraFormatOf(child.attrs);
        const spaced = own.spaceBefore !== undefined || own.spaceAfter !== undefined;
        out.push(
          new ctx.d.Paragraph({
            ...paragraphOptions(ctx, child),
            style: "ListParagraph",
            // Die Listenvorlage lässt zwischen Einträgen keinen Abstand. Ein eigener Abstand braucht das Gegenteil; dann
            // gilt der andere ausdrücklich als 0, sonst käme der der Vorlage Standard dazu (den zeigt der Editor nicht)
            ...(spaced ? { contextualSpacing: false, spacing: spacingOf(ctx, { spaceBefore: 0, spaceAfter: 0, ...own }) } : {}),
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

// --- Bilder --------------------------------------------------------------------------------------

/**
 * Ein Bild steht in Word in einem eigenen Absatz mit einfachem Zeilenabstand (der Zeilenabstand 1,08 würde die Zeile
 * mit dem Bild entsprechend höher machen). Die Größe geht in px bei 96 dpi hinein, die Bibliothek rechnet sie in EMU um.
 */
function imageParagraph(ctx: Ctx, node: JSONContent): Docx.Paragraph {
  const { src, alt, width, height } = node.attrs ?? {};
  if (typeof src !== "string") throw new Error("Ein Bild hat keine Bilddaten.");
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0 && h > 0)) throw new Error("Ein Bild hat keine Größe.");
  const { type, data } = decodeDataUrl(src);
  const crop = cleanCrop(node.attrs?.crop);
  return new ctx.d.Paragraph({
    alignment: alignmentOf(ctx, node),
    spacing: { before: 0, after: ctx.inCell ? 0 : undefined, line: 240, lineRule: ctx.d.LineRuleType.AUTO },
    children: [
      new ctx.d.ImageRun({
        type,
        data,
        transformation: { width: w, height: h },
        // Anteile in Prozent, die an jeder Kante wegfallen (a:srcRect)
        ...(crop ? { crop: { left: crop.l * 100, top: crop.t * 100, right: crop.r * 100, bottom: crop.b * 100 } } : {}),
        altText: { name: typeof alt === "string" && alt ? alt : "Bild", description: typeof alt === "string" ? alt : "", title: "" },
      }),
    ],
  });
}

// --- Tabellen ------------------------------------------------------------------------------------

const px2twips = (px: number) => Math.round(px * 15);

/** Absätze und Listen einer Zelle */
function cellBlocks(ctx: Ctx, cell: JSONContent): Docx.Paragraph[] {
  const out: Block[] = [];
  const before = ctx.inCell;
  ctx.inCell = true;
  try {
    for (const node of cell.content ?? []) {
      if (node.type === "paragraph") out.push(new ctx.d.Paragraph(paragraphOptions(ctx, node)));
      else if (node.type === "image") out.push(imageParagraph(ctx, node));
      else if (node.type === "bulletList" || node.type === "orderedList") listBlocks(ctx, node, { depth: 0, bullet: 0, ordered: 0 }, out);
      else throw new Error(`Der Inhalt „${node.type}“ in einer Tabellenzelle kann noch nicht nach Word exportiert werden.`);
    }
  } finally {
    ctx.inCell = before;
  }
  if (out.length === 0) out.push(new ctx.d.Paragraph({}));
  return out as Docx.Paragraph[];
}

/** Die Rahmen einer Zelle, wenn sie vom einfachen Rahmen der Tabelle abweichen */
function cellBorders(d: Ctx["d"], attrs: Record<string, unknown>) {
  if (!attrs.borders && !attrs.borderless) return undefined;
  const styles: Record<LineStyle, (typeof d.BorderStyle)[keyof typeof d.BorderStyle]> = {
    single: d.BorderStyle.SINGLE,
    dashed: d.BorderStyle.DASHED,
    dotted: d.BorderStyle.DOTTED,
    double: d.BorderStyle.DOUBLE,
  };
  const side = (name: Side) => {
    const border = sideOf(attrs, name);
    return border === "none" ? { style: d.BorderStyle.NIL, size: 0, color: "auto" } : { style: styles[border.style], size: border.size, color: border.color, space: 0 };
  };
  return { top: side("top"), bottom: side("bottom"), left: side("left"), right: side("right") };
}

/**
 * Baut eine Tabelle. Spaltenbreiten stehen an den Zellen (colwidth, px je Spalte, bei verbundenen Zellen mehrere); das
 * Raster der Tabelle ergibt sich aus allen Zeilen, wobei Zellen, die von oben herunterreichen (rowspan), Plätze belegen.
 */
function tableBlock(ctx: Ctx, table: JSONContent): Docx.Table {
  const { d } = ctx;
  const rows = table.content ?? [];
  const widths: (number | undefined)[] = [];
  /** Wie viele Zeilen jede Spalte noch von einer Zelle darüber belegt ist */
  const covered: number[] = [];
  const placed: { cell: JSONContent; col: number; span: number }[][] = [];

  for (const row of rows) {
    if (row.type !== "tableRow") throw new Error(`Der Inhalt „${row.type}“ steht in keiner Tabelle und kann nicht exportiert werden.`);
    const cells: { cell: JSONContent; col: number; span: number }[] = [];
    let col = 0;
    for (const cell of row.content ?? []) {
      if (cell.type !== "tableCell") throw new Error(`Der Inhalt „${cell.type}“ in einer Tabellenzeile kann noch nicht nach Word exportiert werden.`);
      while ((covered[col] ?? 0) > 0) col++;
      const span = Math.max(1, Number(cell.attrs?.colspan ?? 1) || 1);
      const rowSpan = Math.max(1, Number(cell.attrs?.rowspan ?? 1) || 1);
      const colwidth = cell.attrs?.colwidth as number[] | null | undefined;
      for (let i = 0; i < span; i++) {
        covered[col + i] = rowSpan; // wird unten pro Zeile um 1 verringert
        const w = colwidth?.[i];
        if (typeof w === "number" && w > 0 && widths[col + i] === undefined) widths[col + i] = px2twips(w);
      }
      cells.push({ cell, col, span });
      col += span;
    }
    placed.push(cells);
    // Diese Zeile ist vorbei: jede belegte Spalte ist eine Zeile weniger belegt. Die Zellen dieser Zeile hatten ihre
    // Spalten eben erst auf rowSpan gesetzt, zählen aber schon als diese Zeile.
    for (let c = 0; c < covered.length; c++) if ((covered[c] ?? 0) > 0) covered[c]--;
  }

  const columns = Math.max(0, ...placed.map((cells) => cells.reduce((m, c) => Math.max(m, c.col + c.span), 0)));
  if (columns === 0) throw new Error("Eine Tabelle ohne Zellen kann nicht exportiert werden.");
  // Spalten ohne Breite teilen sich den Rest der Textbreite
  const known = widths.reduce<number>((sum, w) => sum + (w ?? 0), 0);
  const unknown = Array.from({ length: columns }, (_, i) => i).filter((i) => widths[i] === undefined).length;
  const fill = unknown ? Math.max(360, Math.floor(Math.max(0, ctx.contentWidth - known) / unknown)) : 0;
  const grid = Array.from({ length: columns }, (_, i) => widths[i] ?? fill);
  const total = grid.reduce((a, b) => a + b, 0);

  const line = { style: d.BorderStyle.SINGLE, size: 4, color: "auto", space: 0 };
  return new d.Table({
    width: { size: total, type: d.WidthType.DXA },
    columnWidths: grid,
    layout: d.TableLayoutType.FIXED,
    margins: (table.attrs?.cellMargins as CellMargins | null | undefined) ?? DEFAULT_MARGINS,
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: placed.map((cells, r) => {
      const rowHeight = Number(rows[r].attrs?.rowHeight) || 0;
      return new d.TableRow({
          cantSplit: true,
          height: rowHeight ? { value: px2twips(rowHeight), rule: d.HeightRule.ATLEAST } : undefined,
          children: cells.map(({ cell, col, span }) => {
            const fillColor = cell.attrs?.background as string | null | undefined;
            const rowSpan = Math.max(1, Number(cell.attrs?.rowspan ?? 1) || 1);
            return new d.TableCell({
              children: cellBlocks(ctx, cell),
              width: { size: grid.slice(col, col + span).reduce((a, b) => a + b, 0), type: d.WidthType.DXA },
              columnSpan: span > 1 ? span : undefined,
              rowSpan: rowSpan > 1 ? rowSpan : undefined,
              borders: cellBorders(d, cell.attrs ?? {}),
              shading: fillColor ? { type: d.ShadingType.CLEAR, color: "auto", fill: fillColor } : undefined,
              verticalAlign: cell.attrs?.valign === "center" ? d.VerticalAlignTable.CENTER : cell.attrs?.valign === "bottom" ? d.VerticalAlignTable.BOTTOM : undefined,
            });
          }),
        });
    }),
  });
}

// --- Dokument ------------------------------------------------------------------------------------

function blocks(ctx: Ctx, doc: JSONContent): Block[] {
  const out: Block[] = [];
  for (const node of doc.content ?? []) {
    if (node.type === "paragraph") {
      out.push(new ctx.d.Paragraph({ ...paragraphOptions(ctx, node) }));
    } else if (node.type === "heading") {
      const level = Number(node.attrs?.level) as HeadingLevel;
      if (!(level === 1 || level === 2 || level === 3)) throw new Error(`Überschriften der Ebene ${node.attrs?.level} gibt es nicht.`);
      const H = ctx.d.HeadingLevel;
      const options = paragraphOptions(ctx, node);
      // Mit Inhaltsverzeichnis ist jede Überschrift ein Lesezeichen, auf das der Eintrag verweist (wie die _Toc-Marken von Word)
      const children = ctx.toc && textOf(node).trim() ? [new ctx.d.Bookmark({ id: tocBookmark(ctx.headings++), children: options.children as Docx.ParagraphChild[] })] : options.children;
      out.push(new ctx.d.Paragraph({ ...options, children, heading: level === 1 ? H.HEADING_1 : level === 2 ? H.HEADING_2 : H.HEADING_3 }));
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      listBlocks(ctx, node, { depth: 0, bullet: 0, ordered: 0 }, out);
    } else if (node.type === "tableOfContents") {
      out.push(...tocBlocks(ctx, node));
    } else if (node.type === "image") {
      out.push(imageParagraph(ctx, node));
    } else if (node.type === "table") {
      // Zwei Tabellen direkt hintereinander würde Word zu einer machen; dazwischen steht ein Absatz
      if (out[out.length - 1] instanceof ctx.d.Table) out.push(new ctx.d.Paragraph({}));
      out.push(tableBlock(ctx, node));
    } else throw new Error(`Der Inhalt „${node.type}“ kann noch nicht nach Word exportiert werden.`);
  }
  // Word verlangt mindestens einen Absatz, und hinter einer Tabelle am Ende des Textes ebenfalls einen
  if (out.length === 0 || out[out.length - 1] instanceof ctx.d.Table) out.push(new ctx.d.Paragraph({}));
  return out;
}

// --- Inhaltsverzeichnis --------------------------------------------------------------------------

/** Name des Lesezeichens der n-ten Überschrift (Word benennt sie ebenso: _Toc und eine Zahl) */
const tocBookmark = (index: number) => `_Toc${200000001 + index}`;

/** Der Text eines Absatzes oder einer Überschrift */
const textOf = (node: JSONContent): string => (node.content ?? []).map((c) => c.text ?? "").join("");

/**
 * Das Inhaltsverzeichnis als Feld `TOC \o "1-3" \h \z \u`, wie Word es schreibt, samt den Einträgen, die der Editor zeigt
 * (Text, Seitenzahl, Verweis auf die Überschrift). Word zeigt sie sofort und kann das Verzeichnis mit "Tabelle aktualisieren"
 * neu aufbauen. Der Titel steht davor in der Vorlage "Inhaltsverzeichnisüberschrift".
 */
function tocBlocks(ctx: Ctx, node: JSONContent): Block[] {
  const { d } = ctx;
  const title = (node.content ?? []).find((c) => c.type === "tocTitle");
  const entries = (node.content ?? []).filter((c) => c.type === "tocEntry" && Number(c.attrs?.level) > 0);
  const out: Block[] = [];
  if (title && textOf(title).trim()) out.push(new d.Paragraph({ style: "TOCHeading", pageBreakBefore: node.attrs?.pageBreakBefore === true ? true : undefined, children: [new d.TextRun({ text: clean(textOf(title)) })] }));

  // Die Bibliothek setzt den rechten Tabulator mit Punkten fest auf 9025 Twips; er gehört an den rechten Rand des Textes
  // und trägt das gewählte Füllzeichen. Ohne Seitenzahlen entfallen Tabulator und Zahl.
  const { levels, numbers, leader } = tocOptions(node.attrs);
  type Entry = { title: string; level: number; page?: number; href?: string };
  const proto = d.TableOfContents.prototype as unknown as {
    getTabStopsForLevel: (level: number, pageWidth?: number) => { type: string; position: number; leader?: string }[];
    buildCachedContentRun: (entry: Entry, properties: { hyperlink?: boolean }) => unknown;
  };
  const original = proto.getTabStopsForLevel;
  const originalRun = proto.buildCachedContentRun;
  proto.getTabStopsForLevel = function (this: unknown, level: number) {
    if (!numbers) return [];
    return original
      .call(this, level, ctx.contentWidth)
      .map((t) => (t.type !== "right" ? t : { type: t.type, position: t.position, ...(leader === "none" ? {} : { leader: leader === "line" ? "underscore" : "dot" }) }));
  };
  if (!numbers) proto.buildCachedContentRun = (entry, properties) => new d.TextRun({ style: properties.hyperlink && entry.href !== undefined ? "IndexLink" : undefined, text: entry.title });
  // Das Abbildungsverzeichnis: Feld `TOC \c "Abbildung"`; seine Einträge verweisen auf die Lesezeichen der Beschriftungen
  const captions = tocKind(node.attrs) === "captions";
  const label = tocCaptionLabel(node.attrs);
  const name = captions ? captionListTitle(label) : "Inhaltsverzeichnis";
  try {
    const options = captions
      ? {
          hyperlink: true,
          captionLabelIncludingNumbers: label,
          ...(numbers ? {} : { pageNumbersEntryLevelsRange: "1-1" }),
          hideTabAndPageNumbersInWebView: true,
          beginDirty: false,
        }
      : {
          hyperlink: true,
          headingStyleRange: `1-${levels}`,
          ...(numbers ? {} : { pageNumbersEntryLevelsRange: `1-${levels}` }),
          hideTabAndPageNumbersInWebView: true,
          useAppliedParagraphOutlineLevel: true,
          beginDirty: false,
        };
    if (entries.length === 0) {
      const text = textOf((node.content ?? []).find((c) => c.type === "tocEntry") ?? {});
      out.push(new d.TableOfContents(name, { ...options, contentChildren: [new d.Paragraph({ children: [new d.TextRun({ text: clean(text) })] })] }));
    } else {
      out.push(
        new d.TableOfContents(name, {
          ...options,
          cachedEntries: entries.map((e, i) => {
            const index = Number.isInteger(e.attrs?.index) ? (e.attrs?.index as number) : i;
            return {
              // Nummer und Text, wie Word sie im Verzeichnis zeigt; Word baut das Verzeichnis bei "Aktualisieren" selbst neu
              title: clean(`${typeof e.attrs?.label === "string" && e.attrs.label ? `${e.attrs.label} ` : ""}${textOf(e)}`),
              level: Math.min(3, Number(e.attrs?.level) || 1),
              page: typeof e.attrs?.page === "number" ? e.attrs.page : undefined,
              href: captions ? captionBookmark(label, index + 1) : tocBookmark(index),
            };
          }),
        }),
      );
    }
  } finally {
    proto.getTabStopsForLevel = original;
    proto.buildCachedContentRun = originalRun;
  }
  return out;
}

// --- Kopf- und Fußzeile -------------------------------------------------------------------------

/**
 * Absätze einer Kopf- oder Fußzeile: Vorlage "Header"/"Footer" (einfacher Zeilenabstand, kein Abstand danach). Die drei
 * Platzhalter stehen wie in Word in einem Absatz je Zeile, getrennt durch Tabulatoren: einer in der Mitte, einer am
 * rechten Rand des Textes. Ein leerer Platzhalter davor bekommt seinen Tabulator trotzdem, damit der Text an seinem Ort
 * bleibt.
 */
function headerFooterParagraphs(ctx: Ctx, part: PartContent, style: "Header" | "Footer"): Docx.Paragraph[] {
  const { d } = ctx;
  const lines = Math.max(1, ...ZONES.map((z) => part[z]?.content?.length ?? 0));
  const width = ctx.contentWidth;
  const out: Docx.Paragraph[] = [];
  const before = ctx.inCell;
  ctx.inCell = true;
  try {
    for (let i = 0; i < lines; i++) {
      const nodes = ZONES.map((z) => part[z]?.content?.[i]);
      for (const n of nodes) if (n && n.type !== "paragraph") throw new Error(`Der Inhalt „${n.type}“ in Kopf- oder Fußzeile kann noch nicht nach Word exportiert werden.`);
      const runs = nodes.map((n) => (n ? inlineContent(ctx, n) : []));
      const filled = runs.map((r) => r.length > 0);
      // Bis zum letzten gefüllten Platzhalter; dazwischen je ein Tabulator
      const last = filled.lastIndexOf(true);
      const children: Docx.ParagraphChild[] = [];
      for (let z = 0; z <= Math.max(0, last); z++) {
        if (z > 0) children.push(new d.TextRun({ children: [new d.Tab()] }));
        children.push(...runs[z]);
      }
      // Hat nur ein Platzhalter Text in dieser Zeile, bestimmt er Schrift und Größe der Absatzmarke
      const only = filled.filter(Boolean).length === 1 ? nodes[filled.indexOf(true)] : undefined;
      const mark = only ? markFormat(only.content ?? []) : {};
      out.push(
        new d.Paragraph({
          children,
          style,
          tabStops: [
            { type: d.TabStopType.CENTER, position: Math.round(width / 2) },
            { type: d.TabStopType.RIGHT, position: width },
          ],
          spacing: { before: 0, after: 0, line: 240, lineRule: d.LineRuleType.AUTO },
          run: markRun(mark),
        }),
      );
    }
  } finally {
    ctx.inCell = before;
  }
  return out;
}

/** Die Zählweisen wie Word sie beim Abschnitt nennt (w:footnotePr, w:endnotePr); leer, wenn alles wie ohne Angabe ist */
function noteProperties(notes: NoteSettings): string {
  const of = (tag: string, own: NoteNumbering, standard: NoteNumbering) => {
    const parts = [
      own.format !== standard.format ? `<w:numFmt w:val="${WORD_NOTE_FORMATS[own.format]}"/>` : "",
      own.start !== standard.start ? `<w:numStart w:val="${own.start}"/>` : "",
      own.restartEachPage ? '<w:numRestart w:val="eachPage"/>' : "",
    ].join("");
    return parts ? `<${tag}>${parts}</${tag}>` : "";
  };
  return of("w:footnotePr", notes.foot, DEFAULT_NOTES.foot) + of("w:endnotePr", notes.end, DEFAULT_NOTES.end);
}

/**
 * Zwei Nacharbeiten, die die Bibliothek nicht selbst kann: Sie setzt auch in die Trennstriche der Fuß- und Endnoten ein
 * Nummernzeichen (Word tut das nicht), und sie kennt die Zählweisen nicht.
 */
async function finishNotes(bytes: Uint8Array, numbering: string): Promise<Uint8Array> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes);
  const change = async (path: string, edit: (xml: string) => string) => {
    const xml = await zip.file(path)?.async("string");
    if (xml) zip.file(path, edit(xml));
  };
  const separatorNumber = /<w:r><w:rPr><w:rStyle w:val="(?:Footnote|Endnote)Reference"\/><\/w:rPr><w:(?:footnote|endnote)Ref\/><\/w:r>(?=<w:r><w:(?:continuationSeparator|separator)\/>)/g;
  for (const path of ["word/footnotes.xml", "word/endnotes.xml"]) await change(path, (xml) => xml.replace(separatorNumber, ""));
  // In w:sectPr stehen sie nach den Verweisen auf Kopf- und Fußzeile und vor allem anderen
  if (numbering) await change("word/document.xml", (xml) => xml.replace(/<w:sectPr\b[^>]*>(?:<w:(?:header|footer)Reference\b[^>]*\/>)*/, (start) => start + numbering));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Baut die Word-Datei und gibt ihre Bytes zurück */
export async function buildDocx(content: JSONContent, page: PageSetup, options: ExportOptions = {}): Promise<Uint8Array> {
  const [d, shapes] = await Promise.all([import("docx"), import("docx/shapes")]);
  const tocs = (content.content ?? []).filter((n) => n.type === "tableOfContents");
  const ctx: Ctx = {
    d,
    shapes,
    numbering: [],
    lists: 0,
    inCell: false,
    contentWidth: page.width - page.marginLeft - page.marginRight,
    toc: tocs.some((n) => tocKind(n.attrs) === "headings"),
    headings: 0,
    footnotes: [],
    endnotes: [],
    captionLists: new Set(tocs.filter((n) => tocKind(n.attrs) === "captions").map((n) => tocCaptionLabel(n.attrs))),
  };
  const children = blocks(ctx, content);
  // Die Fuß- und Endnoten selbst (die Nummer davor setzt die Bibliothek wie Word an den Anfang des ersten Absatzes)
  const notesOf = (list: JSONContent[][], style: string) =>
    Object.fromEntries(list.map((paragraphs, i) => [i + 1, { children: (paragraphs.length ? paragraphs : [{ type: "paragraph" }]).map((p) => new d.Paragraph({ ...paragraphOptions(ctx, p), style })) }]));
  const footnotes = notesOf(ctx.footnotes, "FootnoteText");
  const endnotes = notesOf(ctx.endnotes, "EndnoteText");
  const hf = options.headerFooter ?? EMPTY_HEADER_FOOTER;
  const headerOf = (part: PartContent | null) => (part && hasContent(part) ? new d.Header({ children: headerFooterParagraphs(ctx, part, "Header") }) : undefined);
  const footerOf = (part: PartContent | null) => (part && hasContent(part) ? new d.Footer({ children: headerFooterParagraphs(ctx, part, "Footer") }) : undefined);
  const header = headerOf(hf.header);
  const footer = footerOf(hf.footer);
  // Erste Seite anders: auch eine leere erste Seite steht ausdrücklich in der Datei
  const firstHeader = hf.first ? (headerOf(hf.first.header) ?? new d.Header({ children: [new d.Paragraph({ style: "Header" })] })) : undefined;
  const firstFooter = hf.first ? (footerOf(hf.first.footer) ?? new d.Footer({ children: [new d.Paragraph({ style: "Footer" })] })) : undefined;

  const styles = options.styles ?? DEFAULT_STYLES;
  const normal = styles.paragraph;
  // Ein anderes Füllzeichen als Punkte steht auch in den Vorlagen "Verzeichnis 1 bis 3": so bleibt es, wenn Word das
  // Verzeichnis neu aufbaut
  const toc = tocs.find((n) => tocKind(n.attrs) === "headings");
  const { numbers: tocNumbers, leader: tocLeader } = tocOptions(toc?.attrs);
  const tocTabs =
    toc && tocNumbers && tocLeader !== "dot"
      ? { tabStops: [{ type: d.TabStopType.RIGHT, position: ctx.contentWidth, ...(tocLeader === "line" ? { leader: d.LeaderType.UNDERSCORE } : {}) }] }
      : {};
  /** Zeichenformat einer Vorlage; Überschriften schreiben alles ausdrücklich, damit sie nicht von Standard erben */
  const runOf = (st: StyleDef, explicit: boolean): Docx.IRunStylePropertiesOptions => ({
    font: fontOptions(st.fontFamily),
    size: half(st.fontSize),
    bold: explicit ? st.bold : st.bold || undefined,
    italics: explicit ? st.italic : st.italic || undefined,
    underline: st.underline ? { type: d.UnderlineType.SINGLE } : explicit && normal.underline ? { type: d.UnderlineType.NONE } : undefined,
    color: st.color ?? (explicit ? "auto" : undefined),
  });
  /** Abstände und Einzüge einer Vorlage; ein negativer Einzug der ersten Zeile ist ein hängender */
  const paraOf = (st: StyleDef) => ({
    spacing: { before: st.spaceBefore, after: st.spaceAfter, line: st.lineSpacing, lineRule: d.LineRuleType.AUTO },
    indent: { left: st.indentLeft, right: st.indentRight, ...(st.firstLine < 0 ? { hanging: -st.firstLine } : { firstLine: st.firstLine }) },
  });
  // Nummerierung der Überschriften: eine Mehrstufige Liste, deren Ebenen mit den Vorlagen Überschrift 1 bis 3 verknüpft sind
  const HEADING_LIST = "schreiber-headings";
  const FORMATS = { decimal: d.LevelFormat.DECIMAL, lowerLetter: d.LevelFormat.LOWER_LETTER, upperLetter: d.LevelFormat.UPPER_LETTER, lowerRoman: d.LevelFormat.LOWER_ROMAN, upperRoman: d.LevelFormat.UPPER_ROMAN } as const;
  const SUFFIXES = { tab: d.LevelSuffix.TAB, space: d.LevelSuffix.SPACE, none: d.LevelSuffix.NOTHING } as const;
  const anyNumbered = ([1, 2, 3] as const).some((l) => styles[`h${l}`].numbering);
  if (anyNumbered) {
    ctx.numbering.push({
      reference: HEADING_LIST,
      levels: ([1, 2, 3] as const).map((l) => {
        const st = styles[`h${l}`];
        const nb = st.numbering;
        return {
          level: l - 1,
          format: FORMATS[nb?.format ?? "decimal"],
          text: nb?.text ?? `%${l}`,
          start: nb?.start ?? 1,
          suffix: SUFFIXES[nb?.follow ?? "tab"],
          alignment: d.AlignmentType.LEFT,
          // Einzug der Ebene wie der der Vorlage; die Vorlage gilt in Word vor der Ebene, beide sind gleich
          style: { paragraph: { indent: paraOf(st).indent }, ...(nb ? { style: `Heading${l}` } : {}) },
        };
      }),
    });
  }
  const heading = (level: HeadingLevel) => ({
    run: runOf(styles[`h${level}`], true),
    paragraph: {
      keepNext: true,
      keepLines: true,
      ...paraOf(styles[`h${level}`]),
      ...(styles[`h${level}`].numbering ? { numbering: { reference: HEADING_LIST, level: level - 1 } } : {}),
      outlineLevel: level - 1,
    },
  });
  /** Ohne Einzug (Kopf- und Fußzeile erben ihn sonst von Standard) */
  const noIndent = { left: 0, right: 0, firstLine: 0 };

  const doc = new d.Document({
    creator: "Schreiber",
    title: options.title,
    lastModifiedBy: "Schreiber",
    // Word 2013 und neuer: gleiche Zeilen- und Abstandsregeln wie ein in Word 365 angelegtes Dokument
    compatibility: { version: 15 },
    // Der Abstand der Standardtabstopps steht in der Datei, damit Word und der Editor gleich springen (ohne Angabe gilt dasselbe)
    defaultTabStop: page.defaultTab ?? DEFAULT_TAB_TWIPS,
    styles: {
      // Wie in Word: blau und unterstrichen; eigene Farben am Lauf gehen vor
      characterStyles: [{ id: "Hyperlink", name: "Hyperlink", basedOn: "DefaultParagraphFont", run: { color: "0563C1", underline: { type: d.UnderlineType.SINGLE } } }],
      default: {
        document: {
          run: { ...runOf(normal, false), language: { value: "de-DE", eastAsia: "en-US", bidirectional: "ar-SA" } },
          // Die Absatzwerte der Vorlage Standard stehen in den Dokumentvorgaben; alle Vorlagen erben sie von dort
          paragraph: paraOf(normal),
        },
        footnoteText: { run: runOf(styles.footnote, true), paragraph: paraOf(styles.footnote) },
        endnoteText: { run: runOf(styles.endnote, true), paragraph: paraOf(styles.endnote) },
        heading1: heading(1),
        heading2: heading(2),
        heading3: heading(3),
        // Wie in Word: kein Abstand zwischen Einträgen einer Liste, nach der Liste der normale Abstand
        listParagraph: { paragraph: { contextualSpacing: true, indent: { left: LIST_INDENT } } },
      },
      paragraphStyles: [
        // Die Vorlagen von Word für Kopf- und Fußzeile: Absätze ohne Abstand, einfacher Zeilenabstand
        ...["Header", "Footer"].map((id) => ({
          id,
          name: id.toLowerCase(),
          basedOn: "Normal",
          next: "Normal",
          quickFormat: false,
          paragraph: { spacing: { before: 0, after: 0, line: 240, lineRule: d.LineRuleType.AUTO }, indent: noIndent },
        })),
        // Inhaltsverzeichnis: wie Word (5 pt nach dem Eintrag, Ebene 2 und 3 um 11 pt und 22 pt eingerückt) und der Titel wie Überschrift 1
        ...([1, 2, 3] as const).map((level) => ({
          id: `TOC${level}`,
          name: `toc ${level}`,
          basedOn: "Normal",
          next: "Normal",
          quickFormat: false,
          paragraph: { spacing: { before: 0, after: 100 }, indent: { left: normal.indentLeft + 220 * (level - 1) }, ...tocTabs },
        })),
        // Der Titel des Verzeichnisses ist keine nummerierte Überschrift, auch wenn Überschrift 1 nummeriert
        { id: "TOCHeading", name: "TOC Heading", basedOn: "Heading1", next: "Normal", quickFormat: true, paragraph: { outlineLevel: 9, ...(anyNumbered ? { numbering: false as const } : {}) } },
        // Die Vorlagen der Galerie (Kein Leerraum, Titel, Untertitel, Zitat, Intensives Zitat, Beschriftung) mit den Namen von Word
        ...NAMED_STYLES.map((n) => ({
          id: WORD_STYLE_NAMES[n].id,
          name: WORD_STYLE_NAMES[n].name,
          basedOn: "Normal",
          next: n === "noSpacing" ? WORD_STYLE_NAMES[n].id : "Normal",
          quickFormat: true,
          run: runOf(styles[n], true),
          paragraph: { ...paraOf(styles[n]), ...(STYLE_ALIGN[n] === "center" ? { alignment: d.AlignmentType.CENTER } : {}) },
        })),
      ],
    },
    numbering: { config: ctx.numbering },
    footnotes,
    endnotes,
    sections: [
      {
        properties: {
          titlePage: hf.first ? true : undefined,
          page: {
            // Bei Querformat erwartet die Bibliothek die Maße hochkant und vertauscht sie selbst
            size:
              page.width > page.height
                ? { width: page.height, height: page.width, orientation: d.PageOrientation.LANDSCAPE }
                : { width: page.width, height: page.height },
            margin: { top: page.marginTop, right: page.marginRight, bottom: page.marginBottom, left: page.marginLeft, header: HEADER_DISTANCE_TWIPS, footer: HEADER_DISTANCE_TWIPS, gutter: 0 },
          },
        },
        headers: header || firstHeader ? { default: header, first: firstHeader } : undefined,
        footers: footer || firstFooter ? { default: footer, first: firstFooter } : undefined,
        children,
      },
    ],
  });

  const bytes = await d.Packer.pack(doc, "uint8array");
  const numbering = noteProperties(page.notes ?? DEFAULT_NOTES);
  return ctx.footnotes.length || ctx.endnotes.length || numbering ? finishNotes(bytes, numbering) : bytes;
}
