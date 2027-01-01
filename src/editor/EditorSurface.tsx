import { useRef, useState } from "react";
import { EditorContent, type Editor } from "@tiptap/react";
import { CaptionDialog, type CaptionTarget } from "../components/caption/CaptionDialog";
import { FootnoteLayer } from "./FootnoteLayer";
import { HeaderFooterLayer } from "./HeaderFooterLayer";
import { ImageMenu } from "./ImageMenu";
import { PageRuler } from "./PageRuler";
import { ShapeLayer } from "./ShapeLayer";
import { TableHandle } from "./TableHandle";
import type { HeaderFooter, HeaderFooterPart, Zone } from "./headerFooter";
import { TableLines } from "./TableLines";
import { PAGE_GAP_PX, layoutScale, pageCssVars, stackHeight, twipsToPx, type PageSetup } from "./page";
import { styleCssVars, type DocStyles } from "./styles";

interface EditorSurfaceProps {
  editor: Editor | null;
  /** Das Papier mit den Rändern, wie sie im Text gelten (eine hohe Kopfzeile schiebt sie schon nach innen) */
  setup: PageSetup;
  pages: number;
  hfEditor: Editor | null;
  headerFooter: HeaderFooter;
  /** Die Formatvorlagen: Schrift, Größe und Farbe der Absätze */
  styles: DocStyles;
  /** Welcher Teil gerade bearbeitet wird */
  editing: { part: HeaderFooterPart; zone: Zone; page: number } | null;
  /** Öffnet einen Platzhalter von Kopf- oder Fußzeile einer Seite (Doppelklick in den Rand) */
  onEditPart: (part: HeaderFooterPart, page: number, zone: Zone) => void;
  onEditZone: (part: HeaderFooterPart, zone: Zone, page: number) => void;
  onExitEdit: () => void;
  onHeights: (heights: { header: number; footer: number }) => void;
  /** Der Editor für den Text der geöffneten Fußnote, deren Kennung und wie man sie öffnet und schließt */
  noteEditor: Editor | null;
  editingNote: string | null;
  onEditNote: (fid: string) => void;
  onExitNote: () => void;
  onDoneNote: () => void;
  onDeleteNote: (fid: string) => void;
  /** Zoom der Ansicht (1 = 100 %) */
  zoom: number;
  /** Das Lineal über dem Text (Reiter "Ansicht") */
  showRuler: boolean;
  /** Meldet einen Fehler (z. B. ein Bild, das sich nicht austauschen lässt) */
  onError: (message: string) => void;
  /** Öffnet den Dialog für Tabstopps (Doppelklick auf einen Stopp im Lineal) */
  onTabDialog: () => void;
}

/**
 * Die graue Arbeitsfläche mit den Seiten. Drei Schichten liegen übereinander:
 *  1. die weißen Seiten (hinten),
 *  2. der Text (der Editor, ein einziger fortlaufender Text mit Platzhaltern an den Seitenenden),
 *  3. die Umbruchzonen (vorn): unterer Rand, Lücke und oberer Rand zwischen zwei Seiten. Sie decken ab, was der Text
 *     dort an Auswahl oder Schreibmarke zeichnet, und lassen Klicks zum Text durch.
 */
export function EditorSurface({ editor, setup, pages, hfEditor, headerFooter, styles, editing, onEditPart, onEditZone, onExitEdit, onHeights, noteEditor, editingNote, onEditNote, onExitNote, onDoneNote, onDeleteNote, zoom, showRuler, onError, onTabDialog }: EditorSurfaceProps) {
  const pageH = twipsToPx(setup.height);
  const stride = pageH + PAGE_GAP_PX;
  const indices = Array.from({ length: pages }, (_, i) => i);
  const wrap = useRef<HTMLDivElement>(null);
  /** Die Beschriftung, die gerade eingefügt wird (Rechtsklick auf ein Bild → "Beschriftung einfügen"); der Dialog fragt Bezeichnung und Text */
  const [captionTarget, setCaptionTarget] = useState<CaptionTarget | null>(null);

  /** Wo auf dem Papier ein Klick liegt: in welchem Rand welcher Seite (null: im Text oder neben dem Papier) und über welchem Platzhalter */
  const marginAt = (e: React.MouseEvent): { part: HeaderFooterPart; page: number; zone: Zone } | "text" | null => {
    const rect = wrap.current?.getBoundingClientRect();
    if (!rect) return null;
    // Mauskoordinaten sind in Bildschirm-px, die Maße der Seite in Layout-px
    const scale = layoutScale(wrap.current);
    const y = (e.clientY - rect.top) / scale;
    const page = Math.floor(y / stride);
    const inPage = y - page * stride;
    if (page < 0 || page >= pages || inPage > pageH) return null;
    // Der Platzhalter ergibt sich aus der Stelle: das linke, mittlere oder rechte Drittel der Textbreite
    const textLeft = twipsToPx(setup.marginLeft);
    const third = twipsToPx(setup.width - setup.marginLeft - setup.marginRight) / 3;
    const x = (e.clientX - rect.left) / scale - textLeft;
    const zone: Zone = x < third ? "left" : x < 2 * third ? "center" : "right";
    if (inPage < twipsToPx(setup.marginTop)) return { part: "header", page, zone };
    if (inPage >= pageH - twipsToPx(setup.marginBottom)) return { part: "footer", page, zone };
    return "text";
  };

  /** Ein Doppelklick in den oberen oder unteren Rand öffnet Kopf- bzw. Fußzeile dieser Seite, einer in den Text schließt sie */
  const onDoubleClick = (e: React.MouseEvent) => {
    // Ein Doppelklick auf eine Form im Rand meint die Form
    if ((e.target as Element).closest(".shape-selection, .shape-hit")) return;
    const at = marginAt(e);
    if (at === "text" && editing) onExitEdit();
    else if (at && at !== "text") onEditPart(at.part, at.page, at.zone);
    else return;
    e.preventDefault();
  };

  /**
   * Ein Klick außerhalb der Kopf- oder Fußzeile beendet das Bearbeiten. Ein Klick in den Rand einer Seite gehört schon zum
   * Doppelklick, der dort die Zeile öffnet und direkt wechselt; ein Ende dazwischen ließe die Ansicht zum Text springen.
   */
  const onMouseDownCapture = (e: React.MouseEvent) => {
    // Ein Klick neben die geöffnete Fußnote beendet das Schreiben daran (ein Klick auf eine andere öffnet diese)
    if (editingNote && !(e.target as HTMLElement).closest(".note-pop")) onExitNote();
    if (!editing || e.detail > 1) return;
    if ((e.target as HTMLElement).closest(".hf-part.open")) return;
    const at = marginAt(e);
    if (at && at !== "text") return;
    onExitEdit();
  };

  return (
    <div className={`workspace${showRuler ? "" : " no-ruler"}`}>
      {showRuler && <PageRuler editor={editor} setup={setup} styles={styles} zoom={zoom} editing={editing !== null} onTabDialog={onTabDialog} />}
      <TableHandle editor={editor} />
      <div className="zoom-box" style={{ width: twipsToPx(setup.width) * zoom, height: stackHeight(setup, pages) * zoom }}>
      <div className="zoom-scale" style={{ width: twipsToPx(setup.width), transform: zoom === 1 ? undefined : `scale(${zoom})` }}>
      <div ref={wrap} className={`pages-wrap sharp-lines${editing ? " hf-editing" : ""}`} style={{ ...pageCssVars(setup, pages), ...styleCssVars(styles) }} onDoubleClick={onDoubleClick} onMouseDownCapture={onMouseDownCapture}>
        <div className="pages-bg">
          {indices.map((i) => (
            <div key={i} className="page-bg" style={{ top: i * stride }} />
          ))}
        </div>

        <EditorContent editor={editor} />

        <TableLines wrap={wrap} zoom={zoom} />

        <div className="pages-fg">
          {indices.slice(0, -1).map((i) => (
            <div key={i} className="page-zone" style={{ top: i * stride + pageH - twipsToPx(setup.marginBottom) }}>
              <div className="zone-end" />
              <div className="zone-gap" />
              <div className="zone-start" />
            </div>
          ))}
          {indices.map((i) => (
            <div key={`frame-${i}`} className="page-frame" style={{ top: i * stride }} />
          ))}
        </div>

        <FootnoteLayer editor={editor} noteEditor={noteEditor} setup={setup} editing={editingNote} styles={styles} onEdit={onEditNote} onExit={onExitNote} onDone={onDoneNote} onDelete={onDeleteNote} />

        <ShapeLayer editor={editor} wrap={wrap} onCaption={setCaptionTarget} />
        <ImageMenu editor={editor} wrap={wrap} maxWidth={twipsToPx(setup.width - setup.marginLeft - setup.marginRight)} onError={onError} onCaption={setCaptionTarget} />

        <HeaderFooterLayer editor={editor} hfEditor={hfEditor} setup={setup} headerFooter={headerFooter} pages={pages} editing={editing} onEditZone={onEditZone} onHeights={onHeights} />
      </div>
      </div>
      </div>
      {/* außerhalb der Seiten: deren Klicks und Tasten gelten dem Dialog nicht */}
      {editor && captionTarget && <CaptionDialog editor={editor} target={captionTarget} onClose={() => setCaptionTarget(null)} />}
    </div>
  );
}
