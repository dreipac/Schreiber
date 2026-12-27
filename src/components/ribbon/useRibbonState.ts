import { useEditorState, type Editor } from "@tiptap/react";
import { cleanColor } from "../../editor/colors";
import { DEFAULT_FONT, DEFAULT_SIZE_PT, findFont } from "../../editor/fonts";
import { emphasisState } from "../../editor/extensions/TextFormat";
import { isNamedStyle, type StyleId } from "../../editor/styles";

export type Align = "left" | "center" | "right" | "justify";
export type ParagraphStyle = StyleId;

export interface RibbonState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  superscript: boolean;
  subscript: boolean;
  /** Farbe der Hervorhebung an der Schreibmarke (Hex); null: keine */
  highlight: string | null;
  bulletList: boolean;
  orderedList: boolean;
  align: Align;
  style: ParagraphStyle | null;
  family: string;
  size: number;
  /** Ausdrücklich gesetzte Textfarbe (Hex oder "auto"); null: die der Formatvorlage */
  color: string | null;
  canUndo: boolean;
  canRedo: boolean;
  canSink: boolean;
  canLift: boolean;
}

const INITIAL: RibbonState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  superscript: false,
  subscript: false,
  highlight: null,
  bulletList: false,
  orderedList: false,
  align: "left",
  style: "paragraph",
  family: DEFAULT_FONT,
  size: DEFAULT_SIZE_PT,
  color: null,
  canUndo: false,
  canRedo: false,
  canSink: false,
  canLift: false,
};

/** Schrift, Größe und Farbe an der Schreibmarke bzw. am Anfang der Auswahl */
function formatAtSelection(editor: Editor): { family: string; size: number; color: string | null } {
  const { state, view } = editor;
  const sel = state.selection;

  // Ausdrücklich gesetzte Formatierung hat Vorrang (auch eine, die noch nicht getippt wurde)
  let attrs: Record<string, unknown> | undefined;
  if (sel.empty) {
    attrs = (state.storedMarks ?? sel.$from.marks()).find((m) => m.type.name === "textStyle")?.attrs;
  } else {
    state.doc.nodesBetween(sel.from, sel.to, (node) => {
      if (attrs === undefined && node.isText) attrs = node.marks.find((m) => m.type.name === "textStyle")?.attrs ?? {};
      return attrs === undefined;
    });
  }

  // Sonst gilt die Schrift des Absatzes (Überschriften sind größer): aus der Darstellung lesen
  const pos = sel.$from.depth > 0 ? sel.$from.before(sel.$from.depth) : 0;
  const el = view.nodeDOM(pos);
  const cs = el instanceof HTMLElement ? getComputedStyle(el) : null;

  const family = findFont(attrs?.fontFamily as string | undefined)?.name ?? findFont(cs?.fontFamily)?.name ?? DEFAULT_FONT;
  const size =
    typeof attrs?.fontSize === "number" ? attrs.fontSize : cs ? Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2 : DEFAULT_SIZE_PT;
  return { family, size: Number.isFinite(size) ? size : DEFAULT_SIZE_PT, color: cleanColor(attrs?.color) };
}

/** Der Zustand des Menübands: aktualisiert sich bei jeder Änderung von Text oder Auswahl */
export function useRibbonState(editor: Editor | null): RibbonState {
  return useEditorState({
    editor,
    selector: ({ editor }): RibbonState => {
      if (!editor) return INITIAL;
      const style: ParagraphStyle | null = editor.isActive("heading", { level: 1 })
        ? "h1"
        : editor.isActive("heading", { level: 2 })
          ? "h2"
          : editor.isActive("heading", { level: 3 })
            ? "h3"
            : editor.isActive("paragraph")
              ? ((s) => (isNamedStyle(s) ? s : "paragraph"))(editor.getAttributes("paragraph").paraStyle)
              : null;
      const align = (["center", "right", "justify"] as const).find((a) => editor.isActive({ textAlign: a })) ?? "left";
      return {
        bold: emphasisState(editor, "bold").on,
        italic: emphasisState(editor, "italic").on,
        underline: editor.isActive("underline"),
        strike: editor.isActive("strike"),
        superscript: editor.isActive("superscript"),
        subscript: editor.isActive("subscript"),
        highlight: editor.isActive("highlight") ? cleanColor(editor.getAttributes("highlight").color) : null,
        bulletList: editor.isActive("bulletList"),
        orderedList: editor.isActive("orderedList"),
        align,
        style,
        ...formatAtSelection(editor),
        canUndo: editor.can().undo(),
        canRedo: editor.can().redo(),
        canSink: editor.can().sinkListItem("listItem"),
        canLift: editor.can().liftListItem("listItem"),
      };
    },
  }) ?? INITIAL;
}
