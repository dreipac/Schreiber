import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { X } from "lucide-react";
import { pageSheets } from "../../document/print";
import { deletePages } from "../../editor/pages";
import { paginationKey } from "../../editor/extensions/Pagination";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { Button } from "../ui/Button";
import { SecondaryButton } from "../ui/SecondaryButton";
import { Checkbox } from "../ui/Checkbox";
import "./PageOverview.css";

/** Breite eines kleinen Blattes in px */
const THUMB = 168;

interface PageOverviewProps {
  editor: Editor;
  setup: PageSetup;
  pages: number;
  onClose: () => void;
  /** Zur Seite `page` (ab 0) springen */
  onOpenPage: (page: number) => void;
}

interface ThumbProps {
  setup: PageSetup;
  index: number;
  /** Baut das Blatt; neu, wenn sich am Dokument etwas geändert hat */
  make: ((index: number) => HTMLElement) | null;
}

/** Ein Blatt in klein: dasselbe wie in der Druckvorschau, gebaut erst, wenn es in Sicht kommt */
function Thumb({ setup, index, make }: ThumbProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const width = twipsToPx(setup.width);
  const height = twipsToPx(setup.height);
  const scale = THUMB / width;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: "300px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const host = ref.current;
    if (!host || !near || !make) return;
    host.replaceChildren(make(index));
    return () => host.replaceChildren();
  }, [near, make, index]);

  return (
    <div style={{ width: THUMB, height: height * scale, overflow: "hidden" }}>
      <div ref={ref} style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
    </div>
  );
}

const count = (n: number) => (n === 1 ? "1 Seite" : `${n} Seiten`);

/**
 * Die Seitenübersicht: alle Seiten nebeneinander als kleine Blätter. Angekreuzte Seiten lassen sich löschen; ein
 * Doppelklick auf ein Blatt geht dorthin. Sie liegt über der Schreibfläche, bis man sie wieder schließt.
 */
export function PageOverview({ editor, setup, pages, onClose, onOpenPage }: PageOverviewProps) {
  const ref = useRef<HTMLElement>(null);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  /** Für Umschalt+Klick: die zuletzt angeklickte Seite */
  const last = useRef<number | null>(null);
  const [deleted, setDeleted] = useState(0);
  /** Der Zeiger oder Fokus steht auf "löschen": Die gewählten Blätter zeigen, dass sie verschwinden */
  const [aiming, setAiming] = useState(false);
  const [make, setMake] = useState<((index: number) => HTMLElement) | null>(null);
  const [revision, setRevision] = useState(0);
  const starts = paginationKey.getState(editor.state)?.starts ?? [0];

  // Ändert sich der Text oder der Umbruch, werden die Blätter neu gemacht; andere Seitenzahlen heißen neu wählen
  useEffect(() => {
    const changed = ({ transaction }: { transaction: { docChanged: boolean; getMeta: (key: typeof paginationKey) => unknown } }) => {
      if (transaction.docChanged) setChosen(new Set());
      if (transaction.docChanged || transaction.getMeta(paginationKey)) setRevision((r) => r + 1);
    };
    editor.on("transaction", changed);
    return () => void editor.off("transaction", changed);
  }, [editor]);

  useEffect(() => {
    // Zwei Bilder warten: Fußnoten, Kopf- und Fußzeilen zeichnet React erst nach dem Umbruch
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const wrap = document.querySelector<HTMLElement>(".workspace .pages-wrap");
        if (wrap) setMake(() => pageSheets(wrap, setup));
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [setup, pages, revision]);

  // Die Tastatur gehört der Übersicht: Sonst schriebe man unsichtbar im Text weiter
  useEffect(() => {
    editor.commands.blur();
    ref.current?.focus();
  }, [editor]);

  const toggle = (page: number, range: boolean) => {
    const on = !chosen.has(page);
    const from = range && last.current !== null ? Math.min(last.current, page) : page;
    const to = range && last.current !== null ? Math.max(last.current, page) : page;
    const next = new Set(chosen);
    for (let i = from; i <= to && i < starts.length; i++) on ? next.add(i) : next.delete(i);
    last.current = page;
    setChosen(next);
    setDeleted(0);
  };

  const selectAll = useCallback(() => {
    setChosen(new Set(starts.map((_, i) => i)));
    setDeleted(0);
  }, [starts]);

  const remove = useCallback(() => {
    if (!chosen.size) return;
    const tr = editor.state.tr;
    if (!deletePages(tr, paginationKey.getState(editor.state)?.starts ?? [0], chosen)) return;
    const n = chosen.size;
    editor.view.dispatch(tr);
    setDeleted(n);
    setAiming(false);
    ref.current?.focus();
  }, [editor, chosen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      // In Feldern (Suche, Menüband) und Dialogen gelten deren Tasten
      if (target.isContentEditable || target.closest("input:not([type=checkbox]), textarea, [role=dialog], [role=listbox]")) return;
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if (key === "escape") onClose();
      else if (ctrl && key === "z" && !e.shiftKey) editor.commands.undo();
      else if (ctrl && (key === "y" || key === "z")) editor.commands.redo();
      else if (ctrl && key === "a") selectAll();
      else if (key === "delete") remove();
      else return;
      if (ctrl && (key === "z" || key === "y")) setDeleted(0);
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, onClose, remove, selectAll]);

  const status = chosen.size ? `${count(chosen.size)} gewählt` : deleted ? `${count(deleted)} gelöscht` : "Kreuze an, was du löschen willst.";

  return (
    <section ref={ref} className={`overview${aiming ? " aiming" : ""}`} aria-label="Seitenübersicht" tabIndex={-1}>
      <header className="overview-bar">
        <h2 className="overview-title">Seitenübersicht</h2>
        <p className="overview-status" role="status">
          {status}
          {!chosen.size && deleted > 0 && (
            <button type="button" className="overview-undo" onClick={() => (editor.commands.undo(), setDeleted(0))}>
              Rückgängig
            </button>
          )}
        </p>
        <SecondaryButton onClick={chosen.size ? () => setChosen(new Set()) : selectAll}>{chosen.size ? "Auswahl aufheben" : "Alle wählen"}</SecondaryButton>
        <Button disabled={!chosen.size} onClick={remove} onMouseEnter={() => setAiming(true)} onMouseLeave={() => setAiming(false)} onFocus={() => setAiming(true)} onBlur={() => setAiming(false)}>
          {chosen.size > 1 ? `${count(chosen.size)} löschen` : "Seite löschen"}
        </Button>
        <button type="button" className="icon-btn" aria-label="Seitenübersicht schließen" title="Schließen (Esc)" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      <ol className="overview-grid">
        {Array.from({ length: pages }, (_, i) => {
          // Seiten, die nur für Fuß- oder Endnoten dazugekommen sind, haben keinen eigenen Text
          const own = i < starts.length;
          return (
            <li key={i} className={`overview-page${chosen.has(i) ? " chosen" : ""}`}>
              <div className="overview-paper" title={own ? "Anklicken wählt, Doppelklick geht zur Seite" : undefined} onClick={(e) => own && toggle(i, e.shiftKey)} onDoubleClick={() => onOpenPage(i)}>
                <Thumb setup={setup} index={i} make={make} />
              </div>
              <Checkbox label={`Seite ${i + 1}`} checked={chosen.has(i)} disabled={!own} title={own ? undefined : "Hier stehen nur Fuß- oder Endnoten. Die Seite verschwindet mit ihnen."} onChange={() => toggle(i, false)} />
              {!own && <span className="overview-hint">nur Noten</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
