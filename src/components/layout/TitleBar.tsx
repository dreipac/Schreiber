import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Moon, Square, Sun, X } from "lucide-react";
import { useAppTheme } from "../../lib/appTheme";
import { Logo } from "../ui/Logo";
import "./TitleBar.css";

interface TitleBarProps {
  /** Name des geöffneten Dokuments, mittig in der Leiste */
  title?: string;
  /** Das Dokument hat ungespeicherte Änderungen */
  modified?: boolean;
}

// Im Browser (npm run dev) gibt es kein Tauri-Fenster; die Knöpfe tun dort nichts
const inTauri = "__TAURI_INTERNALS__" in window;
const win = () => (inTauri ? getCurrentWindow() : null);

export function TitleBar({ title, modified }: TitleBarProps) {
  const { theme, setTheme } = useAppTheme();
  const dark = theme === "dark";
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-brand" data-tauri-drag-region>
        <Logo size={20} className="brand-logo" />
        <span className="brand-name" data-tauri-drag-region>
          Schreiber
        </span>
      </div>

      {title && (
        <span className="titlebar-doc" data-tauri-drag-region>
          {title}
          {modified && (
            <span className="titlebar-modified" title="Ungespeicherte Änderungen" aria-label="Ungespeicherte Änderungen">
              {" ●"}
            </span>
          )}
        </span>
      )}

      <div className="titlebar-end">
        <button
          type="button"
          className="icon-btn titlebar-theme"
          aria-label={dark ? "Helles Farbschema" : "Dunkles Farbschema"}
          title={dark ? "Helles Farbschema" : "Dunkles Farbschema"}
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <div className="window-controls">
          <button type="button" className="window-control" aria-label="Minimieren" onClick={() => win()?.minimize()}>
            <Minus size={14} />
          </button>
          <button type="button" className="window-control" aria-label="Maximieren" onClick={() => win()?.toggleMaximize()}>
            <Square size={11} />
          </button>
          <button type="button" className="window-control close" aria-label="Schließen" onClick={() => win()?.close()}>
            <X size={15} />
          </button>
        </div>
      </div>
    </header>
  );
}
