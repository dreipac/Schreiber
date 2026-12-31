import { useEffect, useRef } from "react";
import { Extension, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { TextFormat } from "./extensions/TextFormat";
import { CHAR_MARKS } from "./extensions/CharFormat";
import { DocLink } from "./extensions/DocLink";
import { ParagraphMark } from "./extensions/ParagraphMark";
import { ParagraphFormat } from "./extensions/ParagraphFormat";
import { emptyNote, findFootnote } from "./extensions/Footnote";
import { paginationKey } from "./extensions/Pagination";
import { noteNumber } from "./footnotes";
import { CARET_SCROLL } from "./page";

interface Options {
  /** Der Editor des Textes; in ihm steht die Fußnote */
  main: Editor | null;
  /** Die Kennung der Fußnote, die gerade bearbeitet wird (null: keine) */
  editing: string | null;
  /** Esc im Text, oder die Fußnote gibt es nicht mehr */
  onExit: () => void;
}

/** Die Nummer vorn gehört nicht zum Text: sie steht als Verzierung am Anfang des ersten Absatzes */
function numberWidget(getLabel: () => string) {
  return Extension.create({
    name: "footnoteNumber",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("footnoteNumber"),
          props: {
            decorations: (state) => DecorationSet.create(state.doc, [Decoration.widget(1, () => noteNumber(getLabel()), { side: -1, key: `fn-${getLabel()}`, ignoreSelection: true })]),
          },
        }),
      ];
    },
  });
}

/**
 * Der Editor für den Text einer Fußnote: Absätze mit Schrift. Es gibt einen einzigen; er bekommt beim Öffnen den Inhalt
 * der gewählten Fußnote und schreibt jede Änderung in den Text zurück.
 */
export function useFootnoteEditor({ main, editing, onExit }: Options): Editor | null {
  const live = useRef({ main, editing, onExit });
  live.current = { main, editing, onExit };
  /** Die geöffnete Fuß- oder Endnote im Text */
  const current = () => {
    const { main, editing } = live.current;
    return main && editing ? findFootnote(main.state.doc, editing) : null;
  };
  const label = () => {
    const { main, editing } = live.current;
    return (main && editing && paginationKey.getState(main.state)?.labels[editing]) || String(current()?.node.attrs.n ?? 1);
  };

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
      ...CHAR_MARKS,
      DocLink,
      ParagraphMark,
      ParagraphFormat,
      TextAlign.configure({ types: ["paragraph"], alignments: ["left", "center", "right", "justify"] }),
      numberWidget(label),
    ],
    content: "<p></p>",
    editorProps: {
      ...CARET_SCROLL,
      // Eine Funktion: Endnoten haben ihre eigene Vorlage
      attributes: () => ({ class: current()?.node.attrs.end ? "doc fn-text fn-end" : "doc fn-text", lang: "de-CH", spellcheck: "true" }),
      // Enter ist "fertig"; einen neuen Absatz (in Word: Enter) macht Umschalt+Enter
      handleKeyDown: (_view, event) => {
        if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing) {
          if (event.shiftKey) editor?.commands.splitBlock();
          else live.current.onExit();
          return true;
        }
        if (event.key !== "Escape") return false;
        live.current.onExit();
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      const { main, editing } = live.current;
      const found = main && editing ? findFootnote(main.state.doc, editing) : null;
      if (!main || !found) return;
      const content = editor.getJSON().content as JSONContent[];
      main.view.dispatch(main.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, content }));
    },
  });

  // Beim Öffnen den Inhalt laden
  useEffect(() => {
    const { main } = live.current;
    const found = main && editing ? findFootnote(main.state.doc, editing) : null;
    if (!editor || !found) return;
    // Das Laden gehört nicht in den Verlauf: sonst holte Strg+Z den Text der vorher geöffneten Fußnote herein
    editor
      .chain()
      .setMeta("addToHistory", false)
      .setContent({ type: "doc", content: (found.node.attrs.content as JSONContent[] | null) ?? emptyNote() }, { emitUpdate: false })
      .run();
  }, [editor, editing]);

  // Verschwindet die Fußnote aus dem Text (neues Dokument, Rückgängig), ist nichts mehr zu bearbeiten
  useEffect(() => {
    if (!main || !editing) return;
    const check = () => {
      if (!findFootnote(main.state.doc, editing)) live.current.onExit();
    };
    main.on("update", check);
    return () => void main.off("update", check);
  }, [main, editing]);

  return editor;
}
