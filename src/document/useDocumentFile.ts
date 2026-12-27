import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { EMPTY_DOCUMENT, loadDocument } from "../editor/loadDocument";
import { EMPTY_HEADER_FOOTER, type HeaderFooter } from "../editor/headerFooter";
import { DEFAULT_PAGE_SETUP, type PageSetup } from "../editor/page";
import { DEFAULT_STYLES, sameStyles, type DocStyles } from "../editor/styles";
import { askSavePath, decodeText, encodeText, inTauri, openFile, writeFileBytes, type FileKind } from "./files";
import { DocumentFormatError, FILE_EXTENSION, documentNameOf, parseDocument, serializeDocument } from "./format";

export const UNTITLED = "Unbenanntes Dokument";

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
}

const samePage = (a: PageSetup, b: PageSetup) =>
  a.width === b.width && a.height === b.height && a.marginTop === b.marginTop && a.marginRight === b.marginRight && a.marginBottom === b.marginBottom && a.marginLeft === b.marginLeft;

/** Pfad mit anderer Endung: "/a/Brief.schreiber" → "/a/Brief.docx"; ohne Endung wird sie angehängt */
function withExtension(path: string, ext: string): string {
  return path.replace(/\.(schreiber|docx)$/i, "") + `.${ext}`;
}

/**
 * Das geöffnete Dokument: Name, Pfad, ungespeicherte Änderungen, und die Befehle Neu, Öffnen, Speichern, Speichern unter
 * und Export als Word. Wer ungespeicherte Änderungen verwerfen würde, wird vorher gefragt.
 */
export function useDocumentFile({ editor, setup, setSetup, headerFooter, setHeaderFooter, styles, setStyles }: Options) {
  const [path, setPath] = useState<string | null>(null);
  const [name, setName] = useState(UNTITLED);
  /** Pfad der Word-Datei, aus der das Dokument stammt; nur als Vorschlag für Speichern unter (gespeichert wird nie in sie) */
  const [source, setSource] = useState<string | null>(null);
  const [docDirty, setDocDirty] = useState(false);
  const [savedSetup, setSavedSetup] = useState<PageSetup>(DEFAULT_PAGE_SETUP);
  const [savedStyles, setSavedStyles] = useState<DocStyles>(DEFAULT_STYLES);
  const [savedHf, setSavedHf] = useState<string>(() => JSON.stringify(EMPTY_HEADER_FOOTER));
  const [question, setQuestion] = useState<Question | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const busy = useRef(false);

  const hfJson = JSON.stringify(headerFooter);
  const dirty = docDirty || !samePage(setup, savedSetup) || hfJson !== savedHf || !sameStyles(styles, savedStyles);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const hfRef = useRef(headerFooter);
  hfRef.current = headerFooter;
  const stylesRef = useRef(styles);
  stylesRef.current = styles;

  // Jede Änderung am Text macht das Dokument "ungespeichert"
  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => setDocDirty(true);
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

  const writeDocument = useCallback(
    async (target: string): Promise<boolean> => {
      if (!editor) return false;
      try {
        const text = serializeDocument({ content: editor.getJSON(), page: setupRef.current, headerFooter: hfRef.current, styles: stylesRef.current });
        await writeFileBytes(target, encodeText(text));
      } catch (e) {
        await fail("Speichern nicht möglich", e);
        return false;
      }
      setPath(target);
      setSource(null);
      setName(documentNameOf(target));
      setDocDirty(false);
      setSavedSetup(setupRef.current);
      setSavedHf(JSON.stringify(hfRef.current));
      setSavedStyles(stylesRef.current);
      notify(`Gespeichert: ${documentNameOf(target)}`);
      return true;
    },
    [editor, fail, notify],
  );

  const saveAs = useCallback(async (): Promise<boolean> => {
    const suggestion = withExtension(path ?? source ?? name, FILE_EXTENSION);
    const target = await askSavePath(suggestion, "document");
    return target ? writeDocument(target) : false;
  }, [path, source, name, writeDocument]);

  const save = useCallback(async (): Promise<boolean> => (path && inTauri ? writeDocument(path) : saveAs()), [path, saveAs, writeDocument]);

  /** Darf das aktuelle Dokument verlassen werden? Fragt nach, wenn es ungespeicherte Änderungen hat. */
  const confirmLeave = useCallback(async (): Promise<boolean> => {
    if (!dirtyRef.current) return true;
    const choice = await ask({
      title: "Änderungen speichern?",
      message: `„${name}“ hat Änderungen, die noch nicht gespeichert sind.`,
      choices: [
        { id: "save", label: "Speichern", primary: true },
        { id: "discard", label: "Nicht speichern" },
        { id: "cancel", label: "Abbrechen" },
      ],
    });
    if (choice === "save") return save();
    return choice === "discard";
  }, [ask, name, save]);

  const reset = useCallback(
    (nextPath: string | null, nextName: string, nextSetup: PageSetup, nextHf: HeaderFooter, nextStyles: DocStyles, nextSource: string | null = null) => {
      setPath(nextPath);
      setSource(nextSource);
      setName(nextName);
      setSetup(nextSetup);
      setSavedSetup(nextSetup);
      setHeaderFooter(nextHf);
      setSavedHf(JSON.stringify(nextHf));
      setStyles(nextStyles);
      setSavedStyles(nextStyles);
      setDocDirty(false);
    },
    [setSetup, setHeaderFooter, setStyles],
  );

  const newDocument = useCallback(async () => {
    if (!editor || busy.current) return;
    busy.current = true;
    try {
      if (!(await confirmLeave())) return;
      loadDocument(editor, EMPTY_DOCUMENT);
      reset(null, UNTITLED, DEFAULT_PAGE_SETUP, EMPTY_HEADER_FOOTER, DEFAULT_STYLES);
      editor.commands.focus("start");
    } finally {
      busy.current = false;
    }
  }, [editor, confirmLeave, reset]);

  const openDocument = useCallback(
    async (only?: FileKind) => {
      if (!editor || busy.current) return;
      busy.current = true;
      try {
        if (!(await confirmLeave())) return;
        let opened;
        try {
          opened = await openFile(only ? [only] : ["document", "word"]);
        } catch (e) {
          await fail("Öffnen nicht möglich", e);
          return;
        }
        if (!opened) return;

        // Word-Datei: Endung .docx, oder ein ZIP ("PK") ohne bekannte Endung
        const isWord = /\.docx$/i.test(opened.path) || (!/\.schreiber$/i.test(opened.path) && opened.bytes[0] === 0x50 && opened.bytes[1] === 0x4b);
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
          // Das Dokument ist neu und noch nicht als Schreiber-Datei gespeichert: die Word-Datei bleibt unangetastet
          reset(null, documentNameOf(opened.path), imported.page, imported.headerFooter, imported.styles, opened.path);
          setDocDirty(true);
          editor.commands.focus("start");
          notify(`Word-Dokument geöffnet: ${documentNameOf(opened.path)}`);
          if (imported.warnings.length) {
            await ask({
              title: "Nicht alles wurde übernommen",
              message: `Das Word-Dokument enthält Dinge, die Schreiber noch nicht kennt:\n\n${imported.warnings.map((w) => `• ${w}`).join("\n")}\n\nDie Word-Datei selbst bleibt unverändert. Gespeichert wird als neues Schreiber-Dokument.`,
              choices: [{ id: "ok", label: "OK", primary: true }],
            });
          }
          return;
        }

        try {
          const data = parseDocument(decodeText(opened.bytes));
          loadDocument(editor, data.content);
          reset(opened.path, documentNameOf(opened.path), data.page, data.headerFooter, data.styles);
          editor.commands.focus("start");
        } catch (e) {
          await fail("Die Datei lässt sich nicht öffnen", e instanceof DocumentFormatError ? e : new Error("Der Inhalt der Datei passt nicht zum Aufbau von Schreiber-Dokumenten."));
        }
      } finally {
        busy.current = false;
      }
    },
    [editor, confirmLeave, fail, reset, ask, notify],
  );

  const exportWord = useCallback(async () => {
    if (!editor || busy.current) return;
    busy.current = true;
    try {
      const target = await askSavePath(withExtension(path ?? source ?? name, "docx"), "word");
      if (!target) return;
      notify("Word-Datei wird erstellt …");
      try {
        const { buildDocx } = await import("../export/docx");
        const bytes = await buildDocx(editor.getJSON(), setupRef.current, { title: name, headerFooter: hfRef.current, styles: stylesRef.current });
        await writeFileBytes(target, bytes);
      } catch (e) {
        setStatus(null);
        await fail("Export nicht möglich", e);
        return;
      }
      notify(`Als Word exportiert: ${documentNameOf(target)}.docx`);
    } finally {
      busy.current = false;
    }
  }, [editor, path, source, name, notify, fail]);

  // Tastenkürzel wie in Word
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (key === "s") run(() => void (e.shiftKey ? saveAs() : save()));
      else if (key === "o" && !e.shiftKey) run(() => void openDocument());
      else if (key === "n" && !e.shiftKey) run(() => void newDocument());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, saveAs, openDocument, newDocument]);

  // Fenster schließen: bei ungespeicherten Änderungen nachfragen
  const confirmLeaveRef = useRef(confirmLeave);
  confirmLeaveRef.current = confirmLeave;
  useEffect(() => {
    if (!inTauri) {
      const warn = (e: BeforeUnloadEvent) => {
        if (dirtyRef.current) e.preventDefault();
      };
      window.addEventListener("beforeunload", warn);
      return () => window.removeEventListener("beforeunload", warn);
    }
    const win = getCurrentWindow();
    const unlisten = win.onCloseRequested(async (event) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      if (await confirmLeaveRef.current()) await win.destroy();
    });
    return () => void unlisten.then((off) => off());
  }, []);

  return { name, path, dirty, status, question, answer, newDocument, openDocument, save, saveAs, exportWord, fail };
}
