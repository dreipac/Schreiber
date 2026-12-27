/**
 * Gefüllte Rechtecke (Balken, Linien, Flächen), die wie in Word an einem Absatz verankert frei auf der Seite stehen, etwa
 * der schmale Streifen am Rand eines Titelblatts. Sie kommen beim Öffnen einer Word-Datei dazu, lassen sich im Editor
 * entfernen und gehen beim Export zurück nach Word. Andere Formen, Textfelder und Diagramme kennt Schreiber nicht.
 */
export interface Shape {
  /** Linke Kante in px ab dem linken Papierrand */
  x: number;
  /** Obere Kante in px ab der Oberkante des Absatzes */
  y: number;
  width: number;
  height: number;
  /** Hex ohne # */
  color: string;
  /** Hinter dem Text (sonst davor) */
  behind: boolean;
}

const MAX_PX = 20000;

/** Die gültigen Formen aus einem gespeicherten Wert; null, wenn es keine gibt */
export function cleanShapes(value: unknown): Shape[] | null {
  if (!Array.isArray(value)) return null;
  const num = (v: unknown, min: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= MAX_PX;
  const out: Shape[] = [];
  for (const s of value as Partial<Shape>[]) {
    if (!s || !num(s.x, -MAX_PX) || !num(s.y, -MAX_PX) || !num(s.width, 0.1) || !num(s.height, 0.1)) continue;
    if (typeof s.color !== "string" || !/^[0-9A-Fa-f]{6}$/.test(s.color)) continue;
    out.push({ x: s.x, y: s.y, width: s.width, height: s.height, color: s.color.toUpperCase(), behind: s.behind === true });
  }
  return out.length ? out : null;
}
