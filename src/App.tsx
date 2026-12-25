import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TitleBar } from "./components/layout/TitleBar";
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

/**
 * Phase 0: Fenster, Titelleiste und eine leere A4-Seite in den Farben des Wissenszentrums.
 * Die Seite ist 210 × 297 mm; bei 96 dpi sind das 794 × 1123 px. In Phase 1 sitzt der Editor darin.
 */
export default function App() {
  const maximized = useMaximized();
  return (
    <div className={`app${maximized ? " maximized" : ""}`}>
      <TitleBar title="Unbenanntes Dokument" />
      <main className="workspace">
        {/* Papier bleibt in beiden Farbschemata hell, wie in Word */}
        <div className="sheet" data-editor-theme="light" />
      </main>
    </div>
  );
}
