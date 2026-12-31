import { useState } from "react";
import { Pencil } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { DEFAULT_NOTES, formatNote } from "../../editor/notes";
import { DEFAULT_STYLES, sameStyle, withStyle, type DocStyles } from "../../editor/styles";
import { StyleContextMenu } from "../ribbon/StyleContextMenu";
import { StyleDialog } from "../ribbon/StyleDialog";
import { sampleStyle } from "../ribbon/StyleGallery";
import { applyNoteStyles, type NoteNumberingSetting } from "./NoteStyleParts";

type Kind = "footnote" | "endnote";

const KINDS = [
  { id: "footnote", part: "foot", label: "Fußnote", title: "Fußnote einfügen: steht unten auf derselben Seite (Strg+Alt+F)" },
  { id: "endnote", part: "end", label: "Endnote", title: "Endnote einfügen: steht am Ende des Dokuments (Strg+Alt+D)" },
] as const;

interface Props {
  editor: Editor | null;
  /** Die Art der Note, an der gerade geschrieben wird */
  writing: Kind | null;
  styles: DocStyles;
  onStyles: (styles: DocStyles) => void;
  numbering: NoteNumberingSetting;
}

/**
 * Fußnote und Endnote nebeneinander wie die Formatvorlagen: jede Kachel zeigt ihre erste Zahl und ihre Schrift. Ein Klick
 * fügt ein, der Stift ändert beide, ein Rechtsklick ändert oder setzt eine zurück.
 */
export function NoteGallery({ editor, writing, styles, onStyles, numbering }: Props) {
  const [menu, setMenu] = useState<{ id: Kind; x: number; y: number } | null>(null);
  const [editing, setEditing] = useState<Kind | null>(null);
  const close = () => {
    setEditing(null);
    editor?.commands.focus(null, { scrollIntoView: false });
  };
  const partOf = (id: Kind) => (id === "footnote" ? "foot" : "end");
  const changed = (id: Kind) => {
    const part = partOf(id);
    const a = numbering.value[part];
    const b = DEFAULT_NOTES[part];
    return !sameStyle(styles[id], DEFAULT_STYLES[id]) || a.format !== b.format || a.start !== b.start || a.restartEachPage !== b.restartEachPage;
  };
  const reset = (id: Kind) => {
    const part = partOf(id);
    if (!sameStyle(styles[id], DEFAULT_STYLES[id])) onStyles(withStyle(styles, id, DEFAULT_STYLES[id]));
    numbering.onChange({ ...numbering.value, [part]: DEFAULT_NOTES[part] });
    editor?.commands.focus(null, { scrollIntoView: false });
  };

  return (
    <div className="rb-styles rb-notes">
      <div role="group" aria-label="Fußnote oder Endnote einfügen">
        {KINDS.map(({ id, part, label, title }) => (
          <button
            key={id}
            type="button"
            className={`rb-style${writing === id ? " active" : ""}`}
            title={`${title} · Rechtsklick zum Ändern`}
            disabled={!editor}
            onMouseDown={(e) => e.preventDefault()}
            // Ohne focus(): Die Schreibmarke gehört danach in den Text der Note
            onClick={() => (id === "footnote" ? editor?.commands.insertFootnote() : editor?.commands.insertEndnote())}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ id, x: e.clientX, y: e.clientY });
            }}
          >
            <span className="rb-style-sample" style={sampleStyle(id, styles[id])}>
              <sup className="rb-note-num">{formatNote(numbering.value[part].start, numbering.value[part].format)}</sup> {label}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="rb-style-edit"
        aria-label="Fuß- und Endnoten ändern"
        title="Zahlenformat und Schrift ändern"
        disabled={!editor}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setEditing(writing ?? "footnote")}
      >
        <Pencil size={16} strokeWidth={1.75} />
        <span>Ändern</span>
      </button>

      {menu && <StyleContextMenu x={menu.x} y={menu.y} canReset={changed(menu.id)} onEdit={() => setEditing(menu.id)} onReset={() => reset(menu.id)} onClose={() => setMenu(null)} />}

      {editing && (
        <StyleDialog
          id={editing}
          styles={styles}
          onApply={close}
          onCancel={close}
          notes={{
            value: numbering.value,
            onApply: (next, counting) => {
              applyNoteStyles(styles, next, onStyles);
              numbering.onChange(counting);
              close();
            },
          }}
        />
      )}
    </div>
  );
}
