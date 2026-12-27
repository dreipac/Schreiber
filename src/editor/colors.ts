/**
 * Textfarben. Gespeichert wird wie in Word: sechs Hex-Ziffern ohne "#" oder `AUTO_COLOR` ("Automatisch", die Textfarbe des
 * Papiers). Kein Wert (null) heißt: Es gilt die Farbe der Formatvorlage.
 */
export const AUTO_COLOR = "auto";

/** Die Farben zum Wählen (Standardfarben von Word und die Blautöne seiner Überschriften); `null` steht für "Automatisch" */
export const TEXT_COLORS: { hex: string | null; label: string }[] = [
  { hex: null, label: "Automatisch" },
  { hex: "000000", label: "Schwarz" },
  { hex: "595959", label: "Dunkelgrau" },
  { hex: "FFFFFF", label: "Weiß" },
  { hex: "2F5496", label: "Blau, Akzent 1, dunkler" },
  { hex: "1F3763", label: "Dunkelblau" },
  { hex: "0070C0", label: "Blau" },
  { hex: "00B0F0", label: "Hellblau" },
  { hex: "00B050", label: "Grün" },
  { hex: "FFC000", label: "Gelb" },
  { hex: "ED7D31", label: "Orange" },
  { hex: "FF0000", label: "Rot" },
  { hex: "C00000", label: "Dunkelrot" },
  { hex: "7030A0", label: "Lila" },
];

/** Ein gültiger Wert der Textfarbe (Hex in Großbuchstaben oder "auto"), sonst null */
export function cleanColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value === AUTO_COLOR) return AUTO_COLOR;
  return /^[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : null;
}

/** Die CSS-Farbe zu einem gültigen Wert; "Automatisch" ist die Textfarbe des Papiers */
export const colorCss = (color: string) => (color === AUTO_COLOR ? "var(--paper-text)" : `#${color}`);

/**
 * Die Farbe aus eingefügtem HTML (`#rrggbb` oder `rgb(r, g, b)`). Schwarz ist die gewöhnliche Schrift und wird nicht
 * übernommen, fast Weiß auch nicht (Text aus dunklen Webseiten wäre auf dem Papier unsichtbar).
 */
export function pastedColor(css: string): string | null {
  const text = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{6})$/.exec(text)?.[1];
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(text);
  const parts = hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : rgb ? rgb.slice(1, 4).map(Number) : null;
  if (!parts || parts.some((n) => n > 255)) return null;
  if (parts.every((n) => n === 0) || parts.every((n) => n >= 230)) return null;
  return parts.map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();
}
