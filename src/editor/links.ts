/**
 * Hyperlinks: welche Adressen Schreiber annimmt und wie aus einer Eingabe eine wird. Nur Web und E-Mail; alles andere
 * (Dateien, Skripte, Programme) könnte beim Folgen Schaden anrichten.
 */
const SAFE = /^(https?:\/\/|mailto:|tel:)[^\s]+$/i;

export const isSafeLink = (url: unknown): url is string => typeof url === "string" && SAFE.test(url);

/** "www.firma.ch" → "https://www.firma.ch", "a@firma.ch" → "mailto:a@firma.ch"; null, wenn daraus keine Adresse wird */
export function linkFromInput(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  if (isSafeLink(text)) return text;
  // Ein anderes Schema ("javascript:", "file:") bleibt abgelehnt; "host:8080" ist keines
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return null;
  if (/^[^@/]+@[^@/]+\.[^@/]+$/.test(text)) return `mailto:${text}`;
  return /^[^/]+\.[^/.]{2,}(\/.*)?$|^localhost(:\d+)?(\/.*)?$|^[^/]+:\d+(\/.*)?$/i.test(text) ? `https://${text}` : null;
}

/** Was beim Tippen von selbst zum Link wird: ausgeschriebene Web-Adressen und E-Mail-Adressen, nicht jedes "z.B.de" */
export const autolinks = (text: string) => /^(https?:\/\/|www\.)/i.test(text) || /^[^@\s/]+@[^@\s/]+\.[a-z]{2,}$/i.test(text);
