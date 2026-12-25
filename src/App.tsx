import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TitleBar } from "./components/layout/TitleBar";
import { Ribbon } from "./components/ribbon/Ribbon";
import { StatusBar } from "./components/statusbar/StatusBar";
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
  const editor = useDocumentEditor({ setup, onPages: setPages });

  return (
    <div className={`app${maximized ? " maximized" : ""}`}>
      <TitleBar title="Unbenanntes Dokument" />
      <Ribbon editor={editor} setup={setup} onSetup={setSetup} />
      <EditorSurface editor={editor} setup={setup} pages={pages} />
      <StatusBar editor={editor} setup={setup} pages={pages} />
    </div>
  );
}
