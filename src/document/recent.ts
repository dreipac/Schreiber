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
