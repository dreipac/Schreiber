/**
 * Tabulatoren (in Word "Tabstopps"): Stellen in einer Zeile, zu denen ein Tabulator im Text springt. Ein Absatz hat eigene
 * Tabstopps; zwischen ihnen und hinter dem letzten gelten die Standardabstände (Word: alle 1,25 cm, hier 36 pt wie
 * `tab-size` in editor.css).
 *
 * Positionen sind wie in Word Twips (1/20 pt, 567 = 1 cm) vom linken Rand des Textes aus gezählt, nicht vom Einzug des Absatzes.
 */
export type TabKind = "left" | "center" | "right" | "decimal";

/** Füllzeichen vor dem Tabstopp: nichts, Punkte, Striche, Linie */
export type TabLeader = "none" | "dot" | "hyphen" | "underscore";

export interface TabStop {
  /** Twips vom linken Textrand */
  pos: number;
  type: TabKind;
  leader: TabLeader;
}

export const TAB_KINDS: TabKind[] = ["left", "center", "right", "decimal"];
export const TAB_LEADERS: TabLeader[] = ["none", "dot", "hyphen", "underscore"];

export const TAB_LABELS: Record<TabKind, string> = { left: "Linksbündig", center: "Zentriert", right: "Rechtsbündig", decimal: "Dezimal" };
export const LEADER_LABELS: Record<TabLeader, string> = { none: "Ohne", dot: "Punkte ……", hyphen: "Striche - - -", underscore: "Linie ______" };

/** Der Abstand der Standardtabstopps in Twips (Word ohne Angabe: 720 = 1,27 cm) */
export const DEFAULT_TAB_TWIPS = 720;
/** Weiter als 55,88 cm (Breite, die Word zulässt) und mehr als 64 Stopps je Absatz nimmt das Programm nicht an */
export const MAX_TAB_POS = 31680;
export const MAX_TABS = 64;

const TWIPS_PER_PX = 15;

const isKind = (v: unknown): v is TabKind => TAB_KINDS.includes(v as TabKind);
const isLeader = (v: unknown): v is TabLeader => TAB_LEADERS.includes(v as TabLeader);

/** Die gültigen Tabstopps eines Absatzes nach Stelle sortiert, ohne Doppelte; `null`, wenn keine übrig bleiben */
export function cleanTabStops(value: unknown): TabStop[] | null {
  if (!Array.isArray(value)) return null;
  const byPos = new Map<number, TabStop>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const { pos, type, leader } = raw as Record<string, unknown>;
    if (typeof pos !== "number" || !Number.isFinite(pos)) continue;
    const at = Math.round(pos);
    if (at <= 0 || at > MAX_TAB_POS) continue;
    byPos.set(at, { pos: at, type: isKind(type) ? type : "left", leader: isLeader(leader) ? leader : "none" });
  }
  if (byPos.size === 0) return null;
  return [...byPos.values()].sort((a, b) => a.pos - b.pos).slice(0, MAX_TABS);
}

/** Setzt einen Tabstopp; steht an der Stelle schon einer, wird er ersetzt */
export function withTab(stops: TabStop[] | null, stop: TabStop): TabStop[] {
  return cleanTabStops([...(stops ?? []).filter((s) => s.pos !== Math.round(stop.pos)), stop]) ?? [];
}

/** Nimmt den Tabstopp an der Stelle weg; `null`, wenn keiner übrig bleibt */
export function withoutTab(stops: TabStop[] | null, pos: number): TabStop[] | null {
  return cleanTabStops((stops ?? []).filter((s) => s.pos !== pos));
}

/** Eine Stelle in Twips auf ganze Zehntel Zentimeter gerundet (so fein rastet das Lineal ein) */
export const snapTwips = (twips: number) => Math.round(twips / 56.7) * 56.7;

/**
 * Wohin springt ein Tabulator, der bei `x` beginnt? Gibt das Ende des Tabulators zurück (px vom linken Textrand).
 *
 * Wie in Word: Es gilt der erste Tabstopp rechts von `x`, an den der Text passt (bei zentriert, rechtsbündig und dezimal muss
 * der Teil des folgenden Textes links vom Stopp noch Platz haben). Steht kein eigener mehr zur Verfügung, gelten die
 * Standardabstände, aber erst hinter dem letzten eigenen Tabstopp. `leftOf` liefert, wie weit der Text nach dem Tabulator
 * links vom Stopp reicht (zentriert: die halbe Breite, rechts: die ganze, dezimal: bis zum Komma).
 */
export function tabEnd(stops: TabStop[], x: number, leftOf: (stop: TabStop) => number, defaultTwips = DEFAULT_TAB_TWIPS): { end: number; stop: TabStop | null } {
  for (const stop of stops) {
    const at = stop.pos / TWIPS_PER_PX;
    if (at <= x + 0.5) continue;
    const end = stop.type === "left" ? at : at - leftOf(stop);
    if (end >= x + 0.5) return { end, stop };
  }
  const grid = defaultTwips / TWIPS_PER_PX;
  const last = stops.length ? stops[stops.length - 1].pos / TWIPS_PER_PX : 0;
  const from = Math.max(x, last);
  return { end: (Math.floor((from + 0.01) / grid) + 1) * grid, stop: null };
}

/** Wie viele Zeichen des Textes vor dem Dezimalzeichen stehen (Komma oder Punkt, das letzte); ohne eines: der ganze Text */
export function decimalSplit(text: string): number {
  const at = Math.max(text.lastIndexOf(","), text.lastIndexOf("."));
  return at < 0 ? text.length : at;
}
