import { useEditorState, type Editor } from "@tiptap/react";
import { Ruler } from "../components/ui/Ruler";
import { paraFormatOf, type ParaFormat } from "./extensions/ParagraphFormat";
import { twipsToPx, type PageSetup } from "./page";
import { styleIdOf, type DocStyles, type StyleId } from "./styles";

interface PageRulerProps {
  editor: Editor | null;
  setup: PageSetup;
  styles: DocStyles;
  zoom: number;
  /** Kopf- oder Fußzeile wird bearbeitet: dort gelten die Einzüge der Vorlagen nicht */
  editing: boolean;
}

/**
 * Das Lineal über den Seiten. Es steht genau über dem Papier, folgt dem Zoom und zeigt die Einzüge des Absatzes an der
 * Schreibmarke (seine eigenen oder die seiner Formatvorlage). Ändern kann man sie im Dialog der Vorlage.
 */
export function PageRuler({ editor, setup, styles, zoom, editing }: PageRulerProps) {
  const current = useEditorState({
    editor,
    selector: ({ editor }): { style: StyleId; own: ParaFormat } | null => {
      if (!editor) return null;
      const { $from } = editor.state.selection;
      // Nur Absätze direkt im Text: In Listen und Tabellen bestimmt die Liste oder die Spalte, wo der Text steht
      if ($from.depth !== 1 || !["paragraph", "heading"].includes($from.parent.type.name)) return null;
      return { style: styleIdOf($from.parent.type.name, $from.parent.attrs.level, $from.parent.attrs.paraStyle), own: paraFormatOf($from.parent.attrs) };
    },
  });
  const width = twipsToPx(setup.width) * zoom;
  return (
    <div className="ruler-bar" style={{ minWidth: width }}>
      <Ruler
        width={width}
        textLeft={twipsToPx(setup.marginLeft) * zoom}
        textWidth={twipsToPx(setup.width - setup.marginLeft - setup.marginRight) * zoom}
        pxPerCm={(96 / 2.54) * zoom}
        indents={current && !editing ? { ...styles[current.style], ...current.own } : null}
      />
    </div>
  );
}
