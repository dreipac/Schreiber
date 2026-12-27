import type { JSONContent } from "@tiptap/react";
import type { HeaderFooter } from "../editor/headerFooter";
import type { PageSetup } from "../editor/page";
import { checkStyles, type DocStyles } from "../editor/styles";

/**
 * Das eigene Dateiformat: eine Textdatei (JSON) mit Endung `.schreiber`. Sie enthält das Dokument so, wie der Editor es
 * kennt (TipTap-JSON), und die Seiteneinrichtung in Twips. Die Versionsnummer erlaubt später Änderungen, ohne alte
 * Dateien zu brechen.
 */
export const FILE_EXTENSION = "schreiber";
export const FILE_FORMAT = "schreiber";
export const FILE_VERSION = 1;

export interface DocumentData {
  content: JSONContent;
  page: PageSetup;
  /** Kopf- und Fußzeile; Dateien ohne sie (ältere) haben keine */
  headerFooter: HeaderFooter;
  /** Formatvorlagen (Standard und Überschriften); Dateien ohne sie haben die von Word */
  styles: DocStyles;
}

/** Fehler beim Lesen einer Datei; die Meldung ist für Anwender gedacht */
export class DocumentFormatError extends Error {}

export function serializeDocument({ content, page, headerFooter, styles }: DocumentData): string {
  return JSON.stringify({ format: FILE_FORMAT, version: FILE_VERSION, page, styles, header: headerFooter.header, footer: headerFooter.footer, content }, null, 1) + "\n";
}

function parseStyles(raw: unknown): DocStyles {
  try {
    return checkStyles(raw);
  } catch (error) {
    throw new DocumentFormatError((error as Error).message);
  }
}

/** Kopf- oder Fußzeile aus der Datei: fehlt sie, gibt es keine; sonst muss es ein Dokument aus Absätzen sein */
function checkPart(part: unknown, label: string): JSONContent | null {
  if (part === undefined || part === null) return null;
  const doc = part as JSONContent;
  if (typeof part !== "object" || doc.type !== "doc" || !Array.isArray(doc.content)) throw new DocumentFormatError(`Die ${label} in der Datei ist ungültig.`);
  return doc;
}

const PAGE_KEYS: (keyof PageSetup)[] = ["width", "height", "marginTop", "marginRight", "marginBottom", "marginLeft"];

function checkPage(page: unknown): PageSetup {
  if (typeof page !== "object" || page === null) throw new DocumentFormatError("In der Datei fehlt die Seiteneinrichtung.");
  const p = page as Record<string, unknown>;
  for (const key of PAGE_KEYS) {
    const v = p[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new DocumentFormatError("Die Seiteneinrichtung in der Datei ist ungültig.");
  }
  const setup = p as unknown as PageSetup;
  // Mindestens ein Zeichen Platz in jeder Richtung, sonst lässt sich nichts schreiben und der Umbruch rechnet nie fertig
  if (setup.width - setup.marginLeft - setup.marginRight < 720 || setup.height - setup.marginTop - setup.marginBottom < 720) {
    throw new DocumentFormatError("Die Seitenränder in der Datei lassen keinen Platz für Text.");
  }
  return Object.fromEntries(PAGE_KEYS.map((k) => [k, setup[k]])) as unknown as PageSetup;
}

export function parseDocument(text: string): DocumentData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DocumentFormatError("Das ist keine Schreiber-Datei (der Inhalt ist kein gültiges JSON).");
  }
  if (typeof raw !== "object" || raw === null || (raw as Record<string, unknown>).format !== FILE_FORMAT) {
    throw new DocumentFormatError("Das ist keine Schreiber-Datei.");
  }
  const file = raw as Record<string, unknown>;
  if (typeof file.version !== "number" || !Number.isInteger(file.version) || file.version < 1) {
    throw new DocumentFormatError("Die Version der Datei ist ungültig.");
  }
  if (file.version > FILE_VERSION) {
    throw new DocumentFormatError("Die Datei stammt aus einer neueren Version von Schreiber und kann hier nicht geöffnet werden.");
  }
  const content = file.content as JSONContent | undefined;
  if (!content || content.type !== "doc" || !Array.isArray(content.content)) {
    throw new DocumentFormatError("In der Datei fehlt der Text des Dokuments.");
  }
  return { content, page: checkPage(file.page), headerFooter: { header: checkPart(file.header, "Kopfzeile"), footer: checkPart(file.footer, "Fußzeile") }, styles: parseStyles(file.styles) };
}

/** Dateiname ohne Ordner und ohne bekannte Endung, z. B. "/home/a/Brief.schreiber" → "Brief" */
export function documentNameOf(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? path;
  return base.replace(new RegExp(`\\.(${FILE_EXTENSION}|docx)$`, "i"), "") || "Unbenanntes Dokument";
}
