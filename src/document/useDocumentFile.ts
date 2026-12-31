import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { EMPTY_DOCUMENT, loadDocument } from "../editor/loadDocument";
import { EMPTY_HEADER_FOOTER, type HeaderFooter } from "../editor/headerFooter";
import { DEFAULT_PAGE_SETUP, type PageSetup } from "../editor/page";
import { sameNotes } from "../editor/notes";
import { DEFAULT_STYLES, sameStyles, type DocStyles } from "../editor/styles";
import { askSavePath, backupFile, decodeText, encodeText, inTauri, openFile, readFileAt, startupFile, writeFileBytes, type FileKind, type OpenedFile } from "./files";
import { DocumentFormatError, documentNameOf, parseDocument, serializeDocument, type DocumentData } from "./format";
import { loadRecent, storeRecent, withRecent, withoutRecent, type RecentFile } from "./recent";
import { buildPrintPages, sendToPrinter } from "./print";
import { clearRecovery, orphanedRecoveries, removeRecovery, writeRecovery, type RecoveryEntry, type WordOrigin } from "./recovery";
import { copyPathOf, isWordPath, withExtension } from "./saving";

export const UNTITLED = "Unbenanntes Dokument";
/** So oft wird ein ungespeicherter Stand gesichert */
export const AUTOSAVE_SECONDS = 10;

export interface Question {
  title: string;
  message: string;
  choices: { id: string; label: string; primary?: boolean }[];
}

interface Options {
  editor: Editor | null;
  setup: PageSetup;
  setSetup: (setup: PageSetup) => void;
  headerFooter: HeaderFooter;
  setHeaderFooter: (headerFooter: HeaderFooter) => void;
  styles: DocStyles;
  setStyles: (styles: DocStyles) => void;
  /** Macht die Ansicht druckbereit und nennt die Seitenfläche, ihr Papier und die Zahl der Seiten */
  preparePrint: () => Promise<{ wrap: HTMLElement; setup: PageSetup; pages: number }>;
}

const samePage = (a: PageSetup, b: PageSetup) =>
  a.width === b.width && a.height === b.height && a.marginTop === b.marginTop && a.marginRight === b.marginRight && a.marginBottom === b.marginBottom && a.marginLeft === b.marginLeft && sameNotes(a.notes, b.notes);

const fileNameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

const lossList = (losses: string[]) => losses.map((w) => `• ${w}`).join("\n");

/** Die Bytes des Dokuments in dem Format, das die Endung des Ziels verlangt */
async function fileBytes(target: string, data: DocumentData): Promise<Uint8Array> {
  if (!isWordPath(target)) return encodeText(serializeDocument(data));
  const { buildDocx } = await import("../export/docx");
  return buildDocx(data.content, data.page, { title: documentNameOf(target), headerFooter: data.headerFooter, styles: data.styles });
}

/**
 * Das geöffnete Dokument: Name, Pfad, ungespeicherte Änderungen, und die Befehle Neu, Öffnen, Speichern, Speichern unter
 * und Export als Word. Word-Dateien (.docx) sind das Hauptformat: Eine geöffnete wird wieder als .docx gespeichert. Ging
 * beim Öffnen etwas verloren, wird nicht ungefragt in das Original geschrieben, sondern eine Kopie angelegt; und vor dem
 * ersten Überschreiben eines Originals wird es gesichert. Wer ungespeicherte Änderungen verwerfen würde, wird vorher
 * gefragt; bis dahin sichert das Programm den Stand selbst (recovery.ts).
 */
export function useDocumentFile({ editor, setup, setSetup, headerFooter, setHeaderFooter, styles, setStyles, preparePrint }: Options) {
  const [path, setPath] = useState<string | null>(null);
  const [name, setName] = useState(UNTITLED);
  /** Die Word-Datei, aus der das Dokument stammt */
  const [word, setWord] = useState<WordOrigin | null>(null);
  const [docDirty, setDocDirty] = useState(false);
  const [savedSetup, setSavedSetup] = useState<PageSetup>(DEFAULT_PAGE_SETUP);
  const [savedStyles, setSavedStyles] = useState<DocStyles>(DEFAULT_STYLES);
  const [savedHf, setSavedHf] = useState<string>(() => JSON.stringify(EMPTY_HEADER_FOOTER));
  const [question, setQuestion] = useState<Question | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentFile[]>(loadRecent);
  const busy = useRef(false);

  const hfJson = JSON.stringify(headerFooter);
  const dirty = docDirty || !samePage(setup, savedSetup) || hfJson !== savedHf || !sameStyles(styles, savedStyles);
  // Was die Befehle brauchen, immer im neuesten Stand (auch mitten in einem Ablauf mit Rückfragen)
  const current = useRef({ dirty, setup, headerFooter, styles, path, name, word });
  Object.assign(current.current, { dirty, setup, headerFooter, styles });
  /** Zählt die Änderungen am Text */
  const revision = useRef(0);

  /** Datei, Name und Herkunft zusammen setzen: für die Anzeige und sofort für die nächsten Schritte */
  const identify = useCallback((next: { path: string | null; name: string; word: WordOrigin | null }) => {
    Object.assign(current.current, next);
    setPath(next.path);
    setName(next.name);
    setWord(next.word);
  }, []);

  // Jede Änderung am Text macht das Dokument "ungespeichert"
  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => {
      revision.current++;
      setDocDirty(true);
    };
    editor.on("update", onUpdate);
    return () => void editor.off("update", onUpdate);
  }, [editor]);

  // Kurze Rückmeldung in der Statusleiste ("Gespeichert")
  const statusTimer = useRef<number>(0);
  const notify = useCallback((text: string) => {
    setStatus(text);
    window.clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => setStatus(null), 4000);
  }, []);

  const questionRef = useRef<{ resolve: (id: string) => void } | null>(null);
  const ask = useCallback(
    (q: Question) =>
      new Promise<string>((resolve) => {
        questionRef.current = { resolve };
        setQuestion(q);
      }),
    [],
  );
  const answer = useCallback((id: string) => {
    const pending = questionRef.current;
    questionRef.current = null;
    setQuestion(null);
    pending?.resolve(id);
  }, []);
  const fail = useCallback((title: string, error: unknown) => {
    const message = error instanceof DocumentFormatError || error instanceof Error ? error.message : String(error);
    return ask({ title, message, choices: [{ id: "ok", label: "OK", primary: true }] });
  }, [ask]);

  const remember = useCallback((file: string) => {
    // Im Browser gibt es keine Pfade, die sich wieder öffnen ließen
    if (!inTauri) return;
    const next = withRecent(loadRecent(), file, Date.now());
    storeRecent(next);
    setRecent(next);
  }, []);

  const forget = useCallback((file: string) => {
    const next = withoutRecent(loadRecent(), file);
    storeRecent(next);
    setRecent(next);
  }, []);

  /** Das Dokument, wie es gerade ist */
  const snapshotData = useCallback(
    (): DocumentData => ({ content: editor!.getJSON(), page: current.current.setup, headerFooter: current.current.headerFooter, styles: current.current.styles }),
    [editor],
  );

  // ---- Speichern

  /** Nacheinander, nie zwei zugleich in dieselbe Datei */
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  const writeNow = useCallback(
    async (target: string): Promise<boolean> => {
      if (!editor) return false;
      const rev = revision.current;
      const data = snapshotData();
      let origin = current.current.word;
      try {
        const bytes = await fileBytes(target, data);
        // Ein Original aus Word wird vor dem ersten Überschreiben gesichert; scheitert das, wird nicht gespeichert
        if (origin && origin.path === target && !origin.backup) origin = { ...origin, backup: await backupFile(target) };
        await writeFileBytes(target, bytes);
      } catch (e) {
        await fail("Speichern nicht möglich", e);
        return false;
      }
      identify({ path: target, name: documentNameOf(target), word: origin });
      setSavedSetup(data.page);
      setSavedHf(JSON.stringify(data.headerFooter));
      setSavedStyles(data.styles);
      // Was während des Schreibens dazukam, ist noch nicht gespeichert
      if (revision.current === rev) {
        setDocDirty(false);
        await clearRecovery();
      }
      remember(target);
      notify(`Gespeichert: ${fileNameOf(target)}`);
      return true;
    },
    [editor, snapshotData, identify, fail, remember, notify],
  );

  const write = useCallback(
    (target: string) => {
      const next = writing.current.then(() => writeNow(target));
      writing.current = next.catch(() => undefined);
      return next;
    },
    [writeNow],
  );

  const saveAsRef = useRef<(kind?: FileKind) => Promise<boolean>>(async () => false);

  /** Speichert in diese Datei; ist es ein Original, bei dem etwas verloren ginge, wird vorher gefragt */
  const saveTo = useCallback(
    async (target: string): Promise<boolean> => {
      const origin = current.current.word;
      if (origin && origin.path === target && origin.losses.length && !origin.confirmed) {
        const choice = await ask({
          title: "Original überschreiben?",
          message: `In „${fileNameOf(target)}“ steht Inhalt, den Schreiber nicht kennt. Beim Überschreiben geht er verloren:\n\n${lossList(origin.losses)}\n\nDas Original wird vorher gesichert.`,
          choices: [
            { id: "copy", label: "Als Kopie speichern", primary: true },
            { id: "overwrite", label: "Überschreiben" },
            { id: "cancel", label: "Abbrechen" },
          ],
        });
        if (choice === "copy") return saveAsRef.current();
        if (choice !== "overwrite") return false;
        identify({ path: current.current.path, name: current.current.name, word: { ...origin, confirmed: true } });
      }
      return write(target);
    },
    [ask, identify, write],
  );

  const saveAs = useCallback(
    async (kind?: FileKind): Promise<boolean> => {
      const { path, word, name } = current.current;
      // Vorschlag: neben dem bisherigen; ein Original aus Word mit Verlusten bekommt den Namen einer Kopie
      const base = path ?? (word ? (word.losses.length ? copyPathOf(word.path) : word.path) : name);
      const kinds: FileKind[] = kind ? [kind] : ["word", "document"];
      const ext = kind === "document" || (!kind && /\.schreiber$/i.test(base)) ? "schreiber" : "docx";
      const target = await askSavePath(withExtension(base, ext), kinds);
      return target ? saveTo(target) : false;
    },
    [saveTo],
  );
  saveAsRef.current = saveAs;

  const save = useCallback(async (): Promise<boolean> => {
    const { path } = current.current;
    return path && inTauri ? saveTo(path) : saveAs();
  }, [saveAs, saveTo]);

  /** Darf das aktuelle Dokument verlassen werden? Fragt nach, wenn es ungespeicherte Änderungen hat. */
  const confirmLeave = useCallback(async (): Promise<boolean> => {
    if (!current.current.dirty) return true;
    const choice = await ask({
      title: "Änderungen speichern?",
      message: `„${current.current.name}“ hat Änderungen, die noch nicht gespeichert sind.`,
      choices: [
        { id: "save", label: "Speichern", primary: true },
        { id: "discard", label: "Nicht speichern" },
        { id: "cancel", label: "Abbrechen" },
      ],
    });
    if (choice === "save") return save();
    if (choice !== "discard") return false;
    await clearRecovery();
    return true;
  }, [ask, save]);

  // ---- Öffnen

  /** Was zuletzt gesichert wurde, damit ein unveränderter Stand nicht noch einmal geschrieben wird */
  const secured = useRef("");

  const reset = useCallback(
    (next: { path: string | null; name: string; word: WordOrigin | null }, data: Omit<DocumentData, "content">) => {
      identify(next);
      setSetup(data.page);
      setSavedSetup(data.page);
      setHeaderFooter(data.headerFooter);
      setSavedHf(JSON.stringify(data.headerFooter));
      setStyles(data.styles);
      setSavedStyles(data.styles);
      setDocDirty(false);
      secured.current = "";
    },
    [identify, setSetup, setHeaderFooter, setStyles],
  );

  const newDocument = useCallback(async () => {
    if (!editor || busy.current) return;
    busy.current = true;
    try {
      if (!(await confirmLeave())) return;
      loadDocument(editor, EMPTY_DOCUMENT);
      reset({ path: null, name: UNTITLED, word: null }, { page: DEFAULT_PAGE_SETUP, headerFooter: EMPTY_HEADER_FOOTER, styles: DEFAULT_STYLES });
      editor.commands.focus("start");
    } finally {
      busy.current = false;
    }
  }, [editor, confirmLeave, reset]);

  /** Lädt eine gelesene Datei in den Editor */
  const show = useCallback(
    async (opened: OpenedFile) => {
      if (!editor) return;
      // Word-Datei: Endung .docx, oder ein ZIP ("PK") ohne bekannte Endung
      const isWord = isWordPath(opened.path) || (!/\.schreiber$/i.test(opened.path) && opened.bytes[0] === 0x50 && opened.bytes[1] === 0x4b);
      if (isWord) {
        notify("Word-Datei wird gelesen …");
        let imported;
        try {
          const { importDocx } = await import("../import/docx");
          imported = await importDocx(opened.bytes);
          loadDocument(editor, imported.content);
        } catch (e) {
          setStatus(null);
          await fail("Die Word-Datei lässt sich nicht öffnen", e instanceof DocumentFormatError ? e : new Error(`Der Inhalt passt nicht zum Aufbau von Schreiber-Dokumenten (${(e as Error).message}).`));
          return;
        }
        const losses = imported.warnings;
        const origin: WordOrigin = { path: opened.path, losses, backup: null, confirmed: false };
        // Ohne Verluste schreibt Speichern wieder in die Datei; sonst fragt es nach einem Namen für eine Kopie
        reset({ path: losses.length ? null : opened.path, name: documentNameOf(opened.path), word: origin }, imported);
        editor.commands.focus("start");
        remember(opened.path);
        notify(`Word-Dokument geöffnet: ${documentNameOf(opened.path)}`);
        if (losses.length) {
          await ask({
            title: "Nicht alles wurde übernommen",
            message: `Das Word-Dokument enthält Dinge, die Schreiber noch nicht kennt:\n\n${lossList(losses)}\n\nDie Word-Datei bleibt unverändert: Beim Speichern legt Schreiber eine Kopie an.`,
            choices: [{ id: "ok", label: "OK", primary: true }],
          });
        }
        return;
      }

      try {
        const data = parseDocument(decodeText(opened.bytes));
        loadDocument(editor, data.content);
        reset({ path: opened.path, name: documentNameOf(opened.path), word: null }, data);
        editor.commands.focus("start");
        remember(opened.path);
      } catch (e) {
        await fail("Die Datei lässt sich nicht öffnen", e instanceof DocumentFormatError ? e : new Error("Der Inhalt der Datei passt nicht zum Aufbau von Schreiber-Dokumenten."));
      }
    },
    [editor, fail, reset, ask, notify, remember],
  );

  const openWith = useCallback(
    async (read: () => Promise<OpenedFile | null>, onFail?: () => void) => {
      if (!editor || busy.current) return;
      busy.current = true;
      try {
        if (!(await confirmLeave())) return;
        let opened;
        try {
          opened = await read();
        } catch (e) {
          onFail?.();
          await fail("Öffnen nicht möglich", e);
          return;
        }
        if (opened) await show(opened);
      } finally {
        busy.current = false;
      }
    },
    [editor, confirmLeave, fail, show],
  );

  const openDocument = useCallback((only?: FileKind) => openWith(() => openFile(only ? [only] : ["word", "document"])), [openWith]);

  /** Ein Eintrag aus "Zuletzt verwendet"; lässt er sich nicht lesen (gelöscht, verschoben), fliegt er aus der Liste */
  const openRecent = useCallback((file: string) => openWith(() => readFileAt(file), () => forget(file)), [openWith, forget]);

  /** Eine Kopie als Word-Datei; das Dokument bleibt an seiner bisherigen Datei */
  const exportWord = useCallback(async () => {
    if (!editor || busy.current) return;
    busy.current = true;
    try {
      const { path, name, word } = current.current;
      const base = path ?? word?.path ?? name;
      const target = await askSavePath(isWordPath(base) ? `${base.replace(/\.docx$/i, "")} (Kopie).docx` : withExtension(base, "docx"), ["word"]);
      if (!target) return;
      // Wer dabei die Datei des Dokuments oder das Original wählt, speichert: mit Rückfrage und Sicherung
      if (target === path || target === word?.path) {
        await saveTo(target);
        return;
      }
      notify("Word-Datei wird erstellt …");
      try {
        await writeFileBytes(target, await fileBytes(target, snapshotData()));
      } catch (e) {
        setStatus(null);
        await fail("Export nicht möglich", e);
        return;
      }
      notify(`Als Word exportiert: ${fileNameOf(target)}`);
    } finally {
      busy.current = false;
    }
  }, [editor, saveTo, snapshotData, notify, fail]);

  // ---- Drucken und PDF

  const printWith = useCallback(
    async (target: string | null) => {
      const { wrap, setup, pages } = await preparePrint();
      const sheets = await buildPrintPages(wrap, setup, pages);
      return sendToPrinter(sheets, setup, current.current.name, target);
    },
    [preparePrint],
  );

  const print = useCallback(async () => {
    if (!editor || busy.current) return;
    busy.current = true;
    try {
      await printWith(null);
    } catch (e) {
      await fail("Drucken nicht möglich", e);
    } finally {
      busy.current = false;
    }
  }, [editor, printWith, fail]);

  const exportPdf = useCallback(async () => {
    if (!editor || busy.current) return;
    busy.current = true;
    try {
      const { path, word, name } = current.current;
      const target = await askSavePath(withExtension(path ?? word?.path ?? name, "pdf"), ["pdf"]);
      if (!target) return;
      notify("PDF wird erstellt …");
      await printWith(target);
      notify(`Als PDF gespeichert: ${fileNameOf(target)}`);
    } catch (e) {
      setStatus(null);
      await fail("PDF nicht möglich", e);
    } finally {
      busy.current = false;
    }
  }, [editor, printWith, notify, fail]);

  // ---- Automatisches Sichern und Wiederherstellen

  const secure = useCallback(async () => {
    const { dirty, setup, headerFooter, styles, path, name, word } = current.current;
    if (!editor || editor.isDestroyed || !dirty) return;
    const key = JSON.stringify([revision.current, setup, headerFooter, styles, path]);
    if (key === secured.current) return;
    try {
      await writeRecovery({ name, path, word, savedAt: Date.now(), document: serializeDocument(snapshotData()) });
      secured.current = key;
      // inzwischen gespeichert oder verworfen: der Stand wird nicht mehr gebraucht
      if (!current.current.dirty) await clearRecovery();
    } catch (e) {
      console.warn(e);
      notify("Automatisches Sichern nicht möglich");
    }
  }, [editor, snapshotData, notify]);

  useEffect(() => {
    const timer = window.setInterval(() => void secure(), AUTOSAVE_SECONDS * 1000);
    const onBlur = () => void secure();
    window.addEventListener("blur", onBlur);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("blur", onBlur);
    };
  }, [secure]);

  // Ist wieder alles gespeichert (etwa Ränder zurückgestellt), braucht es den gesicherten Stand nicht mehr
  const wasDirty = useRef(false);
  useEffect(() => {
    if (wasDirty.current && !dirty) {
      secured.current = "";
      void clearRecovery();
    }
    wasDirty.current = dirty;
  }, [dirty]);

  // Beim Start: liegen gebliebene Arbeit anbieten, dann die Datei öffnen, mit der die App gestartet wurde
  const started = useRef(false);
  useEffect(() => {
    if (!editor || started.current) return;
    started.current = true;
    /** Stellt einen gesicherten Stand wieder her, wenn gewünscht */
    const offer = async (file: string, entry: RecoveryEntry): Promise<boolean> => {
      const when = new Date(entry.savedAt).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" });
      const choice = await ask({
        title: "Nicht gespeicherte Arbeit gefunden",
        message: `„${entry.name}“ wurde nicht gespeichert, bevor Schreiber beendet wurde. Automatisch gesichert: ${when}.`,
        choices: [
          { id: "restore", label: "Wiederherstellen", primary: true },
          { id: "discard", label: "Verwerfen" },
          { id: "later", label: "Später" },
        ],
      });
      if (choice === "discard") await removeRecovery(file);
      if (choice !== "restore") return false;
      const data = parseDocument(entry.document);
      loadDocument(editor, data.content);
      reset({ path: entry.path, name: entry.name, word: entry.word }, data);
      current.current.dirty = true;
      setDocDirty(true);
      // erst den neuen Stand sichern, dann den alten löschen
      await writeRecovery(entry);
      await removeRecovery(file);
      editor.commands.focus("start");
      return true;
    };
    void (async () => {
      busy.current = true;
      try {
        const start = await startupFile();
        let restored = false;
        try {
          for (const { file, entry } of await orphanedRecoveries()) {
            // Wird eine Datei geöffnet, geht es nur um ihre Arbeit; anderes wird beim nächsten Start ohne Datei angeboten
            if (start && entry.path !== start && entry.word?.path !== start) continue;
            restored = await offer(file, entry);
            if (restored) break;
          }
        } catch (e) {
          await fail("Wiederherstellen nicht möglich", e);
        }
        if (start && !restored) await show(await readFileAt(start));
      } catch (e) {
        await fail("Öffnen nicht möglich", e);
      } finally {
        busy.current = false;
      }
    })();
  }, [editor, ask, reset, fail, show]);

  // Tastenkürzel wie in Word
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const run = (fn: () => void) => {
        e.preventDefault();
        // Während eine Rückfrage offen ist, würde ein zweiter Ablauf sie verdrängen
        if (!questionRef.current) fn();
      };
      if (key === "s") run(() => void (e.shiftKey ? saveAs() : save()));
      else if (key === "p" && !e.shiftKey) run(() => void print());
      else if (key === "o" && !e.shiftKey) run(() => void openDocument());
      else if (key === "n" && !e.shiftKey) run(() => void newDocument());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, saveAs, openDocument, newDocument, print]);

  // Fenster schließen: bei ungespeicherten Änderungen nachfragen
  const confirmLeaveRef = useRef(confirmLeave);
  confirmLeaveRef.current = confirmLeave;
  useEffect(() => {
    if (!inTauri) {
      const warn = (e: BeforeUnloadEvent) => {
        if (current.current.dirty) e.preventDefault();
      };
      window.addEventListener("beforeunload", warn);
      return () => window.removeEventListener("beforeunload", warn);
    }
    const win = getCurrentWindow();
    const unlisten = win.onCloseRequested(async (event) => {
      if (!current.current.dirty) return;
      event.preventDefault();
      if (await confirmLeaveRef.current()) await win.destroy();
    });
    return () => void unlisten.then((off) => off());
  }, []);

  return { name, path, word, dirty, status, recent, question, answer, newDocument, openDocument, openRecent, confirmLeave, save, saveAs, exportWord, exportPdf, print, fail };
}
