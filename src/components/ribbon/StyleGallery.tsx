import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Pencil, RotateCcw } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { DOC_FONTS, findFont, fontCss } from "../../editor/fonts";
import { sampleLabel } from "../../editor/numbering";
import { DEFAULT_STYLES, STYLE_LABELS, sameStyle, type DocStyles, type StyleDef, type StyleId } from "../../editor/styles";
import { StyleDialog } from "./StyleDialog";
import type { ParagraphStyle } from "./useRibbonState";

const SHORTCUTS: Record<StyleId, string> = { paragraph: "Strg+Alt+0", h1: "Strg+Alt+1", h2: "Strg+Alt+2", h3: "Strg+Alt+3" };

function apply(editor: Editor, style: ParagraphStyle) {
  const chain = editor.chain().focus();
  if (style === "paragraph") chain.setParagraph().run();
  else chain.setHeading({ level: Number(style[1]) as 1 | 2 | 3 }).run();
}

/** Größe der Vorschau in der Kachel: die der Vorlage im Verhältnis zur von Word, damit die Kachel nicht überläuft */
const SAMPLE_PT: Record<StyleId, number> = { paragraph: 11, h1: 14, h2: 12, h3: 11.5 };

/** Die Vorschau einer Kachel folgt der Vorlage: Schrift, Größe, Auszeichnung; die Farbe nur, wenn sie geändert wurde */
function sampleStyle(id: StyleId, s: StyleDef): CSSProperties {
  const def = DEFAULT_STYLES[id];
  const ratio = s.fontSize / def.fontSize;
  return {
    fontFamily: fontCss(findFont(s.fontFamily) ?? DOC_FONTS[0]),
    fontSize: `${Math.min(17, Math.max(8, SAMPLE_PT[id] * ratio))}pt`,
    fontWeight: s.bold ? 700 : undefined,
    fontStyle: s.italic ? "italic" : undefined,
    textDecoration: s.underline ? "underline" : undefined,
    color: s.color === def.color ? undefined : s.color ? `#${s.color}` : "var(--text)",
  };
}

interface GalleryProps {
  editor: Editor | null;
  current: ParagraphStyle | null;
  styles: DocStyles;
  onStyles: (styles: DocStyles) => void;
}

/**
 * Die Absatzformate als Kacheln mit Vorschau, wie die Formatvorlagen-Galerie in Word. Rechtsklick auf eine Kachel öffnet
 * ein Menü: "Ändern …" (Dialog für Schrift, Größe, Auszeichnung und Farbe) und "Auf Word-Standard zurücksetzen".
 */
export function StyleGallery({ editor, current, styles, onStyles }: GalleryProps) {
  const [menu, setMenu] = useState<{ id: StyleId; x: number; y: number } | null>(null);
  const [editing, setEditing] = useState<StyleId | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  const change = (id: StyleId, value: StyleDef) => {
    onStyles({ ...styles, [id]: value });
    setEditing(null);
    editor?.commands.focus();
  };

  return (
    <div className="rb-styles" role="listbox" aria-label="Formatvorlagen">
      {(Object.keys(STYLE_LABELS) as StyleId[]).map((id) => (
        <button
          key={id}
          type="button"
          role="option"
          aria-selected={current === id}
          className={`rb-style${current === id ? " active" : ""}`}
          title={`${STYLE_LABELS[id]} (${SHORTCUTS[id]}) · Rechtsklick zum Ändern`}
          // In Kopf- und Fußzeile gibt es keine Überschriften
          disabled={!editor || (id !== "paragraph" && !editor.schema.nodes.heading)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor && apply(editor, id)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ id, x: e.clientX, y: e.clientY });
          }}
        >
          <span className={`rb-style-sample ${id}`} style={sampleStyle(id, styles[id])}>
            {sampleLabel(id, styles) !== null && <span className="rb-style-num">{sampleLabel(id, styles)} </span>}
            AaBbCc
          </span>
          <span className="rb-style-name">{STYLE_LABELS[id]}</span>
        </button>
      ))}

      {menu &&
        createPortal(
          <div
            ref={panel}
            className="rb-pop rb-ctx"
            role="menu"
            style={{ left: Math.min(menu.x, window.innerWidth - 232), top: Math.min(menu.y, window.innerHeight - 100) }}
            onMouseDown={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="rb-menu">
              <button
                type="button"
                role="menuitem"
                className="rb-menu-item"
                onClick={() => {
                  setEditing(menu.id);
                  setMenu(null);
                }}
              >
                <Pencil size={14} /> <span>Ändern …</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="rb-menu-item"
                disabled={sameStyle(styles[menu.id], DEFAULT_STYLES[menu.id])}
                onClick={() => {
                  change(menu.id, DEFAULT_STYLES[menu.id]);
                  setMenu(null);
                }}
              >
                <RotateCcw size={14} /> <span>Auf Word-Standard zurücksetzen</span>
              </button>
            </div>
          </div>,
          document.body,
        )}

      {editing && <StyleDialog id={editing} value={styles[editing]} onApply={(v) => change(editing, v)} onCancel={() => setEditing(null)} />}
    </div>
  );
}
