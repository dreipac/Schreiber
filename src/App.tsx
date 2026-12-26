import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TitleBar } from "./components/layout/TitleBar";
import { Backstage } from "./components/backstage/Backstage";
import { Ribbon } from "./components/ribbon/Ribbon";
import { StatusBar } from "./components/statusbar/StatusBar";
import { ConfirmDialog } from "./components/ui/ConfirmDialog";
import { useDocumentFile } from "./document/useDocumentFile";
import { EditorSurface } from "./editor/EditorSurface";
import { DEFAULT_PAGE_SETUP, type PageSetup } from "./editor/page";
import { useDocumentEditor } from "./editor/useDocumentEditor";
import "./App.css";

/** Ist das Fenster maximiert? Dann gibt es keine runden Ecken und keinen Rand. */
function useMaximized() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const win = getCurrentWindow();
    const update = () => void win.isMaximized().then(setMaximized);
    update();
    const unlisten = win.onResized(update);
    return () => void unlisten.then((off) => off());
  }, []);
  return maximized;
}

export default function App() {
  const maximized = useMaximized();
  const [setup, setSetup] = useState<PageSetup>(DEFAULT_PAGE_SETUP);
  const [pages, setPages] = useState(1);
  // Fehler beim Einfügen (z. B. ein Bild, das sich nicht lesen lässt) zeigt dieselbe Meldung wie die Dateibefehle
  const reportError = useRef<(message: string) => void>(() => undefined);
  const editor = useDocumentEditor({ setup, onPages: setPages, onError: (message) => reportError.current(message) });
  const doc = useDocumentFile({ editor, setup, setSetup });
  reportError.current = (message) => void doc.fail("Bild einfügen", message);
  const [fileOpen, setFileOpen] = useState(false);
  const appRef = useRef<HTMLDivElement>(null);
  const closeFile = useCallback(() => setFileOpen(false), []);

  // Solange die Datei-Ansicht offen ist, bleibt der Rest für Tastatur und Maus unerreichbar
  useEffect(() => {
    const rest = Array.from(appRef.current?.children ?? []).filter((el) => !el.matches("header, .backstage"));
    rest.forEach((el) => el.toggleAttribute("inert", fileOpen));
    return () => rest.forEach((el) => el.removeAttribute("inert"));
  }, [fileOpen]);

  return (
    <div ref={appRef} className={`app${maximized ? " maximized" : ""}`}>
      <TitleBar title={doc.name} modified={doc.dirty} />
      <Ribbon editor={editor} setup={setup} onSetup={setSetup} onOpenFile={() => setFileOpen(true)} onError={(message) => reportError.current(message)} />
      <EditorSurface editor={editor} setup={setup} pages={pages} />
      <StatusBar editor={editor} setup={setup} pages={pages} message={doc.status} />
      {fileOpen && <Backstage doc={doc} setup={setup} pages={pages} onClose={closeFile} />}
      {doc.question && <ConfirmDialog title={doc.question.title} message={doc.question.message} choices={doc.question.choices} onChoose={doc.answer} />}
    </div>
  );
}
