import { isSafeLink } from "../editor/links";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { FILE_EXTENSION } from "./format";

/**
 * Dateizugriff. In der App (Tauri) über die Dialoge des Systems und die Befehle in src-tauri/src/lib.rs. Im Browser
 * (npm run dev, zum Testen) gibt es keinen Pfad: Öffnen geht über die Dateiauswahl des Browsers, Speichern lädt die
 * Datei herunter.
 */
export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type FileKind = "document" | "word" | "pdf";

const FILTERS: Record<FileKind, { name: string; extensions: string[] }> = {
  document: { name: "Schreiber-Dokument", extensions: [FILE_EXTENSION] },
  word: { name: "Word-Dokument", extensions: ["docx"] },
  pdf: { name: "PDF", extensions: ["pdf"] },
};

export interface OpenedFile {
  /** Voller Pfad; im Browser nur der Dateiname */
  path: string;
  bytes: Uint8Array;
}

/** Fragt nach einer Datei und liest sie. `kinds` sagt, welche Arten der Dialog anbietet. `null`, wenn er abgebrochen wurde. */
export async function openFile(kinds: FileKind[] = ["document", "word"]): Promise<OpenedFile | null> {
  const extensions = kinds.flatMap((k) => FILTERS[k].extensions);
  if (inTauri) {
    const filters = kinds.length > 1 ? [{ name: "Alle Dokumente", extensions }, ...kinds.map((k) => FILTERS[k])] : kinds.map((k) => FILTERS[k]);
    const path = await open({ multiple: false, directory: false, filters });
    if (!path) return null;
    return readFileAt(path);
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = extensions.map((e) => `.${e}`).join(",");
    input.onchange = async () => {
      const file = input.files?.[0];
      resolve(file ? { path: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Der Text einer UTF-8-Datei; wirft einen Fehler, wenn sie kein gültiger Text ist */
export const decodeText = (bytes: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(bytes);

/** Die Datei, mit der die App gestartet wurde (Doppelklick, "Öffnen mit"), sonst null */
export async function startupFile(): Promise<string | null> {
  return inTauri ? invoke<string | null>("startup_file") : null;
}

/** Liest die Datei unter diesem Pfad (nur in der App) */
export async function readFileAt(path: string): Promise<OpenedFile> {
  return { path, bytes: new Uint8Array(await invoke<ArrayBuffer>("read_file", { path })) };
}

/**
 * Fragt, wohin gespeichert werden soll; die erste Art gibt die Endung vor, wenn keine dasteht. `null`, wenn abgebrochen.
 * Im Browser gilt der Vorschlag.
 */
export async function askSavePath(suggestedName: string, kinds: FileKind[]): Promise<string | null> {
  const extensions = kinds.flatMap((k) => FILTERS[k].extensions);
  const known = (name: string) => extensions.some((ext) => name.toLowerCase().endsWith(`.${ext}`));
  const complete = (name: string) => (known(name) ? name : `${name}.${extensions[0]}`);
  if (!inTauri) return complete(suggestedName);
  const path = await save({ defaultPath: complete(suggestedName), filters: kinds.map((k) => FILTERS[k]) });
  // Manche Dialoge hängen die Endung nicht an
  return path ? complete(path) : null;
}

/** Kopiert eine Datei in den Sicherungsordner der App, bevor sie zum ersten Mal überschrieben wird; gibt die Kopie zurück */
export async function backupFile(path: string): Promise<string | null> {
  return inTauri ? invoke<string>("backup_file", { path }) : null;
}

/** Schreibt die Bytes in die Datei. Im Browser wird sie heruntergeladen. */
export async function writeFileBytes(path: string, bytes: Uint8Array): Promise<void> {
  if (inTauri) {
    await invoke("write_file", bytes, { headers: { path: encodeURIComponent(path) } });
    return;
  }
  const blob = new Blob([bytes as BlobPart]);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = path.split(/[\\/]/).pop() ?? path;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const encodeText = (text: string) => new TextEncoder().encode(text);

/** Öffnet eine Web- oder E-Mail-Adresse aus dem Dokument außerhalb von Schreiber */
export async function openLink(url: string): Promise<void> {
  if (!isSafeLink(url)) return;
  if (inTauri) await invoke("open_url", { url });
  else window.open(url, "_blank", "noopener");
}
