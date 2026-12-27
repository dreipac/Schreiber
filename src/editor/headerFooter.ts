import type { JSONContent } from "@tiptap/react";

/**
 * Kopf- und Fußzeile. Sie gelten für alle Seiten des Dokuments; mit "Erste Seite anders" hat die erste Seite eigene (oft
 * leere, für ein Titelblatt). Gerade und ungerade Seiten unterscheiden sich nicht. Jede hat drei Platzhalter nebeneinander: links, Mitte, rechts. Ein Platzhalter enthält Absätze mit Text,
 * Formatierung und den Feldern "Seitenzahl" und "Seitenanzahl"; bleibt er leer, bleibt die Stelle weiß. In Word ist das
 * ein Absatz mit zwei Tabulatoren (Mitte und rechter Rand), siehe src/export/docx.ts und src/import/docx.ts.
 */
export type Zone = "left" | "center" | "right";

export const ZONES: Zone[] = ["left", "center", "right"];

export const ZONE_LABELS: Record<Zone, string> = { left: "links", center: "Mitte", right: "rechts" };

/** Der Inhalt von Kopf- oder Fußzeile: je Platzhalter ein Dokument aus Absätzen oder null (leer) */
export type PartContent = Record<Zone, JSONContent | null>;

export interface PagePair {
  header: PartContent | null;
  footer: PartContent | null;
}

export interface HeaderFooter extends PagePair {
  /** "Erste Seite anders": Kopf- und Fußzeile nur der ersten Seite; fehlt, wenn alle Seiten gleich sind */
  first?: PagePair;
}

/** Kopf- und Fußzeile, die auf der Seite (ab 0) stehen */
export function pairOfPage(hf: HeaderFooter, page: number): PagePair {
  return page === 0 && hf.first ? hf.first : hf;
}

/** Ändert Kopf- und Fußzeile der Seite (ab 0), der erste Seite oder aller anderen */
export function updatePage(hf: HeaderFooter, page: number, change: (pair: PagePair) => Partial<PagePair>): HeaderFooter {
  if (page === 0 && hf.first) return { ...hf, first: { ...hf.first, ...change(hf.first) } };
  return { ...hf, ...change(hf) };
}

/** Leere Teile gelten als nicht vorhanden; "Erste Seite anders" bleibt auch mit leerer erster Seite */
export function normalizeHeaderFooter(hf: HeaderFooter): HeaderFooter {
  const pair = (p: PagePair): PagePair => ({ header: normalizePart(p.header), footer: normalizePart(p.footer) });
  return { ...pair(hf), ...(hf.first ? { first: pair(hf.first) } : {}) };
}

export const EMPTY_HEADER_FOOTER: HeaderFooter = { header: null, footer: null };

/** Abstand vom Papierrand bis zur Kopf- bzw. Fußzeile: 1,27 cm, wie in Word */
export const HEADER_DISTANCE_TWIPS = 720;

export type HeaderFooterPart = "header" | "footer";

export const PART_LABELS: Record<HeaderFooterPart, string> = { header: "Kopfzeile", footer: "Fußzeile" };

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content: content.length ? content : undefined });

const text = (value: string): JSONContent => ({ type: "text", text: value });
const field = (kind: "pageNumber" | "pageCount"): JSONContent => ({ type: kind });

/** Der Inhalt einer Zeile mit Absätzen */
export const doc = (...paragraphs: JSONContent[]): JSONContent => ({ type: "doc", content: paragraphs });

/** Ein Teil, in dem nur die genannten Platzhalter Inhalt haben */
export const zones = (given: Partial<PartContent>): PartContent => ({ left: null, center: null, right: null, ...given });

export interface PageNumberPreset {
  id: string;
  label: string;
  part: HeaderFooterPart;
  /** Vorschau im Menü */
  sample: string;
  content: PartContent;
}

/** Die Seitenzahlen, die das Menü anbietet (wie in Word: Position und Aussehen) */
export const PAGE_NUMBER_PRESETS: PageNumberPreset[] = [
  { id: "bottom-center", label: "Unten, zentriert", part: "footer", sample: "1", content: zones({ center: doc(paragraph(field("pageNumber"))) }) },
  { id: "bottom-right", label: "Unten, rechts", part: "footer", sample: "1", content: zones({ right: doc(paragraph(field("pageNumber"))) }) },
  {
    id: "bottom-of",
    label: "Unten, „Seite 1 von N“",
    part: "footer",
    sample: "Seite 1 von 3",
    content: zones({ center: doc(paragraph(text("Seite "), field("pageNumber"), text(" von "), field("pageCount"))) }),
  },
  { id: "top-right", label: "Oben, rechts", part: "header", sample: "1", content: zones({ right: doc(paragraph(field("pageNumber"))) }) },
];

/** Hat der Platzhalter sichtbaren Inhalt (Text oder ein Feld)? Ein leerer Absatz zählt nicht. */
export function zoneHasContent(zone: JSONContent | null | undefined): boolean {
  if (!zone) return false;
  const walk = (n: JSONContent): boolean => (n.type === "text" ? !!n.text : n.type === "pageNumber" || n.type === "pageCount" || n.type === "inlineImage" || (n.content ?? []).some(walk));
  return walk(zone);
}

/** Hat der Teil in irgendeinem Platzhalter sichtbaren Inhalt? */
export function hasContent(part: PartContent | null): boolean {
  return !!part && ZONES.some((z) => zoneHasContent(part[z]));
}

/** Leere Platzhalter fallen weg; ohne jeden Inhalt gilt der Teil als nicht vorhanden (null) */
export function normalizePart(part: PartContent | null): PartContent | null {
  if (!part || !hasContent(part)) return null;
  return zones(Object.fromEntries(ZONES.map((z) => [z, zoneHasContent(part[z]) ? part[z] : null])) as Partial<PartContent>);
}

/**
 * Kopf- oder Fußzeile aus der ersten Fassung (ein Dokument aus Absätzen, die Lage ergab sich aus der Ausrichtung der
 * Absätze): jeder Absatz kommt in den Platzhalter, der seiner Ausrichtung entspricht.
 */
export function partFromLegacy(legacy: JSONContent): PartContent {
  const lines: Record<Zone, JSONContent[]> = { left: [], center: [], right: [] };
  for (const p of legacy.content ?? []) {
    const align = p.attrs?.textAlign;
    const zone: Zone = align === "center" ? "center" : align === "right" ? "right" : "left";
    lines[zone].push({ type: "paragraph", content: p.content });
  }
  return normalizePart(zones(Object.fromEntries(ZONES.map((z) => [z, lines[z].length ? doc(...lines[z]) : null])) as Partial<PartContent>)) ?? zones({});
}

/** Ein leerer Platzhalter zum Bearbeiten: ein leerer Absatz */
export const EMPTY_PART: JSONContent = doc({ type: "paragraph" });
