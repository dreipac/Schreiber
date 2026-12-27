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
export const colorCss = (color: string) => (color === AUTO_COLOR ? "var(--auto-ink, var(--paper-text))" : `#${color}`);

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

/** Die obere Reihe der Designfarben von Word (Office), in seiner Reihenfolge */
const THEME: [string, string][] = [
  ["FFFFFF", "Weiß"],
  ["000000", "Schwarz"],
  ["E8E8E8", "Hellgrau"],
  ["0E2841", "Dunkelblau"],
  ["156082", "Blaugrün"],
  ["E97132", "Orange"],
  ["196B24", "Dunkelgrün"],
  ["0F9ED5", "Hellblau"],
  ["A02B93", "Violett"],
  ["4EA72E", "Grün"],
];

/** Eine Farbe heller (amount > 0) oder dunkler (amount < 0), über die Helligkeit wie Word */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  l = amount > 0 ? l * (1 - amount) + amount : l * (1 + amount);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const [r1, g1, b1] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return [r1, g1, b1]
    .map((v) => Math.round((v + l - c / 2) * 255).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

/** Wie stark die fünf Reihen darunter abweichen; ganz helle und ganz dunkle Farben haben eigene Stufen */
const steps = (hex: string) =>
  hex === "FFFFFF" ? [-0.05, -0.15, -0.25, -0.35, -0.5] : hex === "000000" ? [0.5, 0.35, 0.25, 0.15, 0.05] : hex === "E8E8E8" ? [-0.1, -0.25, -0.5, -0.75, -0.9] : [0.8, 0.6, 0.4, -0.25, -0.5];

const stepLabel = (name: string, amount: number) => `${name}, ${Math.round(Math.abs(amount) * 100)} % ${amount > 0 ? "heller" : "dunkler"}`;

/** Die Designfarben: die obere Reihe und fünf Reihen Abstufungen, je zehn Felder */
export const THEME_COLORS: { hex: string; label: string }[][] = [
  THEME.map(([hex, label]) => ({ hex, label })),
  ...[0, 1, 2, 3, 4].map((row) => THEME.map(([hex, name]) => ({ hex: shade(hex, steps(hex)[row]), label: stepLabel(name, steps(hex)[row]) }))),
];

export const STANDARD_COLORS: { hex: string; label: string }[] = [
  { hex: "C00000", label: "Dunkelrot" },
  { hex: "FF0000", label: "Rot" },
  { hex: "FFC000", label: "Gold" },
  { hex: "FFFF00", label: "Gelb" },
  { hex: "92D050", label: "Hellgrün" },
  { hex: "00B050", label: "Grün" },
  { hex: "00B0F0", label: "Hellblau" },
  { hex: "0070C0", label: "Blau" },
  { hex: "002060", label: "Dunkelblau" },
  { hex: "7030A0", label: "Lila" },
];

/** Ob die Füllung so dunkel ist, dass Word "automatische" Schrift darauf weiß zeichnet */
export function isDarkFill(hex: unknown): boolean {
  if (typeof hex !== "string" || !/^[0-9a-f]{6}$/i.test(hex)) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 < 100;
}

/** Die Farben des Textmarkers in Word: nur diese kennt es als Hervorhebung (`val` ist der Name in der Datei) */
export const HIGHLIGHT_COLORS = [
  { val: "yellow", hex: "FFFF00", label: "Gelb" },
  { val: "green", hex: "00FF00", label: "Leuchtend grün" },
  { val: "cyan", hex: "00FFFF", label: "Türkis" },
  { val: "magenta", hex: "FF00FF", label: "Pink" },
  { val: "blue", hex: "0000FF", label: "Blau" },
  { val: "red", hex: "FF0000", label: "Rot" },
  { val: "darkBlue", hex: "000080", label: "Dunkelblau" },
  { val: "darkCyan", hex: "008080", label: "Blaugrün" },
  { val: "darkGreen", hex: "008000", label: "Grün" },
  { val: "darkMagenta", hex: "800080", label: "Violett" },
  { val: "darkRed", hex: "800000", label: "Dunkelrot" },
  { val: "darkYellow", hex: "808000", label: "Ocker" },
  { val: "darkGray", hex: "808080", label: "Grau 50 %" },
  { val: "lightGray", hex: "C0C0C0", label: "Grau 25 %" },
  { val: "black", hex: "000000", label: "Schwarz" },
] as const;
