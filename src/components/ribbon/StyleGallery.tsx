import type { Editor } from "@tiptap/react";
import type { ParagraphStyle } from "./useRibbonState";

const STYLES: { id: ParagraphStyle; label: string; shortcut: string }[] = [
  { id: "paragraph", label: "Standard", shortcut: "Strg+Alt+0" },
  { id: "h1", label: "Überschrift 1", shortcut: "Strg+Alt+1" },
  { id: "h2", label: "Überschrift 2", shortcut: "Strg+Alt+2" },
  { id: "h3", label: "Überschrift 3", shortcut: "Strg+Alt+3" },
];

function apply(editor: Editor, style: ParagraphStyle) {
  const chain = editor.chain().focus();
  if (style === "paragraph") chain.setParagraph().run();
  else chain.setHeading({ level: Number(style[1]) as 1 | 2 | 3 }).run();
}

/** Die Absatzformate als Kacheln mit Vorschau, wie die Formatvorlagen-Galerie in Word */
export function StyleGallery({ editor, current }: { editor: Editor | null; current: ParagraphStyle | null }) {
  return (
    <div className="rb-styles" role="listbox" aria-label="Formatvorlagen">
      {STYLES.map((s) => (
        <button
          key={s.id}
          type="button"
          role="option"
          aria-selected={current === s.id}
          className={`rb-style${current === s.id ? " active" : ""}`}
          title={`${s.label} (${s.shortcut})`}
          disabled={!editor}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor && apply(editor, s.id)}
        >
          <span className={`rb-style-sample ${s.id}`}>AaBbCc</span>
          <span className="rb-style-name">{s.label}</span>
        </button>
      ))}
    </div>
  );
}
