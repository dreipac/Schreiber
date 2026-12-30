/**
 * Zählweisen der Fuß- und Endnoten, wie Word sie kennt (w:footnotePr und w:endnotePr). Reine Rechnung ohne DOM.
 * Sie gehören zur Seiteneinrichtung (page.ts), weil Word sie beim Abschnitt speichert.
 */

export const NOTE_FORMATS = ["decimal", "lowerLetter", "upperLetter", "lowerRoman", "upperRoman", "symbol"] as const;
export type NoteFormat = (typeof NOTE_FORMATS)[number];

export const NOTE_FORMAT_LABELS: Record<NoteFormat, string> = {
  decimal: "1, 2, 3",
  lowerLetter: "a, b, c",
  upperLetter: "A, B, C",
  lowerRoman: "i, ii, iii",
  upperRoman: "I, II, III",
  symbol: "*, †, ‡",
};

/** Die Namen der Zählarten in Word-Dateien (w:numFmt) */
export const WORD_NOTE_FORMATS: Record<NoteFormat, string> = {
  decimal: "decimal",
  lowerLetter: "lowerLetter",
  upperLetter: "upperLetter",
  lowerRoman: "lowerRoman",
  upperRoman: "upperRoman",
  symbol: "chicago",
};

export const MAX_NOTE_START = 9999;

export interface NoteNumbering {
  format: NoteFormat;
  /** Die erste Nummer */
  start: number;
  /** Auf jeder Seite neu beginnen (nur Fußnoten) */
  restartEachPage: boolean;
}

export interface NoteSettings {
  foot: NoteNumbering;
  end: NoteNumbering;
}

/** Wie Word ohne eigene Angaben zählt: Fußnoten mit Ziffern, Endnoten mit kleinen römischen Zahlen */
export const DEFAULT_NOTES: NoteSettings = {
  foot: { format: "decimal", start: 1, restartEachPage: false },
  end: { format: "lowerRoman", start: 1, restartEachPage: false },
};

const sameNumbering = (a: NoteNumbering, b: NoteNumbering) => a.format === b.format && a.start === b.start && a.restartEachPage === b.restartEachPage;

export const sameNotes = (a: NoteSettings | undefined, b: NoteSettings | undefined) =>
  sameNumbering((a ?? DEFAULT_NOTES).foot, (b ?? DEFAULT_NOTES).foot) && sameNumbering((a ?? DEFAULT_NOTES).end, (b ?? DEFAULT_NOTES).end);

/** Prüft Angaben aus einer Datei; Fehlendes und Ungültiges gilt wie bei Word ohne Angabe */
export function checkNotes(raw: unknown): NoteSettings {
  const one = (value: unknown, fallback: NoteNumbering): NoteNumbering => {
    const v = (typeof value === "object" && value ? value : {}) as Partial<NoteNumbering>;
    return {
      format: NOTE_FORMATS.includes(v.format as NoteFormat) ? (v.format as NoteFormat) : fallback.format,
      start: typeof v.start === "number" && Number.isInteger(v.start) && v.start >= 1 && v.start <= MAX_NOTE_START ? v.start : fallback.start,
      restartEachPage: v.restartEachPage === true,
    };
  };
  const given = (typeof raw === "object" && raw ? raw : {}) as Partial<NoteSettings>;
  return { foot: one(given.foot, DEFAULT_NOTES.foot), end: { ...one(given.end, DEFAULT_NOTES.end), restartEachPage: false } };
}

const ROMAN: [number, string][] = [
  [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

function roman(n: number): string {
  let out = "";
  for (const [value, letters] of ROMAN) {
    while (n >= value) {
      out += letters;
      n -= value;
    }
  }
  return out;
}

/** Buchstaben wie in Word: a bis z, dann aa, bb, cc ... */
const letters = (n: number) => String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);

const SYMBOLS = ["*", "†", "‡", "§"];

export function formatNote(n: number, format: NoteFormat): string {
  if (n < 1) return String(n);
  switch (format) {
    case "lowerRoman":
      return roman(n);
    case "upperRoman":
      return roman(n).toUpperCase();
    case "lowerLetter":
      return letters(n);
    case "upperLetter":
      return letters(n).toUpperCase();
    case "symbol":
      return SYMBOLS[(n - 1) % SYMBOLS.length].repeat(Math.floor((n - 1) / SYMBOLS.length) + 1);
    default:
      return String(n);
  }
}

/**
 * Was bei jeder Fuß- und Endnote steht. `notes` in Lesereihenfolge; `pageOf` nennt die Seite der Nummer im Text und wird
 * nur für den Neubeginn je Seite gebraucht.
 */
export function noteLabels(notes: { fid: string; end: boolean }[], settings: NoteSettings, pageOf: Record<string, number> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  let foot = 0;
  let end = 0;
  let page: number | undefined;
  for (const note of notes) {
    if (note.end) {
      out[note.fid] = formatNote(settings.end.start + end++, settings.end.format);
      continue;
    }
    if (settings.foot.restartEachPage && pageOf[note.fid] !== page) {
      page = pageOf[note.fid];
      foot = 0;
    }
    out[note.fid] = formatNote(settings.foot.start + foot++, settings.foot.format);
  }
  return out;
}
