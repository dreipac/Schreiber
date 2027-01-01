import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Editor } from "@tiptap/core";
import { LEADER_LABELS, MAX_TAB_POS, TAB_KINDS, TAB_LABELS, TAB_LEADERS, cleanTabStops, withTab, withoutTab, type TabKind, type TabLeader, type TabStop } from "../../editor/tabs";
import { Button } from "../ui/Button";
import { SecondaryButton } from "../ui/SecondaryButton";
import "../ui/ConfirmDialog.css";
import "./TabDialog.css";

const CM = 567;
const cmText = (twips: number) => (twips / CM).toFixed(2).replace(".", ",");

/** Die Tabstopps des Absatzes an der Schreibmarke (bei mehreren Absätzen der erste) */
function stopsAt(editor: Editor): TabStop[] {
  let found: TabStop[] | null = null;
  const { from, to } = editor.state.selection;
  editor.state.doc.nodesBetween(from, to, (node) => {
    if (found) return false;
    if (node.type.name === "paragraph" || node.type.name === "heading") {
      found = cleanTabStops(node.attrs.tabStops) ?? [];
      return false;
    }
    return true;
  });
  return found ?? [];
}

/** Tabstopps setzen, ändern und löschen (Start → Absatz → Tabstopps; Doppelklick auf einen Stopp im Lineal) */
export function TabDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [draft, setDraft] = useState<TabStop[]>(() => stopsAt(editor));
  const [selected, setSelected] = useState<number | null>(draft[0]?.pos ?? null);
  const [text, setText] = useState(draft[0] ? cmText(draft[0].pos) : "");
  const [kind, setKind] = useState<TabKind>(draft[0]?.type ?? "left");
  const [leader, setLeader] = useState<TabLeader>(draft[0]?.leader ?? "none");
  const [error, setError] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const close = () => {
    onClose();
    editor.commands.focus();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const choose = (stop: TabStop) => {
    setSelected(stop.pos);
    setText(cmText(stop.pos));
    setKind(stop.type);
    setLeader(stop.leader);
    setError(false);
  };

  /** Übernimmt die Felder als Tabstopp in die Liste */
  const set = (): boolean => {
    const cm = parseFloat(text.replace(",", "."));
    const pos = Math.round(cm * CM);
    if (!Number.isFinite(cm) || pos <= 0 || pos > MAX_TAB_POS) {
      setError(true);
      return false;
    }
    setError(false);
    // Wurde die Stelle eines gewählten Stopps geändert, wandert er dorthin
    setDraft((old) => withTab(selected !== null && selected !== pos ? withoutTab(old, selected) : old, { pos, type: kind, leader }));
    setSelected(pos);
    return true;
  };

  const remove = () => {
    if (selected === null) return;
    const rest = withoutTab(draft, selected) ?? [];
    setDraft(rest);
    if (rest[0]) choose(rest[0]);
    else {
      setSelected(null);
      setText("");
    }
  };

  const clearAll = () => {
    setDraft([]);
    setSelected(null);
    setText("");
    field.current?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Eine eingetippte Stelle, die noch nicht festgelegt wurde, gilt mit
    let stops = draft;
    if (text.trim()) {
      const cm = parseFloat(text.replace(",", "."));
      const pos = Math.round(cm * CM);
      if (Number.isFinite(cm) && pos > 0 && pos <= MAX_TAB_POS && !draft.some((s) => s.pos === pos && s.type === kind && s.leader === leader)) {
        stops = withTab(selected !== null && selected !== pos ? withoutTab(draft, selected) : draft, { pos, type: kind, leader });
      } else if (!Number.isFinite(cm) || pos <= 0 || pos > MAX_TAB_POS) return setError(true);
    }
    editor.chain().focus().changeTabStops(() => (stops.length ? stops : null)).run();
    onClose();
  };

  return (
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="confirm-card tab-card" role="dialog" aria-modal="true" aria-label="Tabstopps" onSubmit={submit}>
        <h2 className="confirm-title">Tabstopps</h2>
        <div className="tab-body">
          <div className="tab-col">
            <label className="link-field">
              <span>Position in cm</span>
              <input
                ref={field}
                value={text}
                inputMode="decimal"
                spellCheck={false}
                aria-invalid={error}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && text.trim()) {
                    e.preventDefault();
                    set();
                  }
                }}
              />
            </label>
            <div className="tab-list" role="listbox" aria-label="Vorhandene Tabstopps">
              {draft.length === 0 && <p className="tab-empty">Keine eigenen Tabstopps. Es gelten die Standardabstände (1,27 cm).</p>}
              {draft.map((stop) => (
                <button key={stop.pos} type="button" role="option" aria-selected={stop.pos === selected} className={stop.pos === selected ? "active" : undefined} onClick={() => choose(stop)}>
                  <span>{cmText(stop.pos)} cm</span>
                  <span className="tab-kind">
                    {TAB_LABELS[stop.type]}
                    {stop.leader !== "none" ? ` · ${LEADER_LABELS[stop.leader].split(" ")[0]}` : ""}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="tab-col">
            <fieldset className="tab-radios">
              <legend>Art</legend>
              {TAB_KINDS.map((k) => (
                <label key={k}>
                  <input type="radio" name="tab-kind" checked={kind === k} onChange={() => setKind(k)} />
                  {TAB_LABELS[k]}
                </label>
              ))}
            </fieldset>
            <fieldset className="tab-radios">
              <legend>Füllzeichen</legend>
              {TAB_LEADERS.map((l) => (
                <label key={l}>
                  <input type="radio" name="tab-leader" checked={leader === l} onChange={() => setLeader(l)} />
                  {LEADER_LABELS[l]}
                </label>
              ))}
            </fieldset>
          </div>
        </div>
        <p className="link-error" aria-live="polite">
          {error ? `Gib eine Position zwischen 0 und ${cmText(MAX_TAB_POS)} cm ein.` : ""}
        </p>
        <div className="tab-tools">
          <SecondaryButton onClick={set}>Festlegen</SecondaryButton>
          <SecondaryButton onClick={remove} disabled={selected === null}>
            Löschen
          </SecondaryButton>
          <SecondaryButton onClick={clearAll} disabled={draft.length === 0}>
            Alle löschen
          </SecondaryButton>
        </div>
        <div className="confirm-actions">
          <SecondaryButton onClick={close}>Abbrechen</SecondaryButton>
          <Button type="submit">OK</Button>
        </div>
      </form>
    </div>
  );
}
