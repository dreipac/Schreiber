/**
 * Formen wie in Word: Rechtecke, Pfeile, Sterne, Linien usw., die an einem Absatz verankert frei auf der Seite stehen.
 * Sie werden über "Einfügen → Formen" gezeichnet, lassen sich verschieben und in der Größe ändern und gehen beim Export
 * als echte Word-Formen mit. Die Arten heißen wie in der Word-Datei (a:prstGeom), die Umrisse folgen Words Standardmaßen.
 */

import { cleanCrop, type Crop } from "./crop";

export const SHAPE_GROUPS = [
  {
    label: "Linien",
    kinds: [
      ["line", "Linie"],
      ["lineArrow", "Pfeil"],
      ["lineDouble", "Doppelpfeil"],
    ],
  },
  {
    label: "Rechtecke",
    kinds: [
      ["rect", "Rechteck"],
      ["roundRect", "Abgerundetes Rechteck"],
    ],
  },
  {
    label: "Standardformen",
    kinds: [
      ["ellipse", "Ellipse"],
      ["triangle", "Dreieck"],
      ["rtTriangle", "Rechtwinkliges Dreieck"],
      ["diamond", "Raute"],
      ["parallelogram", "Parallelogramm"],
      ["trapezoid", "Trapez"],
      ["pentagon", "Fünfeck"],
      ["hexagon", "Sechseck"],
      ["octagon", "Achteck"],
      ["plus", "Kreuz"],
      ["heart", "Herz"],
    ],
  },
  {
    label: "Blockpfeile",
    kinds: [
      ["rightArrow", "Pfeil nach rechts"],
      ["leftArrow", "Pfeil nach links"],
      ["upArrow", "Pfeil nach oben"],
      ["downArrow", "Pfeil nach unten"],
      ["leftRightArrow", "Pfeil nach links und rechts"],
      ["upDownArrow", "Pfeil nach oben und unten"],
      ["homePlate", "Richtungspfeil"],
      ["chevron", "Eingekerbter Pfeil"],
    ],
  },
  {
    label: "Sterne und Sprechblasen",
    kinds: [
      ["star4", "Stern mit 4 Zacken"],
      ["star5", "Stern mit 5 Zacken"],
      ["star6", "Stern mit 6 Zacken"],
      ["wedgeRectCallout", "Rechteckige Sprechblase"],
      ["wedgeRoundRectCallout", "Abgerundete Sprechblase"],
      ["wedgeEllipseCallout", "Ovale Sprechblase"],
    ],
  },
] as const;

export type ShapeKind = (typeof SHAPE_GROUPS)[number]["kinds"][number][0];

const LABELS = new Map<string, string>(SHAPE_GROUPS.flatMap((g) => g.kinds.map(([kind, label]) => [kind, label])));

export const shapeLabel = (kind: ShapeKind) => LABELS.get(kind) ?? "Form";

export const isShapeKind = (value: unknown): value is ShapeKind => typeof value === "string" && LABELS.has(value);

export const isLine = (kind: ShapeKind) => kind === "line" || kind === "lineArrow" || kind === "lineDouble";

export interface Shape {
  kind: ShapeKind;
  /** Linke Kante in px ab dem linken Papierrand */
  x: number;
  /** Obere Kante in px ab der Oberkante des Absatzes */
  y: number;
  width: number;
  height: number;
  /** Füllung als Hex ohne #; null = keine */
  fill: string | null;
  /** Farbe der Kontur als Hex ohne #; null = keine */
  stroke: string | null;
  /** Stärke der Kontur in px */
  strokeWidth: number;
  /** Hinter dem Text (sonst davor) */
  behind: boolean;
  /** Gespiegelt; bei Linien bestimmt das die Richtung */
  flipH?: boolean;
  flipV?: boolean;
  /** Text in der Form (ein Textfeld ist eine Form mit Text); Zeilen durch "\n" getrennt */
  text?: string;
  /** Schriftgröße in pt (Standard: 11) */
  textSize?: number;
  /** Textfarbe als Hex ohne #; ohne: schwarz bzw. weiß auf dunkler Füllung */
  textColor?: string;
  textBold?: boolean;
  textItalic?: boolean;
  /** Nur wenn einzelne Stellen anders aussehen als der Rest: der Text in Stücken; zusammen ergeben sie `text` */
  textRuns?: TextRun[];
  textAlign?: "left" | "center" | "right";
  /** Text am oberen Rand (Textfeld) statt in der Mitte der Form */
  textTop?: boolean;
  /** Ein Bild statt einer Fläche: frei verschiebbar wie eine Form (Art "rect"; Kontur und "hinter dem Text" gelten auch hier) */
  image?: ShapeImage;
}

/** Ein Stück Text in einer Form mit eigener Schrift; was fehlt, gilt wie für die ganze Form */
export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  /** Schriftgröße in pt */
  size?: number;
  /** Hex ohne # oder "auto" (auch wenn die Form sonst eine Farbe hat) */
  color?: string;
}

/** Das Bild einer frei stehenden Bildform: die Daten als Data-URL, dazu Zuschnitt und Originalgröße wie bei einem Bild im Text */
export interface ShapeImage {
  src: string;
  alt?: string;
  crop?: Crop;
  naturalWidth?: number;
  naturalHeight?: number;
}

/** Nur diese Bildarten nimmt Word an (siehe export/docx.ts) */
const IMAGE_SRC = /^data:image\/(png|jpeg|gif|bmp);base64,[A-Za-z0-9+/=]+$/;

/** Bilddaten, die schon geprüft sind: die Prüfung liest sonst bei jedem Zugriff Megabyte durch */
const checked = new Set<string>();

function validSrc(src: unknown): src is string {
  if (typeof src !== "string") return false;
  if (checked.has(src)) return true;
  if (!IMAGE_SRC.test(src)) return false;
  if (checked.size >= 64) checked.clear();
  checked.add(src);
  return true;
}

function cleanImage(value: unknown): ShapeImage | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<ShapeImage>;
  if (!validSrc(v.src)) return null;
  const crop = cleanCrop(v.crop);
  const size = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 100000 ? n : undefined);
  return {
    src: v.src,
    ...(typeof v.alt === "string" && v.alt ? { alt: v.alt.slice(0, 1000) } : {}),
    ...(crop ? { crop } : {}),
    ...(size(v.naturalWidth) ? { naturalWidth: size(v.naturalWidth) } : {}),
    ...(size(v.naturalHeight) ? { naturalHeight: size(v.naturalHeight) } : {}),
  };
}

/**
 * Ausrichtung des Textes in einer Form. Eine noch leere Form zeigt wie in Word schon beim Tippen die Mitte (ein Textfeld,
 * das oben beginnt, links); ausdrücklich Gewähltes gilt.
 */
export const textAlignOf = (shape: Pick<Shape, "text" | "textAlign" | "textTop">) => shape.textAlign ?? (!shape.text && !shape.textTop ? "center" : "left");

export const isPicture = (shape: Pick<Shape, "image">): boolean => shape.image !== undefined;

/** Abstand zwischen Rand der Form und Text: wie in Word 0,1" links und rechts, 0,05" oben und unten (in px) */
export const TEXT_PAD_X = 9.6;
export const TEXT_PAD_Y = 4.8;
export const DEFAULT_TEXT_SIZE = 11;

/** Die Schriftfarbe eines Textes in der Form: die eigene, sonst weiß auf dunkler und schwarz auf heller Füllung */
export function textColorOf(shape: Pick<Shape, "fill" | "textColor">): string {
  if (shape.textColor) return shape.textColor;
  if (!shape.fill) return "000000";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(shape.fill!.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5 ? "FFFFFF" : "000000";
}

/** So legt Word eine neue Form an: Akzent 1 gefüllt, dunklere Kontur von 1 pt */
export const DEFAULT_FILL = "156082";
export const DEFAULT_STROKE = "0E2841";
export const DEFAULT_STROKE_WIDTH = 4 / 3;

const MAX_PX = 20000;
const MAX_TEXT = 20000;

const hex = (v: unknown): string | null => (typeof v === "string" && /^[0-9A-Fa-f]{6}$/.test(v) ? v.toUpperCase() : null);

// ---- Text in Stücken -------------------------------------------------------------------------------

type TextFields = Pick<Shape, "text" | "textRuns" | "textSize" | "textColor" | "textBold" | "textItalic">;

/** Ein Stück mit allem, wie es zu sehen ist */
export type FullRun = Required<TextRun>;

const baseLook = (shape: TextFields) => ({ bold: !!shape.textBold, italic: !!shape.textItalic, size: shape.textSize ?? DEFAULT_TEXT_SIZE, color: shape.textColor ?? "auto" });
const LOOK = ["bold", "italic", "size", "color"] as const;

/** Der Text einer Form in Stücken mit ihrer vollständigen Schrift */
export function runsOf(shape: TextFields): FullRun[] {
  const base = baseLook(shape);
  const runs: TextRun[] = shape.textRuns ?? (shape.text ? [{ text: shape.text }] : []);
  return runs.map((r) => ({ ...base, ...r }));
}

/**
 * Aus vollständigen Stücken wieder die Felder der Form: Was überall gleich ist, gilt für die ganze Form; nur was abweicht,
 * steht an den Stücken. `shape` liefert die bisherige Schrift der ganzen Form. Alle Textfelder stehen im Ergebnis (auch
 * leer als undefined), damit es als Änderung der Form alte Werte ersetzt.
 */
export function packRuns(shape: TextFields, runs: FullRun[]): TextFields {
  const base = baseLook(shape);
  const visible = runs.filter((r) => r.text.replace(/\n/g, ""));
  if (visible.length) {
    for (const key of LOOK) if (visible.every((r) => r[key] === visible[0][key])) (base as Record<string, unknown>)[key] = visible[0][key];
  }
  const out: TextRun[] = [];
  for (const run of runs) {
    const own: TextRun = { text: run.text };
    // Ein Zeilenumbruch allein hat keine Schrift: er schließt sich dem Stück davor an
    if (run.text.replace(/\n/g, "")) for (const key of LOOK) if (run[key] !== base[key]) (own as unknown as Record<string, unknown>)[key] = run[key];
    const last = out[out.length - 1];
    if (last && (!run.text.replace(/\n/g, "") || LOOK.every((key) => last[key] === own[key]))) last.text += run.text;
    else if (run.text) out.push(own);
  }
  const text = runs.map((r) => r.text).join("");
  return {
    text: text || undefined,
    textRuns: out.some((r) => LOOK.some((key) => r[key] !== undefined)) ? out : undefined,
    textBold: base.bold || undefined,
    textItalic: base.italic || undefined,
    textSize: shape.textSize === undefined && base.size === DEFAULT_TEXT_SIZE ? undefined : base.size,
    textColor: base.color === "auto" ? undefined : base.color,
  };
}

/** Eine Schrift für den ganzen Text (Form markiert, aber nicht in Bearbeitung): die Stücke verlieren darin ihr Eigenes */
export function formatAllText(shape: Shape, patch: Partial<Shape>): Partial<Shape> {
  const fields = { bold: "textBold", italic: "textItalic", size: "textSize", color: "textColor" } as const;
  const changed = LOOK.filter((key) => fields[key] in patch);
  if (!changed.length || !shape.textRuns) return patch;
  const textRuns = shape.textRuns.map((r) => {
    const next = { ...r };
    for (const key of changed) delete next[key];
    return next;
  });
  const next = { ...shape, ...patch, textRuns };
  return { ...patch, ...packRuns(next, runsOf(next)) };
}

/** Gespeicherte Stücke, nur wenn sie zum Text passen und wirklich etwas Eigenes haben */
function cleanRuns(value: unknown, text: string): TextRun[] | null {
  if (!Array.isArray(value)) return null;
  const out: TextRun[] = [];
  for (const r of value as Partial<TextRun>[]) {
    if (!r || typeof r.text !== "string") return null;
    const color = r.color === "auto" ? "auto" : hex(r.color);
    out.push({
      text: r.text,
      ...(typeof r.bold === "boolean" ? { bold: r.bold } : {}),
      ...(typeof r.italic === "boolean" ? { italic: r.italic } : {}),
      ...(typeof r.size === "number" && r.size >= 1 && r.size <= 400 ? { size: r.size } : {}),
      ...(color ? { color } : {}),
    });
  }
  return out.map((r) => r.text).join("") === text && out.some((r) => Object.keys(r).length > 1) ? out : null;
}

/** Die gültigen Formen aus einem gespeicherten Wert; null, wenn es keine gibt */
export function cleanShapes(value: unknown): Shape[] | null {
  if (!Array.isArray(value)) return null;
  const num = (v: unknown, min: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= MAX_PX;
  const out: Shape[] = [];
  for (const s of value as (Partial<Shape> & { color?: unknown })[]) {
    if (!s) continue;
    const kind: ShapeKind = isShapeKind(s.kind) ? s.kind : "rect";
    const min = isLine(kind) ? 0 : 0.1;
    if (!num(s.x, -MAX_PX) || !num(s.y, -MAX_PX) || !num(s.width, min) || !num(s.height, min)) continue;
    if (isLine(kind) && s.width < 0.1 && s.height < 0.1) continue;
    // Früher hatte eine Form nur eine Farbe (die Füllung)
    const image = s.image === undefined ? null : cleanImage(s.image);
    // Ein Bild ohne gültige Daten ist keine Form (es wäre unsichtbar)
    if (s.image !== undefined && !image) continue;
    const fill = isLine(kind) || image ? null : hex(s.fill !== undefined ? s.fill : s.color);
    const text = !isLine(kind) && !image && typeof s.text === "string" ? s.text.slice(0, MAX_TEXT) : "";
    const textRuns = text ? cleanRuns(s.textRuns, text) : null;
    out.push({
      kind: image ? "rect" : kind,
      x: s.x,
      y: s.y,
      width: s.width,
      height: s.height,
      fill,
      stroke: hex(s.stroke),
      strokeWidth: num(s.strokeWidth, 0.25) ? Math.min(s.strokeWidth, 200) : DEFAULT_STROKE_WIDTH,
      behind: s.behind === true,
      ...(s.flipH === true ? { flipH: true } : {}),
      ...(s.flipV === true ? { flipV: true } : {}),
      // Linien haben keinen Text, Bilder auch nicht
      ...(text ? { text } : {}),
      ...(textRuns ? { textRuns } : {}),
      ...(!isLine(kind) && !image && num(s.textSize, 1) && s.textSize <= 400 ? { textSize: s.textSize } : {}),
      ...(!isLine(kind) && !image && hex(s.textColor) ? { textColor: hex(s.textColor)! } : {}),
      ...(!isLine(kind) && !image && s.textBold === true ? { textBold: true } : {}),
      ...(!isLine(kind) && !image && s.textItalic === true ? { textItalic: true } : {}),
      ...(!isLine(kind) && !image && (s.textAlign === "left" || s.textAlign === "center" || s.textAlign === "right") ? { textAlign: s.textAlign } : {}),
      ...(!isLine(kind) && !image && s.textTop === true ? { textTop: true } : {}),
      ...(image ? { image } : {}),
    });
  }
  return out.length ? out : null;
}

// ---- Umrisse ---------------------------------------------------------------------------------------

type Point = [number, number];

const n = (v: number) => Math.round(v * 100) / 100;
const polygon = (points: Point[]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`;

/** Stern mit so vielen Zacken; die Spitzen füllen den Rahmen ganz aus */
function star(points: number, inner: number, w: number, h: number): string {
  const unit: Point[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 ? inner : 1;
    unit.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const xs = unit.map((p) => p[0]);
  const ys = unit.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return polygon(unit.map(([x, y]) => [((x - minX) / (maxX - minX)) * w, ((y - minY) / (maxY - minY)) * h]));
}

const rounded = (w: number, h: number, r: number) => `M${n(r)} 0H${n(w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(w)} ${n(r)}V${n(h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(h)}H${n(r)}A${n(r)} ${n(r)} 0 0 1 0 ${n(h - r)}V${n(r)}A${n(r)} ${n(r)} 0 0 1 ${n(r)} 0Z`;

/** Der Umriss einer Form (nicht Linie) als SVG-Pfad in einem Rahmen der Größe w × h; Sprechblasen ragen darüber hinaus */
export function shapePath(kind: ShapeKind, w: number, h: number): string {
  const ss = Math.min(w, h);
  switch (kind) {
    case "roundRect":
      return rounded(w, h, ss * 0.16667);
    case "ellipse":
      return `M0 ${n(h / 2)}A${n(w / 2)} ${n(h / 2)} 0 1 1 ${n(w)} ${n(h / 2)}A${n(w / 2)} ${n(h / 2)} 0 1 1 0 ${n(h / 2)}Z`;
    case "triangle":
      return polygon([[w / 2, 0], [w, h], [0, h]]);
    case "rtTriangle":
      return polygon([[0, 0], [w, h], [0, h]]);
    case "diamond":
      return polygon([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case "parallelogram":
      return polygon([[ss * 0.25, 0], [w, 0], [w - ss * 0.25, h], [0, h]]);
    case "trapezoid":
      return polygon([[ss * 0.25, 0], [w - ss * 0.25, 0], [w, h], [0, h]]);
    case "pentagon":
      return polygon([[w / 2, 0], [w, h * 0.382], [w * 0.809, h], [w * 0.191, h], [0, h * 0.382]]);
    case "hexagon":
      return polygon([[0, h / 2], [ss * 0.25, 0], [w - ss * 0.25, 0], [w, h / 2], [w - ss * 0.25, h], [ss * 0.25, h]]);
    case "octagon": {
      const c = ss * 0.29289;
      return polygon([[c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]]);
    }
    case "plus": {
      const c = ss * 0.25;
      return polygon([[c, 0], [w - c, 0], [w - c, c], [w, c], [w, h - c], [w - c, h - c], [w - c, h], [c, h], [c, h - c], [0, h - c], [0, c], [c, c]]);
    }
    case "heart": {
      const c = w / 2;
      const far = (w * 49) / 48;
      const near = (w * 10) / 48;
      return `M${n(c)} ${n(h / 4)}C${n(c + near)} ${n(-h / 3)} ${n(c + far)} ${n(h / 4)} ${n(c)} ${n(h)}C${n(c - far)} ${n(h / 4)} ${n(c - near)} ${n(-h / 3)} ${n(c)} ${n(h / 4)}Z`;
    }
    case "rightArrow": {
      const head = Math.min(ss / 2, w);
      return polygon([[0, h / 4], [w - head, h / 4], [w - head, 0], [w, h / 2], [w - head, h], [w - head, h * 0.75], [0, h * 0.75]]);
    }
    case "leftArrow": {
      const head = Math.min(ss / 2, w);
      return polygon([[w, h / 4], [head, h / 4], [head, 0], [0, h / 2], [head, h], [head, h * 0.75], [w, h * 0.75]]);
    }
    case "upArrow": {
      const head = Math.min(ss / 2, h);
      return polygon([[w / 4, h], [w / 4, head], [0, head], [w / 2, 0], [w, head], [w * 0.75, head], [w * 0.75, h]]);
    }
    case "downArrow": {
      const head = Math.min(ss / 2, h);
      return polygon([[w / 4, 0], [w / 4, h - head], [0, h - head], [w / 2, h], [w, h - head], [w * 0.75, h - head], [w * 0.75, 0]]);
    }
    case "leftRightArrow": {
      const head = Math.min(ss / 2, w / 2);
      return polygon([[0, h / 2], [head, 0], [head, h / 4], [w - head, h / 4], [w - head, 0], [w, h / 2], [w - head, h], [w - head, h * 0.75], [head, h * 0.75], [head, h]]);
    }
    case "upDownArrow": {
      const head = Math.min(ss / 2, h / 2);
      return polygon([[w / 2, 0], [w, head], [w * 0.75, head], [w * 0.75, h - head], [w, h - head], [w / 2, h], [0, h - head], [w / 4, h - head], [w / 4, head], [0, head]]);
    }
    case "homePlate": {
      const head = Math.min(ss / 2, w);
      return polygon([[0, 0], [w - head, 0], [w, h / 2], [w - head, h], [0, h]]);
    }
    case "chevron": {
      const head = Math.min(ss / 2, w);
      return polygon([[0, 0], [w - head, 0], [w, h / 2], [w - head, h], [0, h], [head, h / 2]]);
    }
    case "star4":
      return star(4, 0.25, w, h);
    case "star5":
      return star(5, 0.382, w, h);
    case "star6":
      return star(6, 0.577, w, h);
    case "wedgeRectCallout":
      return polygon([[0, 0], [w, 0], [w, h], [(w * 5) / 12, h], [w * 0.29167, h * 1.125], [(w * 2) / 12, h], [0, h]]);
    case "wedgeRoundRectCallout": {
      const r = n(ss * 0.16667);
      return `M${r} 0H${n(w - r)}A${r} ${r} 0 0 1 ${n(w)} ${r}V${n(h - r)}A${r} ${r} 0 0 1 ${n(w - r)} ${n(h)}H${n((w * 5) / 12)}L${n(w * 0.29167)} ${n(h * 1.125)}L${n((w * 2) / 12)} ${n(h)}H${r}A${r} ${r} 0 0 1 0 ${n(h - r)}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
    }
    case "wedgeEllipseCallout": {
      const dx = w * -0.20833;
      const dy = h * 0.625;
      const angle = Math.atan2(dy * w, dx * h);
      const at = (a: number) => `${n(w / 2 + (w / 2) * Math.cos(a))} ${n(h / 2 + (h / 2) * Math.sin(a))}`;
      const spread = (11 * Math.PI) / 180;
      return `M${n(w / 2 + dx)} ${n(h / 2 + dy)}L${at(angle + spread)}A${n(w / 2)} ${n(h / 2)} 0 1 1 ${at(angle - spread)}Z`;
    }
    default:
      return polygon([[0, 0], [w, 0], [w, h], [0, h]]);
  }
}

/** Die beiden Enden einer Linie im Rahmen: [Anfang, Ende] (an das Ende kommt die Pfeilspitze) */
export function lineEnds(shape: Pick<Shape, "width" | "height" | "flipH" | "flipV">): [Point, Point] {
  const { width: w, height: h, flipH, flipV } = shape;
  return [
    [flipH ? w : 0, flipV ? h : 0],
    [flipH ? 0 : w, flipV ? 0 : h],
  ];
}

/** Linie und Pfeilspitzen als SVG-Pfade; die Linie endet vor den Spitzen, damit sie nicht herausschaut */
export function linePaths(shape: Shape): { line: string; heads: string } {
  let [a, b] = lineEnds(shape);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / length;
  const uy = (b[1] - a[1]) / length;
  // Word: Pfeilspitze "mittel" ist dreimal so lang und breit wie die Linie dick ist, bei dünnen Linien mindestens so wie bei 2 pt
  const size = Math.max(shape.strokeWidth, 8 / 3) * 3;
  let heads = "";
  const head = (tip: Point, dx: number, dy: number): Point => {
    const base: Point = [tip[0] - dx * size, tip[1] - dy * size];
    heads += polygon([tip, [base[0] - (dy * size) / 2, base[1] + (dx * size) / 2], [base[0] + (dy * size) / 2, base[1] - (dx * size) / 2]]);
    return [tip[0] - dx * size * 0.8, tip[1] - dy * size * 0.8];
  };
  const tip = b;
  if (shape.kind !== "line") b = head(tip, ux, uy);
  if (shape.kind === "lineDouble") a = head(a, -ux, -uy);
  return { line: `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, heads };
}

/** Der SVG-Pfad einer gespiegelten Form braucht diese Verschiebung */
export function flipTransform(shape: Pick<Shape, "width" | "height" | "flipH" | "flipV">): string | undefined {
  if (!shape.flipH && !shape.flipV) return undefined;
  return `translate(${shape.flipH ? n(shape.width) : 0} ${shape.flipV ? n(shape.height) : 0}) scale(${shape.flipH ? -1 : 1} ${shape.flipV ? -1 : 1})`;
}

// ---- Zeichnen und Ziehen -----------------------------------------------------------------------------

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  flipH?: boolean;
  flipV?: boolean;
}

/** Die Form, die beim Aufziehen von einem Punkt zum anderen entsteht; square = Umschalt (gleiche Seiten bzw. 45°) */
export function drawnBox(kind: ShapeKind, from: Point, to: Point, square: boolean): Box {
  let dx = to[0] - from[0];
  let dy = to[1] - from[1];
  if (square) {
    if (isLine(kind)) {
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const length = Math.hypot(dx, dy);
      dx = Math.abs(Math.cos(angle)) < 1e-6 ? 0 : Math.cos(angle) * length;
      dy = Math.abs(Math.sin(angle)) < 1e-6 ? 0 : Math.sin(angle) * length;
    } else {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      dx = dx < 0 ? -side : side;
      dy = dy < 0 ? -side : side;
    }
  }
  // Nur Linien merken sich die Richtung; eine Fläche steht immer aufrecht, egal in welche Richtung man zieht
  return {
    x: Math.min(from[0], from[0] + dx),
    y: Math.min(from[1], from[1] + dy),
    width: Math.abs(dx),
    height: Math.abs(dy),
    ...(isLine(kind) && dx < 0 ? { flipH: true } : {}),
    ...(isLine(kind) && dy < 0 ? { flipV: true } : {}),
  };
}

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/**
 * Zieht den Rahmen an einem Griff um dx/dy. Über die Gegenseite hinaus gezogen spiegelt sich die Form, wie in Word.
 * keepRatio (Umschalt an einer Ecke) behält das Seitenverhältnis.
 */
export function resizeBox(box: Box, handle: Handle, dx: number, dy: number, keepRatio: boolean): Box {
  let left = box.x;
  let top = box.y;
  let right = box.x + box.width;
  let bottom = box.y + box.height;
  if (handle.includes("w")) left += dx;
  if (handle.includes("e")) right += dx;
  if (handle.includes("n")) top += dy;
  if (handle.includes("s")) bottom += dy;
  if (keepRatio && handle.length === 2 && box.width > 0 && box.height > 0) {
    const factor = Math.max(Math.abs(right - left) / box.width, Math.abs(bottom - top) / box.height);
    const w = box.width * factor * (right < left ? -1 : 1);
    const h = box.height * factor * (bottom < top ? -1 : 1);
    if (handle.includes("w")) left = right - w;
    else right = left + w;
    if (handle.includes("n")) top = bottom - h;
    else bottom = top + h;
  }
  const flipH = !!box.flipH !== right < left;
  const flipV = !!box.flipV !== bottom < top;
  return {
    x: Math.min(left, right),
    y: Math.min(top, bottom),
    width: Math.max(4, Math.abs(right - left)),
    height: Math.max(4, Math.abs(bottom - top)),
    ...(flipH ? { flipH } : {}),
    ...(flipV ? { flipV } : {}),
  };
}
