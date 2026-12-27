import { invoke } from "@tauri-apps/api/core";
import { encodeText, inTauri } from "./files";

/**
 * Automatisches Sichern wie "AutoWiederherstellen" in Word: Solange ein Dokument ungespeicherte Änderungen hat, wird sein
 * Stand alle paar Sekunden abseits der Datei abgelegt (in der App unter ~/.local/share/com.armin.schreiber/recovery, im
 * Browser im localStorage). Die Datei des Dokuments wird dabei nie angefasst. Nach einem Absturz wird der Stand beim
 * nächsten Start angeboten.
 */

/** Die Word-Datei, aus der ein Dokument stammt */
export interface WordOrigin {
  path: string;
  /** Was beim Öffnen nicht übernommen wurde; beim Überschreiben ginge es verloren */
  losses: string[];
  /** Wo die Kopie des Originals liegt (null: es wurde noch nicht überschrieben) */
  backup: string | null;
  /** Das Überschreiben trotz Verlusten ist schon bestätigt */
  confirmed: boolean;
}

export interface RecoveryEntry {
  name: string;
  /** Die Datei, in die Speichern schreibt (null: noch keine) */
  path: string | null;
  word: WordOrigin | null;
  savedAt: number;
  /** Das Dokument im Format der .schreiber-Datei */
  document: string;
}

export interface Orphan {
  file: string;
  entry: RecoveryEntry;
}

const CURRENT = "schreiber.recovery";
const ORPHAN = "schreiber.recovery.orphan-";

export function parseEntry(text: string): RecoveryEntry | null {
  try {
    const e = JSON.parse(text) as Partial<RecoveryEntry>;
    if (typeof e?.name !== "string" || typeof e.document !== "string" || typeof e.savedAt !== "number") return null;
    const word = e.word && typeof e.word.path === "string" && Array.isArray(e.word.losses) ? e.word : null;
    return { name: e.name, path: typeof e.path === "string" ? e.path : null, word, savedAt: e.savedAt, document: e.document };
  } catch {
    return null;
  }
}

export async function writeRecovery(entry: RecoveryEntry): Promise<void> {
  const text = JSON.stringify(entry);
  if (inTauri) await invoke("recovery_write", encodeText(text));
  else localStorage.setItem(CURRENT, text);
}

export async function clearRecovery(): Promise<void> {
  try {
    if (inTauri) await invoke("recovery_clear");
    else localStorage.removeItem(CURRENT);
  } catch (e) {
    // Schlimmstenfalls wird beim nächsten Start ein alter Stand angeboten
    console.warn(e);
  }
}

/** Die Stände, die niemand mehr bearbeitet, die neuesten zuerst */
export async function orphanedRecoveries(): Promise<Orphan[]> {
  let found: { file: string; content: string }[];
  if (inTauri) found = await invoke("recovery_orphans");
  else {
    const current = localStorage.getItem(CURRENT);
    if (current) {
      localStorage.setItem(ORPHAN + Date.now(), current);
      localStorage.removeItem(CURRENT);
    }
    found = Object.keys(localStorage)
      .filter((key) => key.startsWith(ORPHAN))
      .map((file) => ({ file, content: localStorage.getItem(file) ?? "" }));
  }
  return found
    .flatMap(({ file, content }) => {
      const entry = parseEntry(content);
      return entry ? [{ file, entry }] : [];
    })
    .sort((a, b) => b.entry.savedAt - a.entry.savedAt);
}

export async function removeRecovery(file: string): Promise<void> {
  if (inTauri) await invoke("recovery_remove", { file });
  else localStorage.removeItem(file);
}
