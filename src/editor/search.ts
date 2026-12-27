/** Suchen im Text des Dokuments (ohne Kopf- und Fußzeile) */
import type { Node as PMNode } from "@tiptap/pm/model";

export interface SearchOptions {
  /** Groß-/Kleinschreibung beachten */
  matchCase: boolean;
  /** Nur ganze Wörter */
  wholeWord: boolean;
}

export interface Match {
  from: number;
  to: number;
}

/** Steht für alles im Absatz, was kein Text ist (Zeilenumbruch, Feld): ein Zeichen, so breit wie seine Position */
const OBJECT = "\uFFFC";
/** Geschützte Leerzeichen findet man mit dem gewöhnlichen */
const plain = (text: string) => text.replace(/\u00a0/g, " ");

function pattern(query: string, { matchCase, wholeWord }: SearchOptions): RegExp {
  const escaped = plain(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const source = wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped;
  return new RegExp(source, matchCase ? "gu" : "giu");
}

/** Alle Fundstellen in Lesereihenfolge. Treffer gehen über Formatierungen hinweg, aber nicht über Absätze. */
export function findMatches(doc: PMNode, query: string, options: SearchOptions): Match[] {
  if (!query) return [];
  const re = pattern(query, options);
  const matches: Match[] = [];
  doc.descendants((node, pos) => {
    // Das Inhaltsverzeichnis wird aus den Überschriften erzeugt; dort zu ersetzen hätte keinen Bestand
    if (node.type.name === "tableOfContents") return false;
    if (!node.isTextblock) return true;
    let text = "";
    node.forEach((child) => (text += child.isText ? child.text! : OBJECT));
    for (const hit of plain(text).matchAll(re)) matches.push({ from: pos + 1 + hit.index, to: pos + 1 + hit.index + hit[0].length });
    return false;
  });
  return matches;
}
