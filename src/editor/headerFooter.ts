import type { JSONContent } from "@tiptap/react";

/**
 * Kopf- und Fußzeile. Beide gelten für alle Seiten des Dokuments (keine andere erste Seite, keine geraden und ungeraden
 * Seiten) und bestehen aus Absätzen mit Text, Formatierung und den Feldern "Seitenzahl" und "Seitenanzahl". Sie stehen
 * in der Datei neben dem Text und werden in Word als Kopf- und Fußzeile des Abschnitts geschrieben.
 */
export interface HeaderFooter {
  header: JSONContent | null;
  footer: JSONContent | null;
}

export const EMPTY_HEADER_FOOTER: HeaderFooter = { header: null, footer: null };

/** Abstand vom Papierrand bis zur Kopf- bzw. Fußzeile: 1,27 cm, wie in Word */
export const HEADER_DISTANCE_TWIPS = 720;

export type HeaderFooterPart = "header" | "footer";

const paragraph = (alignment: "left" | "center" | "right", ...content: JSONContent[]): JSONContent => ({
  type: "paragraph",
  attrs: alignment === "left" ? undefined : { textAlign: alignment },
  content: content.length ? content : undefined,
});

const text = (value: string): JSONContent => ({ type: "text", text: value });
const field = (kind: "pageNumber" | "pageCount"): JSONContent => ({ type: kind });

/** Der Inhalt einer Zeile mit einem Absatz */
export const doc = (...paragraphs: JSONContent[]): JSONContent => ({ type: "doc", content: paragraphs });

export interface PageNumberPreset {
  id: string;
  label: string;
  part: HeaderFooterPart;
  /** Vorschau im Menü */
  sample: string;
  content: JSONContent;
}

/** Die Seitenzahlen, die das Menü anbietet (wie in Word: Position und Aussehen) */
export const PAGE_NUMBER_PRESETS: PageNumberPreset[] = [
  { id: "bottom-center", label: "Unten, zentriert", part: "footer", sample: "1", content: doc(paragraph("center", field("pageNumber"))) },
  { id: "bottom-right", label: "Unten, rechts", part: "footer", sample: "1", content: doc(paragraph("right", field("pageNumber"))) },
  {
    id: "bottom-of",
    label: "Unten, „Seite 1 von N“",
    part: "footer",
    sample: "Seite 1 von 3",
    content: doc(paragraph("center", text("Seite "), field("pageNumber"), text(" von "), field("pageCount"))),
  },
  { id: "top-right", label: "Oben, rechts", part: "header", sample: "1", content: doc(paragraph("right", field("pageNumber"))) },
];

/** Hat der Teil sichtbaren Inhalt (Text oder ein Feld)? Ein leerer Absatz zählt nicht. */
export function hasContent(part: JSONContent | null): boolean {
  if (!part) return false;
  const walk = (n: JSONContent): boolean => (n.type === "text" ? !!n.text : n.type === "pageNumber" || n.type === "pageCount" || (n.content ?? []).some(walk));
  return walk(part);
}

/** Ein leerer Teil zum Bearbeiten: ein leerer Absatz */
export const EMPTY_PART: JSONContent = doc({ type: "paragraph" });
