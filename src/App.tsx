import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TitleBar } from "./components/layout/TitleBar";
import { Backstage, BACKSTAGE_LEAVE_MS } from "./components/backstage/Backstage";
import { Ribbon } from "./components/ribbon/Ribbon";
import { Outline } from "./components/outline/Outline";
import { PageOverview } from "./components/pages/PageOverview";
import { StatusBar } from "./components/statusbar/StatusBar";
import { UpdateBanner } from "./components/update/UpdateBanner";
import { useUpdater } from "./lib/updater";
import { SearchPanel, type SearchRequest } from "./components/search/SearchPanel";
import { LinkDialog } from "./components/link/LinkDialog";
import { TabDialog } from "./components/tabs/TabDialog";
import { ConfirmDialog } from "./components/ui/ConfirmDialog";
import { useDocumentFile } from "./document/useDocumentFile";
import { openLink } from "./document/files";
import { EditorSurface } from "./editor/EditorSurface";
import { EMPTY_HEADER_FOOTER, HEADER_DISTANCE_TWIPS, PAGE_NUMBER_PRESETS, ZONES, hasContent, normalizeHeaderFooter, pairOfPage, updatePage, zones, type HeaderFooter, type HeaderFooterPart, type PartContent, type Zone } from "./editor/headerFooter";
import { DEFAULT_PAGE_SETUP, DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM, type PageSetup } from "./editor/page";
import { useAppScale } from "./lib/appScale";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { paginationKey } from "./editor/extensions/Pagination";
import { DEFAULT_STYLES, type DocStyles } from "./editor/styles";
import { useDocumentEditor } from "./editor/useDocumentEditor";
import { useHeaderFooterEditor } from "./editor/useHeaderFooterEditor";
import { useFootnoteEditor } from "./editor/useFootnoteEditor";
import { OPEN_FOOTNOTE, findFootnote } from "./editor/extensions/Footnote";
import type { Editor } from "@tiptap/react";
import "./App.css";

/** Ist das Fenster maximiert? Dann gibt es keine runden Ecken und keinen Rand. */
function useMaximized() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const win = getCurrentWindow();
    const update = () => void win.isMaximized().then(setMaximized);
    update();
    const unlisten = win.onResized(update);
    return () => void unlisten.then((off) => off());
  }, []);
  return maximized;
}

export default function App() {
  const maximized = useMaximized();
  const appRef = useRef<HTMLDivElement>(null);
  const [setup, setSetup] = useState<PageSetup>(DEFAULT_PAGE_SETUP);
  const [pages, setPages] = useState(1);
  const [styles, setStyles] = useState<DocStyles>(DEFAULT_STYLES);
  const [headerFooter, setHeaderFooter] = useState<HeaderFooter>(EMPTY_HEADER_FOOTER);
  const [hfEdit, setHfEdit] = useState<{ part: HeaderFooterPart; zone: Zone; page: number } | null>(null);
  const [heights, setHeights] = useState({ header: 0, footer: 0 });

  // Eine hohe Kopf- oder Fußzeile schiebt den Text nach innen, wie in Word: Der Text beginnt erst unter der Kopfzeile
  const layoutSetup = useMemo<PageSetup>(() => {
    const top = heights.header > 0 ? HEADER_DISTANCE_TWIPS + Math.ceil(heights.header * 15) : 0;
    const bottom = heights.footer > 0 ? HEADER_DISTANCE_TWIPS + Math.ceil(heights.footer * 15) : 0;
    return { ...setup, marginTop: Math.max(setup.marginTop, top), marginBottom: Math.max(setup.marginBottom, bottom) };
  }, [setup, heights]);
  const onHeights = useCallback((h: { header: number; footer: number }) => setHeights((old) => (Math.abs(old.header - h.header) < 0.01 && Math.abs(old.footer - h.footer) < 0.01 ? old : h)), []);

  // Fehler beim Einfügen oder Öffnen (z. B. ein Bild, das sich nicht lesen lässt) zeigt dieselbe Meldung wie die Dateibefehle
  const reportError = useRef<(message: string) => void>(() => undefined);
  const stylesRef = useRef(styles);
  stylesRef.current = styles;
  const editor = useDocumentEditor({ setup: layoutSetup, onPages: setPages, onError: (message) => reportError.current(message), getStyles: () => stylesRef.current });
  // Zum Drucken: Kopf- und Fußzeile schließen, damit die Seiten so dastehen, wie sie gelten
  const printState = useRef({ setup: layoutSetup, pages, exit: () => {} });
  const preparePrint = useCallback(async () => {
    printState.current.exit();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const wrap = appRef.current?.querySelector<HTMLElement>(".pages-wrap");
    if (!wrap) throw new Error("Die Seiten sind nicht bereit.");
    return { wrap, setup: printState.current.setup, pages: printState.current.pages };
  }, []);
  const doc = useDocumentFile({ editor, setup, setSetup, headerFooter, setHeaderFooter, styles, setStyles, preparePrint });
  reportError.current = (message) => void doc.fail("Das hat nicht geklappt", message);

  // Vor einem Update (Neustart) wird nach ungespeicherten Änderungen gefragt
  const { setGuard } = useUpdater();
  useEffect(() => setGuard(doc.confirmLeave), [setGuard, doc.confirmLeave]);

  // Neue Formatvorlagen ändern Größen und Zeilenhöhen: die Seiten werden danach neu gerechnet
  const onStylesChange = useCallback(
    (next: DocStyles) => {
      setStyles(next);
      requestAnimationFrame(() => editor?.commands.refreshPagination());
    },
    [editor],
  );

  // Nummern der Überschriften im Inhaltsverzeichnis folgen den Formatvorlagen (auch beim Öffnen eines Dokuments)
  useEffect(() => {
    editor?.commands.refreshTableOfContents();
  }, [editor, styles]);

  const exitEdit = useCallback(() => {
    setHfEdit(null);
    // Ein Teil ohne Inhalt gilt als nicht vorhanden (und schiebt den Text nicht)
    setHeaderFooter(normalizeHeaderFooter);
    // Ohne Scrollen: Die Schreibmarke steht irgendwo im Text, die Ansicht soll bleiben, wo sie ist
    editor?.commands.focus(null, { scrollIntoView: false });
  }, [editor]);
  // Fußnoten: Welche gerade geschrieben wird; eine neue (oder ein Klick auf ihre Nummer) meldet der Editor
  const [noteEdit, setNoteEdit] = useState<string | null>(null);
  const exitNote = useCallback(() => {
    setNoteEdit(null);
    editor?.commands.focus(null, { scrollIntoView: false });
  }, [editor]);
  useEffect(() => {
    if (!editor) return;
    const open = ({ transaction }: { transaction: { getMeta: (key: string) => unknown } }) => {
      const fid = transaction.getMeta(OPEN_FOOTNOTE);
      if (typeof fid === "string") setNoteEdit(fid);
    };
    // Geht es im Text weiter (etwa nach einem Befehl aus dem Menüband), ist das Feld zu
    const close = () => setNoteEdit(null);
    editor.on("transaction", open);
    editor.on("focus", close);
    return () => {
      editor.off("transaction", open);
      editor.off("focus", close);
    };
  }, [editor]);
  /** Aus der Fußnote unten auf der Seite: die Schreibmarke kommt hinter ihre Zahl, dorthin führt "Fertig" zurück */
  const openNote = useCallback(
    (fid: string) => {
      const found = editor && findFootnote(editor.state.doc, fid);
      if (!editor || !found) return;
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, found.pos + 1)));
      setNoteEdit(fid);
    },
    [editor],
  );
  const deleteNote = useCallback(
    (fid: string) => {
      const found = editor && findFootnote(editor.state.doc, fid);
      setNoteEdit(null);
      if (!editor || !found) return;
      editor.view.dispatch(editor.state.tr.delete(found.pos, found.pos + found.node.nodeSize));
      editor.commands.focus(null, { scrollIntoView: false });
    },
    [editor],
  );
  // Kopf- oder Fußzeile und Fußnote werden nie zugleich bearbeitet
  useEffect(() => {
    if (hfEdit) setNoteEdit(null);
  }, [hfEdit]);
  const noteEditor = useFootnoteEditor({ main: editor, editing: noteEdit, onExit: exitNote });
  printState.current = {
    setup: layoutSetup,
    pages,
    exit: () => {
      if (hfEdit) exitEdit();
      if (noteEdit) setNoteEdit(null);
    },
  };
  const hfEditor = useHeaderFooterEditor({
    editing: hfEdit,
    content: hfEdit ? (pairOfPage(headerFooter, hfEdit.page)[hfEdit.part]?.[hfEdit.zone] ?? null) : null,
    pages,
    onChange: (part, zone, content) =>
      setHeaderFooter((hf) => updatePage(hf, hfEdit?.page ?? 0, (pair) => ({ [part]: { ...(pair[part] ?? zones({})), [zone]: content } as PartContent }))),
    onExit: exitEdit,
    onMove: (direction) => setHfEdit((at) => (at ? { ...at, zone: ZONES[(ZONES.indexOf(at.zone) + direction + ZONES.length) % ZONES.length] } : at)),
  });

  // Der Text ist gesperrt, solange Kopf- oder Fußzeile bearbeitet wird
  useEffect(() => {
    editor?.setEditable(hfEdit === null, false);
  }, [editor, hfEdit]);

  const hfActions = useMemo(
    () => ({
      editing: hfEdit,
      hasHeader: hasContent(headerFooter.header) || hasContent(headerFooter.first?.header ?? null),
      hasFooter: hasContent(headerFooter.footer) || hasContent(headerFooter.first?.footer ?? null),
      differentFirst: !!headerFooter.first,
      toggleFirst: () =>
        setHeaderFooter((hf) => {
          if (!hf.first) return { ...hf, first: { header: null, footer: null } };
          const { first: _dropped, ...rest } = hf;
          return rest;
        }),
      // Geöffnet wird die Kopf- oder Fußzeile, die auf den meisten Seiten steht (wenn es mehr als eine Seite gibt)
      edit: (part: HeaderFooterPart, zone: Zone = "left") => setHfEdit((at) => ({ part, zone, page: at?.page ?? (headerFooter.first && pages > 1 ? 1 : 0) })),
      close: exitEdit,
      remove: (part: HeaderFooterPart) => setHeaderFooter((hf) => ({ ...hf, [part]: null, ...(hf.first ? { first: { ...hf.first, [part]: null } } : {}) })),
      applyPreset: (id: string) => {
        const preset = PAGE_NUMBER_PRESETS.find((p) => p.id === id);
        if (!preset) return;
        setHfEdit(null);
        setHeaderFooter((hf) => ({ ...hf, [preset.part]: preset.content }));
      },
    }),
    [hfEdit, headerFooter, exitEdit, pages],
  );
  // Die Gliederung links: Die Wahl bleibt auf diesem Rechner erhalten
  const [outlineOpen, setOutlineOpen] = useState(() => {
    try {
      return localStorage.getItem("outlineOpen") !== "false";
    } catch {
      return true;
    }
  });
  const toggleOutline = useCallback(() => {
    setOutlineOpen((open) => {
      try {
        localStorage.setItem("outlineOpen", String(!open));
      } catch {
        /* nicht speicherbar: gilt nur jetzt */
      }
      return !open;
    });
  }, []);
  // Seitenübersicht: aus, bis man sie einschaltet (Reiter "Ansicht" oder Seitenzahl unten)
  const [overviewOpen, setOverviewOpen] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const toggleOverview = useCallback(() => {
    if (!overviewOpen) {
      // Die Blätter zeigen die Seiten, wie sie gelten: ohne offene Kopfzeile, Fußnote oder Suche
      printState.current.exit();
      setSearch(null);
    } else editor?.commands.focus(null, { scrollIntoView: false });
    setOverviewOpen(!overviewOpen);
  }, [overviewOpen, editor]);
  const closeOverview = useCallback(() => {
    setOverviewOpen(false);
    editor?.commands.focus(null, { scrollIntoView: false });
  }, [editor]);
  const openPage = useCallback(
    (page: number) => {
      setOverviewOpen(false);
      const surface = appRef.current?.querySelector<HTMLElement>(".workspace");
      const sheet = appRef.current?.querySelectorAll<HTMLElement>(".workspace .page-bg")[page];
      if (!editor || !surface || !sheet) return;
      const start = paginationKey.getState(editor.state)?.starts[page];
      if (start !== undefined) editor.view.dispatch(editor.state.tr.setSelection(Selection.near(editor.state.doc.resolve(start))));
      editor.commands.focus(null, { scrollIntoView: false });
      surface.scrollTop += sheet.getBoundingClientRect().top - surface.getBoundingClientRect().top - (surface.querySelector<HTMLElement>(".ruler-bar")?.offsetHeight ?? 0);
    },
    [editor],
  );
  // Wird eine Kopfzeile oder Fußnote geöffnet (etwa aus dem Menüband), macht die Übersicht Platz
  useEffect(() => {
    if (hfEdit || noteEdit) setOverviewOpen(false);
  }, [hfEdit, noteEdit]);
  // Unter der Übersicht ist nichts bedienbar
  useEffect(() => {
    const covered = Array.from(mainRef.current?.children ?? []).filter((el) => !el.matches(".overview"));
    covered.forEach((el) => el.toggleAttribute("inert", overviewOpen));
    return () => covered.forEach((el) => el.removeAttribute("inert"));
  }, [overviewOpen]);

  const [fileOpen, setFileOpen] = useState(false);
  /** Die Datei-Ansicht blendet noch aus: sichtbar, aber schon nicht mehr bedienbar */
  const [fileLeaving, setFileLeaving] = useState(false);

  // Lineal über dem Text (Reiter "Ansicht"); die Wahl bleibt erhalten
  const [showRuler, setShowRulerState] = useState(() => {
    try {
      return localStorage.getItem("showRuler") !== "false";
    } catch {
      return true;
    }
  });
  const setShowRuler = useCallback((show: boolean) => {
    setShowRulerState(show);
    try {
      localStorage.setItem("showRuler", String(show));
    } catch {
      /* nicht speicherbar: gilt nur jetzt */
    }
  }, []);
  // Die Oberfläche ist je nach Einstellung kleiner oder größer als das Fenster sonst; das Dokument gleicht es aus und bleibt auf
  // dem Papier so groß, wie sein Zoom sagt (100 % ist die Größe in Word)
  const { factor: uiFactor } = useAppScale();

  // Zoom der Ansicht (Statusleiste oder Strg + Mausrad). Die Mitte der sichtbaren Fläche bleibt beim Zoomen an ihrer Stelle.
  const [zoom, setZoomState] = useState(DEFAULT_ZOOM);
  const setZoom = useCallback((value: number) => setZoomState(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100))), []);
  const previousZoom = useRef(DEFAULT_ZOOM);
  useLayoutEffect(() => {
    const surface = appRef.current?.querySelector<HTMLElement>(".workspace");
    const ratio = zoom / previousZoom.current;
    previousZoom.current = zoom;
    if (surface && ratio !== 1) surface.scrollTop = (surface.scrollTop + surface.clientHeight / 2) * ratio - surface.clientHeight / 2;
  }, [zoom]);
  useEffect(() => {
    const surface = appRef.current?.querySelector<HTMLElement>(".workspace");
    if (!surface) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoomState((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((z - Math.sign(e.deltaY) * 0.05) * 100) / 100)));
    };
    surface.addEventListener("wheel", onWheel, { passive: false });
    return () => surface.removeEventListener("wheel", onWheel);
  }, []);
  /** Mit welcher Seite die Datei-Ansicht beginnt: Optionen, wenn der Hinweis auf ein Update sie öffnet; sonst Start */
  const [fileStart, setFileStart] = useState<"options" | null>(null);
  const closeFile = useCallback(() => {
    setFileOpen(false);
    setFileStart(null);
    // Wer weniger Bewegung eingestellt hat, sieht sie ohne Umweg verschwinden
    setFileLeaving(!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (!fileLeaving) return;
    const done = window.setTimeout(() => setFileLeaving(false), BACKSTAGE_LEAVE_MS);
    return () => window.clearTimeout(done);
  }, [fileLeaving]);

  // Die Seitenvorschau zeigt die Fußnoten, wie sie gedruckt werden: nicht eine, an der gerade geschrieben wird
  useEffect(() => {
    if (fileOpen) setNoteEdit(null);
  }, [fileOpen]);

  // Solange die Datei-Ansicht offen ist, bleibt der Rest für Tastatur und Maus unerreichbar
  useEffect(() => {
    const rest = Array.from(appRef.current?.children ?? []).filter((el) => !el.matches("header, .backstage"));
    rest.forEach((el) => el.toggleAttribute("inert", fileOpen));
    return () => rest.forEach((el) => el.removeAttribute("inert"));
  }, [fileOpen]);

  // Suchen und Ersetzen
  const [search, setSearch] = useState<SearchRequest | null>(null);
  const openSearch = useCallback(
    (replace: boolean) => {
      // Gesucht wird im Text; eine offene Kopf- oder Fußzeile wird dafür geschlossen
      printState.current.exit();
      setFileOpen(false);
      setOverviewOpen(false);
      setSearch((old) => ({ replace, serial: (old?.serial ?? 0) + 1 }));
    },
    [],
  );
  const closeSearch = useCallback(() => setSearch(null), []);
  const asking = doc.question !== null;
  // Link einfügen oder ändern: im Text oder in dem Platzhalter, der gerade bearbeitet wird
  const [linkIn, setLinkIn] = useState<Editor | null>(null);
  const linkTarget = hfEdit ? hfEditor : noteEdit ? noteEditor : editor;
  const openLinkDialog = useCallback(() => setLinkIn(linkTarget), [linkTarget]);
  const closeLinkDialog = useCallback(() => setLinkIn(null), []);
  // Tabstopps der Absätze im Text bearbeiten
  const [tabsIn, setTabsIn] = useState<Editor | null>(null);
  const openTabDialog = useCallback(() => setTabsIn(editor), [editor]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key !== "f" && key !== "h" && key !== "k") return;
      e.preventDefault();
      if (asking) return;
      if (key === "k") {
        if (!fileOpen) openLinkDialog();
      } else openSearch(key === "h");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSearch, openLinkDialog, asking, fileOpen]);
  // Links im Dokument öffnen nie im Fenster von Schreiber; Strg+Klick öffnet sie im Browser bzw. Mailprogramm
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.(".pages-wrap a[href]");
      if (!link) return;
      e.preventDefault();
      if (e.type === "click" && (e.ctrlKey || e.metaKey)) openLink(link.getAttribute("href") ?? "").catch((error) => reportError.current(String(error)));
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
    };
  }, []);

  return (
    <div ref={appRef} className={`app${maximized ? " maximized" : ""}`}>
      <TitleBar title={doc.name} state={doc.dirty ? "Nicht gespeichert" : doc.path ? "Gespeichert" : undefined} onSearch={() => openSearch(false)} />
      <Ribbon
        editor={editor}
        setup={setup}
        onSetup={setSetup}
        onSave={() => void doc.save()}
        onOpenFile={() => {
          setNoteEdit(null);
          setFileLeaving(false);
          setFileOpen(true);
        }}
        onError={(message) => reportError.current(message)}
        headerFooter={hfActions}
        hfEditor={hfEditor}
        noteEditor={noteEdit ? noteEditor : null}
        noteStyle={noteEdit && editor ? (findFootnote(editor.state.doc, noteEdit)?.node.attrs.end ? "endnote" : "footnote") : null}
        styles={styles}
        onStyles={onStylesChange}
        onLink={openLinkDialog}
        onTabs={openTabDialog}
        view={{ showRuler, onRuler: setShowRuler, outlineOpen, onOutline: toggleOutline, overviewOpen, onOverview: toggleOverview, zoom, onZoom: setZoom }}
      />
      <div className="main" ref={mainRef}>
      {outlineOpen && <Outline editor={editor} styles={styles} />}
      <EditorSurface
        editor={editor}
        setup={layoutSetup}
        pages={pages}
        hfEditor={hfEditor}
        headerFooter={headerFooter}
        styles={styles}
        editing={hfEdit}
        onEditPart={(part, page, zone) => setHfEdit({ part, zone, page })}
        onEditZone={(part, zone, page) => setHfEdit({ part, zone, page })}
        onExitEdit={exitEdit}
        onHeights={onHeights}
        noteEditor={noteEditor}
        editingNote={noteEdit}
        onEditNote={openNote}
        onExitNote={() => setNoteEdit(null)}
        onDoneNote={exitNote}
        onDeleteNote={deleteNote}
        onError={(message) => reportError.current(message)}
        zoom={zoom / uiFactor}
        showRuler={showRuler}
        onTabDialog={openTabDialog}
      />
      {linkIn && <LinkDialog editor={linkIn} onClose={closeLinkDialog} />}
      {tabsIn && <TabDialog editor={tabsIn} onClose={() => setTabsIn(null)} />}
      {search && editor && <SearchPanel editor={editor} request={search} onClose={closeSearch} />}
      {overviewOpen && editor && <PageOverview editor={editor} setup={layoutSetup} pages={pages} onClose={closeOverview} onOpenPage={openPage} />}
      </div>
      <StatusBar editor={editor} setup={setup} pages={pages} message={doc.status} outlineOpen={outlineOpen} onToggleOutline={toggleOutline} overviewOpen={overviewOpen} onToggleOverview={toggleOverview} zoom={zoom} onZoom={setZoom} onUpdate={() => {
        setFileStart("options");
        setFileLeaving(false);
        setFileOpen(true);
      }} />
      <UpdateBanner />
      {(fileOpen || fileLeaving) && <Backstage doc={doc} setup={setup} pages={pages} onClose={closeFile} start={fileStart ?? undefined} leaving={!fileOpen} />}
      {doc.question && <ConfirmDialog title={doc.question.title} message={doc.question.message} choices={doc.question.choices} onChoose={doc.answer} />}
    </div>
  );
}
