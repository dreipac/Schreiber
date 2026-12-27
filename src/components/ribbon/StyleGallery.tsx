import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Pencil, RotateCcw } from "lucide-react";
import type { Editor } from "@tiptap/react";
import { DOC_FONTS, findFont, fontCss } from "../../editor/fonts";
import { resetParaFormat } from "../../editor/extensions/ParagraphFormat";
import { sampleLabel } from "../../editor/numbering";
import { DEFAULT_STYLES, STYLE_LABELS, sameStyle, type DocStyles, type StyleDef, type StyleId } from "../../editor/styles";
import { StyleDialog } from "./StyleDialog";
import type { ParagraphStyle } from "./useRibbonState";

const SHORTCUTS: Record<StyleId, string> = { paragraph: "Strg+Alt+0", h1: "Strg+Alt+1", h2: "Strg+Alt+2", h3: "Strg+Alt+3" };

function apply(editor: Editor, style: ParagraphStyle) {
  // Wie in Word nimmt das Zuweisen einer Vorlage eigene Abstände und Einzüge der Absätze weg
  const chain = editor.chain().focus();
  if (style === "paragraph") resetParaFormat(chain.setParagraph()).run();
  else resetParaFormat(chain.setHeading({ level: Number(style[1]) as 1 | 2 | 3 })).run();
}

/** Größe des Namens in der Galerie (px) bei der Schriftgröße von Word; eine geänderte Größe wirkt im Verhältnis dazu */
const SAMPLE_PX: Record<StyleId, number> = { paragraph: 15, h1: 21, h2: 18, h3: 16 };

/** Der Name folgt der Vorlage: Schrift, Größe und Auszeichnung. Die Farbe nicht: sie gilt für weißes Papier und wäre hier schlecht lesbar. */
function sampleStyle(id: StyleId, s: StyleDef): CSSProperties {
  return {
    fontFamily: fontCss(findFont(s.fontFamily) ?? DOC_FONTS[0]),
    fontSize: Math.min(24, Math.max(12, (SAMPLE_PX[id] * s.fontSize) / DEFAULT_STYLES[id].fontSize)),
    fontWeight: s.bold ? 700 : 400,
    fontStyle: s.italic ? "italic" : undefined,
    textDecoration: s.underline ? "underline" : undefined,
  };
}

interface GalleryProps {
  editor: Editor | null;
  current: ParagraphStyle | null;
  styles: DocStyles;
  onStyles: (styles: DocStyles) => void;
}

/**
 * Die Formatvorlagen nebeneinander, wie die Galerie in Word; jede zeigt ihren Namen so, wie sie formatiert. Der Stift ändert
 * die Vorlage an der Schreibmarke, ein Rechtsklick auf eine Vorlage öffnet ein Menü zum Ändern und Zurücksetzen.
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

  const cancel = useCallback(() => {
    setEditing(null);
    editor?.commands.focus(null, { scrollIntoView: false });
  }, [editor]);

  return (
    <div className="rb-styles">
      <div role="listbox" aria-label="Formatvorlagen" aria-orientation="horizontal">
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
          <span style={sampleStyle(id, styles[id])}>
            {sampleLabel(id, styles) !== null && <span className="rb-style-num">{sampleLabel(id, styles)} </span>}
            {STYLE_LABELS[id]}
          </span>
        </button>
      ))}
      </div>
      <button
        type="button"
        className="rb-style-edit"
        aria-label={`Formatvorlage „${STYLE_LABELS[current ?? "paragraph"]}“ ändern`}
        title={`„${STYLE_LABELS[current ?? "paragraph"]}“ ändern`}
        disabled={!editor}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setEditing(current ?? "paragraph")}
      >
        <Pencil size={16} strokeWidth={1.75} />
        <span>Ändern</span>
      </button>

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

      {editing && <StyleDialog id={editing} styles={styles} onApply={(v) => change(editing, v)} onCancel={cancel} />}
    </div>
  );
}
