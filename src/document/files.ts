import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { FILE_EXTENSION } from "./format";

/**
 * Dateizugriff. In der App (Tauri) über die Dialoge des Systems und die Befehle in src-tauri/src/lib.rs. Im Browser
 * (npm run dev, zum Testen) gibt es keinen Pfad: Öffnen geht über die Dateiauswahl des Browsers, Speichern lädt die
 * Datei herunter.
 */
export const inTauri = "__TAURI_INTERNALS__" in window;

export type FileKind = "document" | "word";

const FILTERS: Record<FileKind, { name: string; extensions: string[] }> = {
  document: { name: "Schreiber-Dokument", extensions: [FILE_EXTENSION] },
  word: { name: "Word-Dokument", extensions: ["docx"] },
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
    return { path, bytes: new Uint8Array(await invoke<ArrayBuffer>("read_file", { path })) };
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

/** Fragt, wohin gespeichert werden soll. `null`, wenn abgebrochen. Im Browser gilt der Vorschlag. */
export async function askSavePath(suggestedName: string, kind: FileKind): Promise<string | null> {
  const ext = FILTERS[kind].extensions[0];
  const name = suggestedName.toLowerCase().endsWith(`.${ext}`) ? suggestedName : `${suggestedName}.${ext}`;
  if (!inTauri) return name;
  const path = await save({ defaultPath: name, filters: [FILTERS[kind]] });
  if (!path) return null;
  // Manche Dialoge hängen die Endung nicht an
  return path.toLowerCase().endsWith(`.${ext}`) ? path : `${path}.${ext}`;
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
