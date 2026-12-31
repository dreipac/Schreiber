import { useEffect, useMemo } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { collectFootnotes, findFootnote } from "./extensions/Footnote";
import { paginationKey } from "./extensions/Pagination";
import type { PageNote } from "./pagination/layout";
import { renderNote } from "./footnotes";
import { NoteCard } from "./NoteCard";
import type { DocStyles } from "./styles";
import { PAGE_GAP_PX, twipsToPx, type PageSetup } from "./page";

interface Props {
  editor: Editor | null;
  /** Der Editor für den Text der geöffneten Fußnote */
  noteEditor: Editor | null;
  setup: PageSetup;
  editing: string | null;
  styles: DocStyles;
  onEdit: (fid: string) => void;
  onExit: () => void;
  /** "Fertig" im Feld: zurück hinter die Zahl */
  onDone: () => void;
  onDelete: (fid: string) => void;
}

/**
 * Die Fußnoten am Fuß jeder Seite, über dem unteren Rand, und die Endnoten hinter dem Ende des Textes: je ein Trennstrich
 * und darunter die Texte. Welche Stücke wo stehen, rechnet der Seitenumbruch. Ein Klick öffnet eine Fußnote zum Schreiben (im
 * Feld bei ihrer Zahl, NoteCard.tsx), ein Doppelklick auf ihre Nummer springt zurück in den Text.
 */
export function FootnoteLayer({ editor, noteEditor, setup, editing, styles, onEdit, onExit, onDone, onDelete }: Props) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      const pagination = editor ? paginationKey.getState(editor.state) : null;
      return { doc: editor?.state.doc ?? null, notes: pagination?.notes ?? null, endnotes: pagination?.endnotes ?? null, labels: pagination?.labels ?? null, separator: pagination?.separator ?? 0 };
    },
    equalityFn: (a, b) => !!b && a.doc === b.doc && a.notes === b.notes && a.endnotes === b.endnotes && a.labels === b.labels && a.separator === b.separator,
  });

  const byId = useMemo(() => new Map(state?.doc ? collectFootnotes(state.doc).map((f) => [f.node.attrs.fid as string, f.node]) : []), [state?.doc]);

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

  /** Die Stücke unter einem Trennstrich */
  const items = (notes: PageNote[]) =>
    notes.map((note, i) => {
      const node = byId.get(note.id);
      if (!node) return null;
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
    <div className="pages-fn">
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
      {editing && noteEditor && byId.has(editing) && (
        <NoteCard key={editing} editor={editor} noteEditor={noteEditor} fid={editing} label={state.labels?.[editing] ?? String(byId.get(editing)!.attrs.n)} styles={styles} onDone={onDone} onDelete={() => onDelete(editing)} />
      )}
    </div>
  );
}
