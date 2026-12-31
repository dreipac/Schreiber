import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, type Editor } from "@tiptap/react";
import { findFootnote } from "./extensions/Footnote";
import { styleCssVars, type DocStyles } from "./styles";
import "./NoteCard.css";

interface Props {
  editor: Editor;
  noteEditor: Editor;
  fid: string;
  /** Die Nummer bzw. das Zeichen der Fußnote, wie im Text */
  label: string;
  styles: DocStyles;
  onDone: () => void;
  onDelete: () => void;
}

interface Place {
  /** Lage des Feldes und des Pfeils, und die Markierung der Zahl im Text; alles in CSS-px der Oberfläche */
  left: number;
  top: number;
  arrow: number;
  above: boolean;
  ref: { left: number; top: number; width: number; height: number };
  /** Ob die Zahl gerade auf der Arbeitsfläche zu sehen ist */
  visible: boolean;
}

/** Rollt nur die Arbeitsfläche so weit, dass `el` zu sehen ist, mit Platz für das Feld darunter */
function reveal(el: Element) {
  const surface = el.closest(".workspace");
  if (!surface) return;
  const inner = el.getBoundingClientRect();
  const outer = surface.getBoundingClientRect();
  if (inner.bottom > outer.bottom - 200 || inner.top < outer.top + 40) surface.scrollTop += inner.top - (outer.top + outer.height / 3);
}

/**
 * Das Feld zum Schreiben einer Fuß- oder Endnote: es steht bei ihrer Zahl im Text, so bleibt der Satz zu sehen. Unten auf
 * der Seite erscheint derselbe Text gleichzeitig. Enter, Esc oder "Fertig" führen hinter die Zahl zurück.
 */
export function NoteCard({ editor, noteEditor, fid, label, styles, onDone, onDelete }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const found = findFootnote(editor.state.doc, fid);
  const name = found?.node.attrs.end ? "Endnote" : "Fußnote";

  /** Die Zahl im Text */
  const reference = () => {
    const at = findFootnote(editor.state.doc, fid);
    const dom = at ? editor.view.nodeDOM(at.pos) : null;
    return at && dom instanceof HTMLElement ? { pos: at.pos, dom } : null;
  };

  useEffect(() => {
    const ref = reference();
    if (ref) reveal(ref.dom);
    // Erst im nächsten Bild: dann hat der kleine Editor den Text dieser Fußnote
    const frame = requestAnimationFrame(() => noteEditor.commands.focus("end", { scrollIntoView: false }));
    return () => cancelAnimationFrame(frame);
  }, [noteEditor, fid]);

  // Die Zahl wandert mit Rollen, Zoom und Umbruch: die Lage wird in jedem Bild neu gelesen
  useLayoutEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = requestAnimationFrame(measure);
      const ref = reference();
      const box = card.current;
      if (!ref || !box) return;
      const zoom = parseFloat(document.documentElement.style.zoom) || 1;
      const rect = ref.dom.getBoundingClientRect();
      const line = editor.view.coordsAtPos(ref.pos + 1);
      const surface = ref.dom.closest(".workspace")?.getBoundingClientRect();
      const width = box.offsetWidth * zoom;
      const height = box.offsetHeight * zoom;
      const middle = rect.left + rect.width / 2;
      const left = Math.max(12, Math.min(middle - 70, window.innerWidth - width - 12));
      const above = line.bottom + 12 + height > window.innerHeight && line.top - 12 - height > 0;
      const top = above ? line.top - 10 - height : line.bottom + 10;
      const next: Place = {
        left: left / zoom,
        top: top / zoom,
        arrow: (middle - left) / zoom,
        above,
        ref: { left: (rect.left - 2) / zoom, top: line.top / zoom, width: (rect.width + 4) / zoom, height: (line.bottom - line.top) / zoom },
        visible: !surface || (line.bottom > surface.top && line.top < surface.bottom),
      };
      setPlace((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [editor, fid]);

  if (!found) return null;
  const hidden = !place?.visible;

  return createPortal(
    <>
      {place && !hidden && <div className="note-mark" style={place.ref} aria-hidden="true" />}
      <div
        ref={card}
        className={`note-pop${place?.above ? " above" : ""}`}
        role="dialog"
        aria-label={`${name} ${label}`}
        // Nicht "visibility": der Fokus und damit das Tippen blieben sonst nicht im Feld
        style={{ left: place?.left ?? 0, top: place?.top ?? 0, ...(hidden ? { opacity: 0, pointerEvents: "none" } : {}) }}
        // Das Feld gehört nicht zur Seite darunter (React reicht Ereignisse sonst dorthin weiter)
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <span className="note-arrow" style={{ left: place?.arrow ?? 0 }} aria-hidden="true" />
        <div className="note-head">
          <strong>
            {name} {label}
          </strong>
          <button type="button" className="note-delete" onMouseDown={(e) => e.preventDefault()} onClick={onDelete}>
            Löschen
          </button>
          <button type="button" className="note-done" onMouseDown={(e) => e.preventDefault()} onClick={onDone}>
            Fertig
          </button>
        </div>
        <div className="note-field" style={styleCssVars(styles)}>
          <EditorContent editor={noteEditor} />
        </div>
      </div>
    </>,
    document.body,
  );
}
