import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Ruler, TabGlyph } from "../components/ui/Ruler";
import { paraFormatOf, type ParaFormat } from "./extensions/ParagraphFormat";
import { twipsToPx, type PageSetup } from "./page";
import { styleIdOf, type DocStyles, type StyleId } from "./styles";
import { TAB_KINDS, TAB_LABELS, cleanTabStops, type TabKind, type TabStop } from "./tabs";

interface PageRulerProps {
  editor: Editor | null;
  setup: PageSetup;
  styles: DocStyles;
  zoom: number;
  /** Kopf- oder Fußzeile wird bearbeitet: dort gelten die Einzüge der Vorlagen nicht */
  editing: boolean;
  /** Öffnet den Dialog für Tabstopps */
  onTabDialog: () => void;
}

/**
 * Das Lineal über den Seiten. Es steht genau über dem Papier, folgt dem Zoom und zeigt die Einzüge des Absatzes an der
 * Schreibmarke (seine eigenen oder die seiner Formatvorlage). Ändern kann man sie im Dialog der Vorlage. Die Tabstopps des
 * Absatzes lassen sich auf dem Lineal setzen, ziehen und löschen; links davon wählt ein Knopf ihre Art (wie in Word).
 */
export function PageRuler({ editor, setup, styles, zoom, editing, onTabDialog }: PageRulerProps) {
  const [kind, setKind] = useState<TabKind>("left");
  const current = useEditorState({
    editor,
    selector: ({ editor }): { style: StyleId; own: ParaFormat; tabs: TabStop[] } | null => {
      if (!editor) return null;
      const { $from } = editor.state.selection;
      // Nur Absätze direkt im Text: In Listen und Tabellen bestimmt die Liste oder die Spalte, wo der Text steht
      if ($from.depth !== 1 || !["paragraph", "heading"].includes($from.parent.type.name)) return null;
      return { style: styleIdOf($from.parent.type.name, $from.parent.attrs.level, $from.parent.attrs.paraStyle), own: paraFormatOf($from.parent.attrs), tabs: cleanTabStops($from.parent.attrs.tabStops) ?? [] };
    },
  });
  const width = twipsToPx(setup.width) * zoom;
  const active = current && !editing && editor;
  return (
    <div className="ruler-bar" style={{ minWidth: width }}>
      {active && (
        <button
          type="button"
          className="ruler-kind"
          title={`Art des Tabstopps beim Klick auf das Lineal: ${TAB_LABELS[kind]} (Klicken zum Wechseln)`}
          aria-label={`Tabstopp-Art: ${TAB_LABELS[kind]}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setKind(TAB_KINDS[(TAB_KINDS.indexOf(kind) + 1) % TAB_KINDS.length])}
        >
          <TabGlyph kind={kind} size={14} />
        </button>
      )}
      <Ruler
        width={width}
        textLeft={twipsToPx(setup.marginLeft) * zoom}
        textWidth={twipsToPx(setup.width - setup.marginLeft - setup.marginRight) * zoom}
        pxPerCm={(96 / 2.54) * zoom}
        indents={current && !editing ? { ...styles[current.style], ...current.own } : null}
        tabs={active ? { stops: current.tabs, kind, onChange: (change) => editor.commands.changeTabStops(change), onDialog: onTabDialog } : null}
      />
    </div>
  );
}
