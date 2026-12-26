import { useEffect, useRef } from "react";
import { useEditor, type Editor, type JSONContent } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { TextFormat } from "./extensions/TextFormat";
import { ParagraphMark } from "./extensions/ParagraphMark";
import { editablePageFields } from "./extensions/PageFields";
import { EMPTY_PART, type HeaderFooterPart } from "./headerFooter";

interface Options {
  /** Welcher Teil gerade bearbeitet wird (null: keiner) */
  editing: { part: HeaderFooterPart; page: number } | null;
  /** Der gespeicherte Inhalt dieses Teils */
  content: JSONContent | null;
  /** Anzahl der Seiten, für das Feld "Seitenanzahl" */
  pages: number;
  /** Jede Änderung des Inhalts */
  onChange: (part: HeaderFooterPart, content: JSONContent) => void;
  /** Esc im Text */
  onExit: () => void;
}

/**
 * Der Editor für Kopf- und Fußzeile: wenige Absätze mit Text, Schrift und Ausrichtung sowie den Feldern für die
 * Seitenzahl. Es gibt einen einzigen; er bekommt beim Öffnen den Inhalt des gewählten Teils.
 */
export function useHeaderFooterEditor({ editing, content, pages, onChange, onExit }: Options): Editor | null {
  const live = useRef({ editing, content, pages, onChange, onExit });
  live.current = { editing, content, pages, onChange, onExit };

  const editor = useEditor({
    extensions: [
      Document.extend({ content: "paragraph+" }),
      StarterKit.configure({
        document: false,
        heading: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        link: false,
        trailingNode: false,
      }),
      TextStyle,
      TextFormat,
      ParagraphMark,
      TextAlign.configure({ types: ["paragraph"], alignments: ["left", "center", "right", "justify"] }),
      ...editablePageFields({
        page: () => String((live.current.editing?.page ?? 0) + 1),
        pages: () => String(live.current.pages),
      }),
    ],
    content: "<p></p>",
    editorProps: {
      attributes: { class: "doc hf-text", lang: "de", spellcheck: "true" },
      handleKeyDown: (_view, event) => {
        if (event.key !== "Escape") return false;
        live.current.onExit();
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      const part = live.current.editing?.part;
      if (part) live.current.onChange(part, editor.getJSON());
    },
  });

  // Beim Öffnen eines Teils den Inhalt laden und ans Ende springen
  const key = editing ? `${editing.part}-${editing.page}` : null;
  useEffect(() => {
    if (!editor || !key) return;
    editor.commands.setContent(live.current.content ?? EMPTY_PART, { emitUpdate: false });
    editor.commands.focus("end");
  }, [editor, key]);

  return editor;
}
