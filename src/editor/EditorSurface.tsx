import { EditorContent, type Editor } from "@tiptap/react";
import { PAGE_GAP_PX, pageCssVars, twipsToPx, type PageSetup } from "./page";

interface EditorSurfaceProps {
  editor: Editor | null;
  setup: PageSetup;
  pages: number;
}

/**
 * Die graue Arbeitsfläche mit den Seiten. Drei Schichten liegen übereinander:
 *  1. die weißen Seiten (hinten),
 *  2. der Text (der Editor, ein einziger fortlaufender Text mit Platzhaltern an den Seitenenden),
 *  3. die Umbruchzonen (vorn): unterer Rand, Lücke und oberer Rand zwischen zwei Seiten. Sie decken ab, was der Text
 *     dort an Auswahl oder Schreibmarke zeichnet, und lassen Klicks zum Text durch.
 */
export function EditorSurface({ editor, setup, pages }: EditorSurfaceProps) {
  const pageH = twipsToPx(setup.height);
  const stride = pageH + PAGE_GAP_PX;
  const indices = Array.from({ length: pages }, (_, i) => i);

  return (
    <div className="workspace">
      <div className="pages-wrap" style={pageCssVars(setup, pages)}>
        <div className="pages-bg">
          {indices.map((i) => (
            <div key={i} className="page-bg" style={{ top: i * stride }} />
          ))}
        </div>

        <EditorContent editor={editor} />

        <div className="pages-fg">
          {indices.slice(0, -1).map((i) => (
            <div key={i} className="page-zone" style={{ top: i * stride + pageH - twipsToPx(setup.marginBottom) }}>
              <div className="zone-end" />
              <div className="zone-gap" />
              <div className="zone-start" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
