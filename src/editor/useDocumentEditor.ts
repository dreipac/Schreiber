import { useEffect, useRef } from "react";
import { useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { TextFormat } from "./extensions/TextFormat";
import { Search } from "./extensions/Search";
import { Pagination } from "./extensions/Pagination";
import { PageBreak } from "./extensions/PageBreak";
import { PageCaret } from "./extensions/PageCaret";
import { CHAR_MARKS } from "./extensions/CharFormat";
import { DocLink } from "./extensions/DocLink";
import { InlineImage } from "./extensions/InlineImage";
import { ParagraphMark } from "./extensions/ParagraphMark";
import { EmptyMarks } from "./extensions/EmptyMarks";
import { Footnote } from "./extensions/Footnote";
import { ParagraphFormat } from "./extensions/ParagraphFormat";
import { TabStops } from "./extensions/TabStops";
import { Shapes } from "./extensions/Shapes";
import { DocImage } from "./extensions/Images";
import { PageCount, PageNumber } from "./extensions/PageFields";
import { CaptionNumber } from "./extensions/Captions";
import { Bookmarks } from "./extensions/Bookmarks";
import { DocTable, DocTableCell, DocTableRow } from "./extensions/Tables";
import { TableTools } from "./table/TableTools";
import { TableOfContents, TocEntry, TocTitle } from "./extensions/TableOfContents";
import { CARET_SCROLL, pageGeometry, twipsToPx, type PageSetup } from "./page";
import { DEFAULT_NOTES } from "./notes";
import { DEFAULT_STYLES, type DocStyles } from "./styles";
import "./fonts.css";
import "./editor.css";

interface Options {
  setup: PageSetup;
  /** Wird nach jeder Umbruchrechnung mit der Seitenzahl aufgerufen */
  onPages: (pages: number) => void;
  /** Meldet einen Fehler beim Einfügen (z. B. ein Bild, das nicht gelesen werden kann) */
  onError?: (message: string) => void;
  /** Die Formatvorlagen des Dokuments (für die Nummern der Überschriften im Inhaltsverzeichnis) */
  getStyles?: () => DocStyles;
}

/**
 * Der Editor des Dokuments. Funktionsumfang von Phase 1: Absatz und Überschrift 1 bis 3, fett, kursiv, unterstrichen,
 * Schriftart und -größe, Aufzählung und Nummerierung (auch verschachtelt), Ausrichtung, Rückgängig/Wiederholen.
 * Alles andere aus StarterKit ist abgeschaltet; es gibt es in Word-Dateien nur mit eigener Entsprechung und kommt
 * erst, wenn der Export es kann.
 */
export function useDocumentEditor({ setup, onPages, onError, getStyles }: Options): Editor | null {
  // Die Erweiterungen werden einmal gebaut; sie lesen aktuelle Werte über diese Referenzen
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const onPagesRef = useRef(onPages);
  onPagesRef.current = onPages;

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const getStylesRef = useRef(getStyles);
  getStylesRef.current = getStyles;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        link: false,
        // Word hängt am Ende keinen leeren Absatz an; nur hinter einer Tabelle verlangt es einen
        trailingNode: { notAfter: ["paragraph", "heading", "bulletList", "orderedList", "image"] },
      }),
      TableOfContents.configure({ getStyles: () => getStylesRef.current?.() ?? DEFAULT_STYLES }),
      TocTitle,
      TocEntry,
      DocTable,
      DocTableRow,
      DocTableCell,
      TableTools.configure({
        getContentWidth: () => twipsToPx(setupRef.current.width - setupRef.current.marginLeft - setupRef.current.marginRight),
        getContentHeight: () => twipsToPx(setupRef.current.height - setupRef.current.marginTop - setupRef.current.marginBottom),
      }),
      // Die Felder gehören in Kopf- und Fußzeile; im Schema des Textes stehen sie, damit deren Inhalt sich hier darstellen lässt
      PageNumber,
      PageCount,
      CaptionNumber,
      Footnote,
      InlineImage,
      DocImage.configure({
        getMaxWidth: () => twipsToPx(setupRef.current.width - setupRef.current.marginLeft - setupRef.current.marginRight),
        onError: (message) => onErrorRef.current?.(message),
      }),
      TextStyle,
      TextFormat,
      ...CHAR_MARKS,
      DocLink,
      ParagraphMark,
      EmptyMarks,
      ParagraphFormat,
      TabStops,
      Bookmarks,
      Shapes,
      PageBreak,
      PageCaret,
      Search,
      TextAlign.configure({ types: ["paragraph", "heading", "image"], alignments: ["left", "center", "right", "justify"] }),
      Pagination.configure({
        getGeometry: () => pageGeometry(setupRef.current),
        getNoteSettings: () => setupRef.current.notes ?? DEFAULT_NOTES,
        getDefaultTab: () => setupRef.current.defaultTab ?? 720,
        onLayout: ({ pages }) => onPagesRef.current(pages),
      }),
    ],
    content: "<p></p>",
    autofocus: "start",
    editorProps: {
      ...CARET_SCROLL,
      attributes: { class: "doc", lang: "de-CH", spellcheck: "true" },
    },
  });

  // Zum Testen im Browser (nur im Entwicklungsmodus): window.__editor
  useEffect(() => {
    if (!import.meta.env.DEV || !editor) return;
    void import("./devtools").then((m) => m.installDevtools(editor, () => setupRef.current));
  }, [editor]);

  // Andere Ränder oder Papier: Seiten neu rechnen
  useEffect(() => {
    editor?.commands.refreshPagination();
  }, [editor, setup]);

  return editor;
}
