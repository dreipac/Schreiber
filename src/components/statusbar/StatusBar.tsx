import { Minus, PanelLeft, Plus } from "lucide-react";
import { useEditorState, type Editor } from "@tiptap/react";
import { MAX_ZOOM, MIN_ZOOM, PAGE_GAP_PX, layoutScale, twipsToPx, type PageSetup } from "../../editor/page";
import { useUpdater } from "../../lib/updater";
import "./StatusBar.css";

interface StatusBarProps {
  editor: Editor | null;
  setup: PageSetup;
  pages: number;
  /** Kurze Rückmeldung, z. B. "Gespeichert" */
  message?: string | null;
  /** Ist die Gliederung links offen? Der Knopf links in der Leiste schaltet sie */
  outlineOpen: boolean;
  onToggleOutline: () => void;
  /** Die Seitenübersicht; die Seitenzahl in der Leiste schaltet sie */
  overviewOpen: boolean;
  onToggleOverview: () => void;
  /** Zoom der Ansicht (1 = 100 %) */
  zoom: number;
  onZoom: (zoom: number) => void;
  /** Öffnet die Updates in den Optionen (der Hinweis „Version … verfügbar“ in der Leiste) */
  onUpdate: () => void;
}

interface Stats {
  page: number;
  words: number;
}

/** Zählt Wörter wie Word: durch Leerraum getrennte Zeichenfolgen */
function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Auf welcher Seite steht die Schreibmarke? Aus ihrer Höhe in der Fläche und der Höhe einer Seite samt Lücke. */
function pageOfCaret(editor: Editor, setup: PageSetup, pages: number): number {
  try {
    const stride = twipsToPx(setup.height) + PAGE_GAP_PX;
    const caret = editor.view.coordsAtPos(editor.state.selection.head);
    const y = ((caret.top + caret.bottom) / 2 - editor.view.dom.getBoundingClientRect().top) / layoutScale(editor.view.dom);
    return Math.min(pages, Math.max(1, Math.floor(y / stride) + 1));
  } catch {
    return 1;
  }
}

/** Die Leiste unten: Gliederung ein/aus, Seite x von y, Wörter, Zoom */
export function StatusBar({ editor, setup, pages, message, outlineOpen, onToggleOutline, overviewOpen, onToggleOverview, zoom, onZoom, onUpdate }: StatusBarProps) {
  const update = useUpdater();
  const stats = useEditorState({
    editor,
    selector: ({ editor }): Stats => {
      if (!editor) return { page: 1, words: 0 };
      return {
        page: pageOfCaret(editor, setup, pages),
        words: countWords(editor.state.doc.textBetween(0, editor.state.doc.content.size, " ", " ")),
      };
    },
  }) ?? { page: 1, words: 0 };

  return (
    <footer className="statusbar">
      <button type="button" className={`statusbar-toggle${outlineOpen ? " active" : ""}`} aria-label="Gliederung" aria-pressed={outlineOpen} title={outlineOpen ? "Gliederung ausblenden" : "Gliederung anzeigen"} onClick={onToggleOutline}>
        <PanelLeft size={16} strokeWidth={1.75} />
      </button>
      <button type="button" className={`statusbar-pages${overviewOpen ? " active" : ""}`} aria-pressed={overviewOpen} title={overviewOpen ? "Seitenübersicht schließen" : "Seitenübersicht öffnen"} onClick={onToggleOverview}>
        Seite {stats.page} von {pages}
      </button>
      <span>{stats.words === 1 ? "1 Wort" : `${stats.words} Wörter`}</span>
      {message && (
        <span className="statusbar-message" role="status">
          {message}
        </span>
      )}
      {update.state.kind === "available" && (
        <button type="button" className="statusbar-update" title="Zu den Updates in den Optionen" onClick={onUpdate}>
          Version {update.state.version} verfügbar
        </button>
      )}
      <div className="zoom-control" role="group" aria-label="Zoom">
        <button type="button" className="statusbar-toggle" aria-label="Verkleinern" title="Verkleinern" disabled={zoom <= MIN_ZOOM} onClick={() => onZoom(zoom - 0.1)}>
          <Minus size={15} />
        </button>
        <input className="zoom-slider" type="range" min={MIN_ZOOM * 100} max={MAX_ZOOM * 100} step={5} value={Math.round(zoom * 100)} aria-label="Zoom" onChange={(e) => onZoom(Number(e.target.value) / 100)} />
        <button type="button" className="statusbar-toggle" aria-label="Vergrößern" title="Vergrößern" disabled={zoom >= MAX_ZOOM} onClick={() => onZoom(zoom + 0.1)}>
          <Plus size={15} />
        </button>
        <button type="button" className="zoom-value" title="Auf 100 % zurücksetzen" onClick={() => onZoom(1)}>
          {Math.round(zoom * 100)} %
        </button>
      </div>
    </footer>
  );
}
