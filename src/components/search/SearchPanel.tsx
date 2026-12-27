import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDown, ChevronRight, ChevronUp, X } from "lucide-react";
import { searchKey } from "../../editor/extensions/Search";
import { Checkbox } from "../ui/Checkbox";
import { SecondaryButton } from "../ui/SecondaryButton";
import "./SearchPanel.css";

export interface SearchRequest {
  /** Mit der Zeile zum Ersetzen */
  replace: boolean;
  /** Zählt jeden Aufruf, damit ein zweites Strg+F wieder ins Suchfeld springt */
  serial: number;
}

interface SearchPanelProps {
  editor: Editor;
  request: SearchRequest;
  onClose: () => void;
}

/** Suchen und Ersetzen: eine Karte oben rechts über den Seiten (in Word Strg+F und Strg+H) */
export function SearchPanel({ editor, request, onClose }: SearchPanelProps) {
  const [query, setQuery] = useState(() => {
    // Markierter Text ist der Vorschlag, solange er in eine Zeile passt
    const { from, to } = editor.state.selection;
    const marked = editor.state.doc.textBetween(from, to, "\n");
    return marked.includes("\n") || marked.length > 100 ? "" : marked;
  });
  const [replacement, setReplacement] = useState("");
  const [replaceOpen, setReplaceOpen] = useState(request.replace);
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const found = useEditorState({
    editor,
    selector: ({ editor }) => {
      const search = searchKey.getState(editor.state);
      return { count: search?.matches.length ?? 0, current: search?.current ?? -1 };
    },
  });

  useEffect(() => {
    if (request.replace) setReplaceOpen(true);
    input.current?.focus();
    input.current?.select();
  }, [request]);

  /** Die gewählte Fundstelle in die Mitte der Fläche rücken */
  const reveal = () => requestAnimationFrame(() => editor.view.dom.querySelector(".search-current")?.scrollIntoView({ block: "center" }));

  useEffect(() => {
    editor.commands.setSearch(query, { matchCase, wholeWord });
    reveal();
    // reveal liest nur den Editor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, query, matchCase, wholeWord]);

  // Beim Schließen die Hervorhebungen entfernen
  useEffect(() => () => void (!editor.isDestroyed && editor.commands.setSearch("", { matchCase: false, wholeWord: false })), [editor]);

  /** Schließt; die gewählte Fundstelle bleibt markiert */
  const close = () => {
    const search = searchKey.getState(editor.state);
    const match = search?.matches[search.current];
    onClose();
    if (match) editor.chain().setTextSelection(match).focus(undefined, { scrollIntoView: false }).run();
    else editor.commands.focus(undefined, { scrollIntoView: false });
  };

  const step = (direction: 1 | -1) => {
    editor.commands.searchStep(direction);
    reveal();
  };
  const replace = () => {
    editor.commands.replaceMatch(replacement);
    reveal();
  };
  const replaceAll = () => {
    editor.commands.replaceAllMatches(replacement);
    // Zurück in den Text, damit Strg+Z gleich alles zurücknimmt
    editor.commands.focus(undefined, { scrollIntoView: false });
  };

  // Escape schließt die Suche, egal wo die Tastatur gerade steht. Vor dem Editor (der Escape selbst verbraucht), aber nach
  // allem, was darüber liegt: Dialoge, Menüs, das Zuschneiden eines Bildes
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".backstage, .confirm-card, .rb-pop, .img-box.cropping, .shape-draw")) return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const count = !query ? "" : found.count === 0 ? "Nichts gefunden" : `${found.current + 1} von ${found.count}`;

  return (
    <div className="search-panel" role="search" aria-label="Suchen und Ersetzen">
      <div className="search-row">
        <button type="button" className="icon-btn" aria-label="Ersetzen ein- oder ausblenden" aria-expanded={replaceOpen} title="Ersetzen (Strg+H)" onClick={() => setReplaceOpen((open) => !open)}>
          {replaceOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button>
        <input
          ref={input}
          className="search-input"
          type="text"
          placeholder="Suchen"
          aria-label="Suchen"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), step(e.shiftKey ? -1 : 1))}
        />
        <button type="button" className="icon-btn" aria-label="Vorige Fundstelle" title="Vorige (Umschalt+Eingabe)" disabled={!found.count} onClick={() => step(-1)}>
          <ChevronUp size={16} />
        </button>
        <button type="button" className="icon-btn" aria-label="Nächste Fundstelle" title="Nächste (Eingabe)" disabled={!found.count} onClick={() => step(1)}>
          <ChevronDown size={16} />
        </button>
        <button type="button" className="icon-btn" aria-label="Schließen" title="Schließen (Esc)" onClick={close}>
          <X size={16} />
        </button>
      </div>
      {replaceOpen && (
        <>
          <div className="search-row indented">
            <input
              className="search-input"
              type="text"
              placeholder="Ersetzen durch"
              aria-label="Ersetzen durch"
              spellCheck={false}
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), replace())}
            />
          </div>
          <div className="search-row indented actions">
            <SecondaryButton disabled={!found.count} onClick={replace}>
              Ersetzen
            </SecondaryButton>
            <SecondaryButton disabled={!found.count} onClick={replaceAll}>
              Alle ersetzen
            </SecondaryButton>
          </div>
        </>
      )}
      <div className="search-row indented options">
        <Checkbox checked={matchCase} onChange={setMatchCase} label="Groß/klein beachten" />
        <Checkbox checked={wholeWord} onChange={setWholeWord} label="Ganzes Wort" />
      </div>
      <div className="search-count indented" aria-live="polite">
        {count}
      </div>
    </div>
  );
}
