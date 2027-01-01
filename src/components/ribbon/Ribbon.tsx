import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { twipsToPx, type PageSetup } from "../../editor/page";
import type { DocStyles } from "../../editor/styles";
import { DEFAULT_NOTES, sameNotes } from "../../editor/notes";
import type { NoteNumberingSetting } from "../notes/NoteStyleParts";
import { HeaderFooterTab, type HeaderFooterActions } from "./HeaderFooterTab";
import { ImageTab } from "./ImageTab";
import { InsertTab } from "./InsertTab";
import { LayoutTab } from "./LayoutTab";
import { ReferencesTab } from "./ReferencesTab";
import { ShapeTab } from "./ShapeTab";
import { StartTab } from "./StartTab";
import { TableTab } from "./TableTab";
import { TocTab } from "./TocTab";
import { ViewTab, type ViewActions } from "./ViewTab";
import { selectedShape, updateShape } from "../../editor/extensions/Shapes";
import { formatAllText, isLine, isPicture } from "../../editor/shapes";
import { useShapeTextEditor } from "../../editor/shapeTextState";
import { currentTocName, isTocSelected } from "../../editor/extensions/TableOfContents";
import "./Ribbon.css";

type TabId = "start" | "insert" | "layout" | "references" | "view" | "table" | "image" | "toc" | "shape" | "headerfooter";

const TABS: { id: TabId; label: string }[] = [
  { id: "start", label: "Start" },
  { id: "insert", label: "Einfügen" },
  { id: "layout", label: "Layout" },
  { id: "references", label: "Referenzen" },
  { id: "view", label: "Ansicht" },
];

const TABLE_TAB = { id: "table" as const, label: "Tabelle" };
const IMAGE_TAB = { id: "image" as const, label: "Bild" };
const SHAPE_TAB = { id: "shape" as const, label: "Form" };
const HF_TAB = { id: "headerfooter" as const, label: "Kopf- und Fußzeile" };

interface RibbonProps {
  editor: Editor | null;
  setup: PageSetup;
  onSetup: (setup: PageSetup) => void;
  /** "Datei" öffnet die Datei-Ansicht, die sich über das Menüband legt */
  onOpenFile: () => void;
  /** Speichert das Dokument, wie Strg+S */
  onSave: () => void;
  /** Meldet einen Fehler (z. B. ein Bild, das sich nicht einfügen lässt) */
  onError: (message: string) => void;
  /** Kopf- und Fußzeile: Bearbeiten und Seitenzahlen */
  headerFooter: HeaderFooterActions;
  /** Der Editor des Platzhalters von Kopf- oder Fußzeile, solange einer bearbeitet wird */
  hfEditor: Editor | null;
  /** Der Editor der Fußnote, solange eine bearbeitet wird (sonst null) */
  noteEditor: Editor | null;
  /** Die Vorlage der geöffneten Fuß- oder Endnote (null: keine offen) */
  noteStyle: "footnote" | "endnote" | null;
  /** Die Formatvorlagen und ihre Änderung (Rechtsklick in der Galerie) */
  styles: DocStyles;
  onStyles: (styles: DocStyles) => void;
  /** Öffnet "Link einfügen" (auch Strg+K) */
  onLink: () => void;
  /** Öffnet den Dialog für Tabstopps */
  onTabs: () => void;
  /** Reiter "Ansicht": Lineal, Gliederung, Zoom */
  view: ViewActions;
}

/** So lange blendet der alte Reiter aus, in ms (dieselbe Zeit wie in Ribbon.css) */
const FADE_OUT = 70;

/** Das Menüband: Reiter oben, darunter die Gruppen des gewählten Reiters */

export function Ribbon({ editor, setup, onSetup, onOpenFile, onSave, onError, headerFooter, hfEditor, noteEditor, noteStyle, styles, onStyles, onLink, onTabs, view }: RibbonProps) {
  const [tab, setTab] = useState<TabId>("start");
  // Der Reiter "Tabelle" gehört zur Tabelle und ist nur da, solange die Schreibmarke in einer steht
  const inTable = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("table") ?? false }) ?? false;
  const imageSelected = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("image") ?? false }) ?? false;
  const inToc = useEditorState({ editor, selector: ({ editor }) => (editor ? isTocSelected(editor.state) : false) }) ?? false;
  // Der Reiter trägt den Namen des markierten Verzeichnisses: "Inhaltsverzeichnis" oder "Abbildungsverzeichnis"
  const tocName = useEditorState({ editor, selector: ({ editor }) => (editor ? currentTocName(editor.state) : "Inhaltsverzeichnis") }) ?? "Inhaltsverzeichnis";
  const shapeSelected = useEditorState({ editor, selector: ({ editor }) => (editor ? selectedShape(editor.state) !== null : false) }) ?? false;
  const marked = useEditorState({ editor, selector: ({ editor }) => (editor ? selectedShape(editor.state) : null) });
  /** Der Editor des Formtextes, solange einer bearbeitet wird */
  const shapeEditor = useShapeTextEditor();
  // Die Reiter "Tabelle", "Bild", "Form", "Inhaltsverzeichnis" und "Kopf- und Fußzeile" gehören zu ihrer Sache und kommen nur dazu, solange sie gebraucht
  // werden. Beim Bearbeiten von Kopf- oder Fußzeile ist der Text gesperrt: Tabelle und Bild gibt es dann nicht.
  const editingHf = headerFooter.editing !== null;
  // Auch beim Schreiben an einer Fußnote gehören diese Reiter nicht dazu
  const away = editingHf || noteEditor !== null;
  const gone = (tab === "table" && (!inTable || away)) || (tab === "image" && (!imageSelected || away)) || (tab === "toc" && (!inToc || away)) || (tab === "shape" && (!shapeSelected || away)) || (tab === "headerfooter" && !editingHf);
  const shown: TabId = gone ? "start" : tab;
  const tabs = [...TABS, ...(editingHf ? [HF_TAB] : away ? [] : [...(inTable ? [TABLE_TAB] : []), ...(imageSelected ? [IMAGE_TAB] : []), ...(inToc ? [{ id: "toc" as const, label: tocName }] : []), ...(shapeSelected ? [SHAPE_TAB] : [])])];
  const temporary = (id: TabId) => id === "table" || id === "image" || id === "toc" || id === "shape" || id === "headerfooter";
  // Der Text, an dem die Reiter arbeiten: beim Bearbeiten von Kopf- oder Fußzeile deren Editor (Einfügen und Referenzen gelten für den Text)
  const textEditor = away ? null : editor;
  // Die Zählweise der Fuß- und Endnoten gehört zur Seiteneinrichtung
  const noteNumbering: NoteNumberingSetting = {
    value: setup.notes ?? DEFAULT_NOTES,
    onChange: (notes) => {
      // Wie bei Word ohne Angabe: dann steht nichts an der Seite
      const { notes: _old, ...rest } = setup;
      if (!sameNotes(notes, setup.notes)) onSetup(sameNotes(notes, DEFAULT_NOTES) ? rest : { ...rest, notes });
    },
  };
  // Ist eine Form mit Text markiert, wirkt "Start" auf ihren Text
  const shapeText = editor && marked && !away && !isLine(marked.shape.kind) && !isPicture(marked.shape) ? { shape: marked.shape, editing: shapeEditor, change: (patch: Parameters<typeof updateShape>[2]) => updateShape(editor.view, marked, formatAllText(marked.shape, patch)) } : null;
  // Wer Kopf- oder Fußzeile öffnet, landet im passenden Reiter
  useEffect(() => {
    if (editingHf) setTab("headerfooter");
  }, [editingHf]);
  useEffect(() => {
    if (gone) setTab("start");
  }, [gone]);
  // Ein Klick ins Inhaltsverzeichnis öffnet gleich seinen Reiter, auch wenn man ihn vorher verlassen hat
  useEffect(() => {
    if (inToc) setTab("toc");
  }, [inToc]);
  // Wer eine Form markiert (oder gerade gezeichnet hat), will meist an ihr weiterarbeiten
  useEffect(() => {
    if (shapeSelected) setTab("shape");
  }, [shapeSelected]);
  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const onClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.(".doc .toc")) return;
      // Erst nach dem Klick steht die Auswahl (Strg+Klick springt zur Überschrift und lässt den Reiter, wie er ist)
      frame = requestAnimationFrame(() => isTocSelected(editor.state) && editor.isEditable && setTab("toc"));
    };
    document.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("click", onClick);
    };
  }, [editor]);

  // Beim Wechsel des Reiters blendet das Alte kurz aus, dann das Neue ein. Ist der alte Reiter ganz weg (die Schreibmarke
  // hat die Tabelle verlassen), gibt es nichts mehr auszublenden
  const [painted, setPainted] = useState(shown);
  const leaving = painted !== shown && tabs.some((t) => t.id === painted);
  const content = leaving ? painted : shown;
  useEffect(() => {
    if (!leaving) {
      setPainted(shown);
      return;
    }
    const timer = setTimeout(() => setPainted(shown), FADE_OUT);
    return () => clearTimeout(timer);
  }, [shown, leaving]);

  // Der Balken unter dem aktiven Reiter: Lage und Breite des Reiter-Textes, mit Übergang beim Wechsel
  const tabsRef = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);
  const [barReady, setBarReady] = useState(false);
  const tabKey = tabs.map((t) => t.id).join();
  useLayoutEffect(() => {
    const root = tabsRef.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>(".rb-tab.active");
      if (!el) return setBar(null);
      const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
      setBar({ x: el.offsetLeft + pad, w: el.offsetWidth - 2 * pad });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [shown, tabKey]);
  useEffect(() => {
    if (bar && !barReady) {
      const frame = requestAnimationFrame(() => setBarReady(true));
      return () => cancelAnimationFrame(frame);
    }
  }, [bar, barReady]);

  return (
    <div className="ribbon">
      <div ref={tabsRef} className="rb-tabs" role="tablist" aria-label="Menüband">
        <button type="button" role="tab" aria-selected={false} className="rb-tab" aria-haspopup="dialog" onClick={onOpenFile}>
          Datei
        </button>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={shown === t.id}
            className={`rb-tab${shown === t.id ? " active" : ""}${temporary(t.id) ? " temporary" : ""}`}
            // Der Fokus bleibt, wo er ist (Schreibmarke, Text einer Form)
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
        {bar && <span className={`rb-indicator${barReady ? " ready" : ""}`} style={{ width: bar.w, transform: `translateX(${bar.x}px)` }} aria-hidden="true" />}
      </div>
      <div
        className="rb-body"
        role="tabpanel"
        // In einem schmalen Fenster passt nicht alles hin: Das Mausrad schiebt die Leiste zur Seite
        onWheel={(e) => {
          if (e.currentTarget.contains(e.target as Node)) e.currentTarget.scrollLeft += e.deltaY;
        }}
      >
        <div key={content} className={`rb-content${leaving ? " leaving" : ""}`}>
          {content === "start" ? (
            <StartTab onTabs={onTabs} onSave={onSave} editor={editingHf ? hfEditor : (noteEditor ?? editor)} styles={styles} onStyles={onStyles} noteStyle={editingHf ? null : noteStyle} numbering={noteNumbering} shapeText={shapeText} />
          ) : content === "insert" ? (
            <InsertTab editor={textEditor} setup={setup} onError={onError} hf={headerFooter} onLink={onLink} />
          ) : content === "references" ? (
            <ReferencesTab editor={editingHf ? null : editor} writing={editingHf ? null : noteStyle} numbering={noteNumbering} styles={styles} onStyles={onStyles} />
          ) : content === "view" ? (
            <ViewTab view={view} />
          ) : content === "headerfooter" ? (
            <HeaderFooterTab actions={headerFooter} hfEditor={hfEditor} contentWidth={twipsToPx(setup.width - setup.marginLeft - setup.marginRight)} onError={onError} />
          ) : content === "table" ? (
            <TableTab editor={textEditor} />
          ) : content === "image" ? (
            <ImageTab editor={textEditor} setup={setup} />
          ) : content === "toc" ? (
            <TocTab editor={textEditor} />
          ) : content === "shape" ? (
            <ShapeTab editor={textEditor} setup={setup} />
          ) : (
            <LayoutTab setup={setup} onSetup={onSetup} />
          )}
        </div>
      </div>
    </div>
  );
}
