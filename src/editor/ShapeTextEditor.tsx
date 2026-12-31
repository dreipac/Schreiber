import { useEffect, useRef } from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import { TextFormat } from "./extensions/TextFormat";
import { setShapeTextEditor, shapeTextDoc } from "./shapeTextEditor";
import type { Shape } from "./shapes";

interface Props {
  shape: Shape;
  /** Jede Änderung, gleich beim Tippen */
  onChange: (doc: JSONContent) => void;
  /** Esc: zurück zur Form */
  onExit: () => void;
}

/** Der Text einer Form in Bearbeitung: Absätze mit fett, kursiv, Größe und Farbe (Enter: neue Zeile) */
export function ShapeTextEditor({ shape, onChange, onExit }: Props) {
  const live = useRef({ onChange, onExit });
  live.current = { onChange, onExit };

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
        underline: false,
        link: false,
        trailingNode: false,
      }),
      TextStyle,
      TextFormat,
    ],
    content: shapeTextDoc(shape),
    autofocus: "end",
    editorProps: {
      attributes: { class: "shape-text-input", lang: "de-CH", spellcheck: "true", "aria-label": "Text in der Form" },
      handleKeyDown: (_view, event) => {
        if (event.key === "Escape") {
          live.current.onExit();
          return true;
        }
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (key === "b" || key === "i")) {
          event.preventDefault();
          editor?.commands.toggleEmphasis(key === "b" ? "bold" : "italic");
          return true;
        }
        return false;
      },
      // Nur der Text: fremde Schriften und Farben kennt eine Form nicht
      handlePaste: (view, event) => {
        const text = event.clipboardData?.getData("text/plain");
        if (!text) return true;
        const tr = view.state.tr.deleteSelection();
        text.split(/\r?\n/).forEach((line, i) => {
          if (i) tr.split(tr.selection.from);
          if (line) tr.insertText(line);
        });
        view.dispatch(tr.scrollIntoView());
        return true;
      },
    },
    onUpdate: ({ editor }) => live.current.onChange(editor.getJSON()),
  });

  useEffect(() => {
    if (!editor) return;
    setShapeTextEditor(editor);
    return () => setShapeTextEditor(null);
  }, [editor]);

  return <EditorContent editor={editor} className="shape-text-host" />;
}
