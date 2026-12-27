import { useEffect, useRef } from "react";
import { useEditor, type Editor, type JSONContent } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { TextFormat } from "./extensions/TextFormat";
import { CHAR_MARKS } from "./extensions/CharFormat";
import { DocLink } from "./extensions/DocLink";
import { InlineImage } from "./extensions/InlineImage";
import { ParagraphMark } from "./extensions/ParagraphMark";
import { editablePageFields } from "./extensions/PageFields";
import { EMPTY_PART, type HeaderFooterPart, type Zone } from "./headerFooter";
import { CARET_SCROLL } from "./page";

interface Options {
  /** Welcher Platzhalter welches Teils gerade bearbeitet wird (null: keiner) */
  editing: { part: HeaderFooterPart; zone: Zone; page: number } | null;
  /** Der gespeicherte Inhalt dieses Platzhalters */
  content: JSONContent | null;
  /** Anzahl der Seiten, für das Feld "Seitenanzahl" */
  pages: number;
  /** Jede Änderung des Inhalts */
  onChange: (part: HeaderFooterPart, zone: Zone, content: JSONContent) => void;
  /** Esc im Text */
  onExit: () => void;
  /** Tab und Umschalt+Tab: zum nächsten bzw. vorigen Platzhalter */
  onMove: (direction: 1 | -1) => void;
}

/**
 * Der Editor für Kopf- und Fußzeile: wenige Absätze mit Text und Schrift sowie den Feldern für die Seitenzahl. Die
 * Ausrichtung ergibt sich aus dem Platzhalter (links, Mitte, rechts). Es gibt einen einzigen Editor; er bekommt beim
 * Öffnen den Inhalt des gewählten Platzhalters.
 */
export function useHeaderFooterEditor({ editing, content, pages, onChange, onExit, onMove }: Options): Editor | null {
  const live = useRef({ editing, content, pages, onChange, onExit, onMove });
  live.current = { editing, content, pages, onChange, onExit, onMove };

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
      InlineImage.configure({ pasteable: true }),
      TextStyle,
      TextFormat,
      ...CHAR_MARKS,
      DocLink,
      ParagraphMark,
      TextAlign.configure({ types: ["paragraph"], alignments: ["left", "center", "right", "justify"] }),
      ...editablePageFields({
        page: () => String((live.current.editing?.page ?? 0) + 1),
        pages: () => String(live.current.pages),
      }),
    ],
    content: "<p></p>",
    editorProps: {
      ...CARET_SCROLL,
      attributes: { class: "doc hf-text", lang: "de-CH", spellcheck: "true" },
      handleKeyDown: (_view, event) => {
        if (event.key === "Escape") {
          live.current.onExit();
          return true;
        }
        if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey) {
          live.current.onMove(event.shiftKey ? -1 : 1);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      const at = live.current.editing;
      if (at) live.current.onChange(at.part, at.zone, editor.getJSON());
    },
  });

  // Beim Öffnen eines Teils den Inhalt laden und ans Ende springen
  const key = editing ? `${editing.part}-${editing.zone}-${editing.page}` : null;
  useEffect(() => {
    if (!editor || !key) return;
    editor.commands.setContent(live.current.content ?? EMPTY_PART, { emitUpdate: false });
    editor.commands.focus("end");
  }, [editor, key]);

  return editor;
}
