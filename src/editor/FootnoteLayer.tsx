import { useEffect, useMemo, useRef } from "react";
import { EditorContent, useEditorState, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { collectFootnotes, findFootnote } from "./extensions/Footnote";
import { paginationKey } from "./extensions/Pagination";
import type { PageNote } from "./pagination/layout";
import { renderNote } from "./footnotes";
import { PAGE_GAP_PX, twipsToPx, type PageSetup } from "./page";

/** Rollt nur die Arbeitsfläche so weit, dass `el` zu sehen ist (scrollIntoView verschöbe auch das Fenster) */
function reveal(el: Element) {
  const surface = el.closest(".workspace");
  if (!surface) return;
  const inner = el.getBoundingClientRect();
  const outer = surface.getBoundingClientRect();
  if (inner.bottom > outer.bottom) surface.scrollTop += inner.bottom - outer.bottom + 24;
  else if (inner.top < outer.top) surface.scrollTop -= outer.top - inner.top + 24;
}

interface Props {
  editor: Editor | null;
  /** Der Editor für den Text der geöffneten Fußnote */
  noteEditor: Editor | null;
  setup: PageSetup;
  editing: string | null;
  onEdit: (fid: string) => void;
  onExit: () => void;
}

/**
 * Die Fußnoten am Fuß jeder Seite, über dem unteren Rand, und die Endnoten hinter dem Ende des Textes: je ein Trennstrich
 * und darunter die Texte. Welche Stücke wo stehen, rechnet der Seitenumbruch. Ein Klick öffnet eine Fußnote zum Schreiben, ein Doppelklick auf ihre Nummer
 * springt zurück in den Text.
 */
export function FootnoteLayer({ editor, noteEditor, setup, editing, onEdit, onExit }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      const pagination = editor ? paginationKey.getState(editor.state) : null;
      return { doc: editor?.state.doc ?? null, notes: pagination?.notes ?? null, endnotes: pagination?.endnotes ?? null, labels: pagination?.labels ?? null, separator: pagination?.separator ?? 0 };
    },
    equalityFn: (a, b) => !!b && a.doc === b.doc && a.notes === b.notes && a.endnotes === b.endnotes && a.labels === b.labels && a.separator === b.separator,
  });

  const byId = useMemo(() => new Map(state?.doc ? collectFootnotes(state.doc).map((f) => [f.node.attrs.fid as string, f.node]) : []), [state?.doc]);

  // Sobald der Editor der geöffneten Fußnote steht (nach dem nächsten Umbruch), bekommt er die Schreibmarke
  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (!editing) focused.current = null;
    else if (noteEditor && focused.current !== editing && root.current?.querySelector(".fn-open .ProseMirror")) {
      focused.current = editing;
      noteEditor.commands.focus("end", { scrollIntoView: false });
      reveal(root.current.querySelector(".fn-open")!);
    }
  });

  // Ändert sich die Beschriftung der geöffneten Fußnote (andere Zählweise, andere Seite), zeichnet ihr Editor sie neu
  const openLabel = editing ? state?.labels?.[editing] : undefined;
  useEffect(() => {
    if (noteEditor && openLabel !== undefined) noteEditor.view.dispatch(noteEditor.state.tr);
  }, [noteEditor, openLabel]);

  if (!editor || !state?.notes) return null;

  /** Zurück zur Nummer im Text */
  const toReference = (fid: string) => {
    const found = findFootnote(editor.state.doc, fid);
    if (!found) return;
    onExit();
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, found.pos + 1)).scrollIntoView());
    editor.view.focus();
  };

  const onNumber = (target: EventTarget) => !!(target as Element).closest(".fn-num");

  const pageH = twipsToPx(setup.height);
  const stride = pageH + PAGE_GAP_PX;
  const style = { left: twipsToPx(setup.marginLeft), width: twipsToPx(setup.width - setup.marginLeft - setup.marginRight) };
  let opened = false;

  /** Die Stücke unter einem Trennstrich */
  const items = (notes: PageNote[]) =>
    notes.map((note, i) => {
      const node = byId.get(note.id);
      if (!node) return null;
      // Die geöffnete Fußnote steht ganz an ihrer ersten Stelle, damit man an ihr schreiben kann
      const open = editing === note.id && !opened && !!noteEditor;
      if (open) opened = true;
      else if (editing === note.id) return null;
      if (open) {
        return (
          <div key={`${note.id}-${i}`} className="fn-item fn-open" onDoubleClick={(e) => onNumber(e.target) && toReference(note.id)}>
            <EditorContent editor={noteEditor} />
          </div>
        );
      }
      return (
        <div
          key={`${note.id}-${i}`}
          className="fn-item"
          style={{ height: note.height }}
          // Ein Klick auf die Nummer öffnet nicht: sonst käme der Doppelklick auf ihr nie an
          onClick={(e) => !onNumber(e.target) && onEdit(note.id)}
          onDoubleClick={(e) => onNumber(e.target) && toReference(note.id)}
        >
          <div style={{ marginTop: -note.top }} dangerouslySetInnerHTML={{ __html: renderNote(editor.schema, node, state.labels?.[note.id] ?? String(node.attrs.n)).outerHTML }} />
        </div>
      );
    });

  /** Läuft ein Text von der vorigen Seite weiter, geht der Strich über die ganze Breite, wie in Word */
  const separator = (continued: boolean) => <div className={`fn-sep${continued ? " continued" : ""}`} style={{ height: state.separator }} />;
  const textTop = (page: number) => page * stride + twipsToPx(setup.marginTop);

  return (
    <div ref={root} className="pages-fn">
      {state.notes.map((notes, page) => {
        if (!notes.some((n) => byId.has(n.id))) return null;
        return (
          <div key={page} className="fn-page" style={{ ...style, top: textTop(page), height: pageH - twipsToPx(setup.marginTop) - twipsToPx(setup.marginBottom) }}>
            {separator(notes[0].top > 0)}
            {items(notes)}
          </div>
        );
      })}
      {state.endnotes?.map((end, page) => {
        if (!end?.notes.some((n) => byId.has(n.id))) return null;
        return (
          <div key={`end-${page}`} className="fn-page" style={{ ...style, top: textTop(page) + end.top }}>
            {separator(end.continued)}
            {items(end.notes)}
          </div>
        );
      })}
    </div>
  );
}
