import type { JSONContent } from "@tiptap/react";

/**
 * Kopf- und Fußzeile. Beide gelten für alle Seiten des Dokuments (keine andere erste Seite, keine geraden und ungeraden
 * Seiten). Jede hat drei Platzhalter nebeneinander: links, Mitte, rechts. Ein Platzhalter enthält Absätze mit Text,
 * Formatierung und den Feldern "Seitenzahl" und "Seitenanzahl"; bleibt er leer, bleibt die Stelle weiß. In Word ist das
 * ein Absatz mit zwei Tabulatoren (Mitte und rechter Rand), siehe src/export/docx.ts und src/import/docx.ts.
 */
export type Zone = "left" | "center" | "right";

export const ZONES: Zone[] = ["left", "center", "right"];

export const ZONE_LABELS: Record<Zone, string> = { left: "links", center: "Mitte", right: "rechts" };

/** Der Inhalt von Kopf- oder Fußzeile: je Platzhalter ein Dokument aus Absätzen oder null (leer) */
export type PartContent = Record<Zone, JSONContent | null>;

export interface HeaderFooter {
  header: PartContent | null;
  footer: PartContent | null;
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
  const walk = (n: JSONContent): boolean => (n.type === "text" ? !!n.text : n.type === "pageNumber" || n.type === "pageCount" || (n.content ?? []).some(walk));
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
