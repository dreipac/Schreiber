import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Moon, Search, Square, Sun, X } from "lucide-react";
import { useAppTheme } from "../../lib/appTheme";
import { Logo } from "../ui/Logo";
import "./TitleBar.css";

interface TitleBarProps {
  /** Name des geöffneten Dokuments, mittig in der Leiste */
  title?: string;
  /** Stand des Dokuments neben dem Namen, z. B. "Gespeichert" */
  state?: string;
}

// Im Browser (npm run dev) gibt es kein Tauri-Fenster; die Knöpfe tun dort nichts
const inTauri = "__TAURI_INTERNALS__" in window;
const win = () => (inTauri ? getCurrentWindow() : null);

export function TitleBar({ title, state }: TitleBarProps) {
  const { theme, setTheme } = useAppTheme();
  const dark = theme === "dark";
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-brand" data-tauri-drag-region>
        <Logo size={20} className="brand-logo" />
        <span className="titlebar-doc" data-tauri-drag-region>
          {title || "Schreiber"}
        </span>
        {state && (
          <span className="titlebar-state" data-tauri-drag-region>
            {state}
          </span>
        )}
      </div>

      {/* Wie im Wissenszentrum: Suche und Befehle in der Mitte. Noch ohne Funktion. */}
      <button type="button" className="titlebar-search" aria-label="Suchen oder Befehl eingeben" title="Folgt in einer späteren Phase">
        <Search size={15} />
        <span>Suchen oder Befehl eingeben …</span>
        <span className="kbd">Strg K</span>
      </button>

      <div className="titlebar-end">
        <button
          type="button"
          className="icon-btn titlebar-theme"
          aria-label={dark ? "Helles Farbschema" : "Dunkles Farbschema"}
          title={dark ? "Helles Farbschema" : "Dunkles Farbschema"}
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <div className="window-controls">
          <button type="button" className="window-control" aria-label="Minimieren" onClick={() => win()?.minimize()}>
            <Minus size={16} />
          </button>
          <button type="button" className="window-control" aria-label="Maximieren" onClick={() => win()?.toggleMaximize()}>
            <Square size={13} />
          </button>
          <button type="button" className="window-control close" aria-label="Schließen" onClick={() => win()?.close()}>
            <X size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
