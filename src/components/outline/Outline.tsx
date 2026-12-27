import { useCallback } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { collectHeadings } from "../../editor/extensions/TableOfContents";
import type { DocStyles } from "../../editor/styles";
import "./Outline.css";

interface OutlineProps {
  editor: Editor | null;
  styles: DocStyles;
}

interface Item {
  level: number;
  label: string | null;
  text: string;
  pos: number;
}

interface State {
  items: Item[];
  /** Index der Überschrift, in der oder nach der die Schreibmarke steht */
  current: number;
}

/**
 * Die Gliederung links neben dem Dokument (in Word der "Navigationsbereich"): alle Überschriften mit ihren Nummern, die
 * Überschrift an der Schreibmarke hervorgehoben. Ein Klick springt an die Stelle.
 */
export function Outline({ editor, styles }: OutlineProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor }): State => {
      if (!editor) return { items: [], current: -1 };
      const items = collectHeadings(editor.state.doc, styles).map((h) => ({ level: h.level, label: h.label, text: h.text, pos: h.pos }));
      const head = editor.state.selection.head;
      let current = -1;
      items.forEach((h, i) => {
        if (h.pos <= head) current = i;
      });
      return { items, current };
    },
  }) ?? { items: [], current: -1 };

  const jump = useCallback(
    (pos: number) => {
      if (!editor) return;
      editor.chain().focus().setTextSelection(pos + 1).run();
      // Die Überschrift an den oberen Rand der Fläche rücken, knapp unter das Lineal; die Fläche ist der Behälter mit der Bildlaufleiste
      const surface = editor.view.dom.closest<HTMLElement>(".workspace");
      if (!surface) return;
      const caret = editor.view.coordsAtPos(pos + 1);
      surface.scrollTo({ top: surface.scrollTop + caret.top - surface.getBoundingClientRect().top - 56, behavior: "smooth" });
    },
    [editor],
  );

  return (
    <nav className="outline" aria-label="Gliederung">
      <h2 className="outline-title">Gliederung</h2>
      {state.items.length === 0 ? (
        <p className="outline-empty">Noch keine Überschriften. Formatiere eine Zeile als Überschrift, dann erscheint sie hier.</p>
      ) : (
        <ul className="outline-list">
          {state.items.map((h, i) => (
            <li key={i}>
              <button type="button" className={`outline-item level-${h.level}${i === state.current ? " current" : ""}`} onClick={() => jump(h.pos)} title={h.text}>
                {h.label && <span className="outline-num">{h.label}</span>}
                <span className="outline-text">{h.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
