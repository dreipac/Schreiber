/** "Zuletzt verwendet": die Pfade der Dokumente, die man geöffnet oder gespeichert hat, das neueste zuerst */
export interface RecentFile {
  path: string;
  /** Wann zuletzt geöffnet oder gespeichert (ms seit 1970) */
  usedAt: number;
}

export const MAX_RECENT = 10;
const KEY = "schreiber.recent";

export const withRecent = (list: RecentFile[], path: string, usedAt: number): RecentFile[] => [{ path, usedAt }, ...list.filter((f) => f.path !== path)].slice(0, MAX_RECENT);

export const withoutRecent = (list: RecentFile[], path: string): RecentFile[] => list.filter((f) => f.path !== path);

/** Die gültigen Einträge aus dem gespeicherten Text */
export function parseRecent(text: string | null): RecentFile[] {
  try {
    const raw: unknown = JSON.parse(text ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((f): f is RecentFile => typeof f?.path === "string" && typeof f?.usedAt === "number").slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function loadRecent(): RecentFile[] {
  try {
    return parseRecent(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export function storeRecent(list: RecentFile[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* nicht speicherbar: gilt nur, solange das Programm läuft */
  }
}

export interface RecentGroup {
  label: "Heute" | "Gestern" | "Früher";
  files: RecentFile[];
}

/** Nach Kalendertagen: Heute, Gestern, alles davor. Die Reihenfolge der Liste bleibt, leere Gruppen fehlen. */
export function groupRecent(list: RecentFile[], now: number): RecentGroup[] {
  const today = new Date(now);
  // Über das Datum gerechnet, nicht über 24 Stunden: Bei der Zeitumstellung hat ein Tag 23 oder 25
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startOfYesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime();
  const groups: RecentGroup[] = [
    { label: "Heute", files: list.filter((f) => f.usedAt >= startOfToday) },
    { label: "Gestern", files: list.filter((f) => f.usedAt >= startOfYesterday && f.usedAt < startOfToday) },
    { label: "Früher", files: list.filter((f) => f.usedAt < startOfYesterday) },
  ];
  return groups.filter((g) => g.files.length > 0);
}

/** Der Ordner einer Datei, kurz: Das eigene Verzeichnis unter Linux steht als "~" */
export function folderOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  const folder = cut > 0 ? path.slice(0, cut) : path.slice(0, cut + 1);
  return folder.replace(/^\/home\/[^/]+(?=\/|$)/, "~");
}
