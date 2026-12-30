import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { MAX_NOTE_START, NOTE_FORMATS, NOTE_FORMAT_LABELS, type NoteNumbering, type NoteSettings } from "../../editor/notes";
import { UnitBox } from "../ribbon/UnitBox";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Checkbox";
import { SecondaryButton } from "../ui/SecondaryButton";
import { Select } from "../ui/Select";
import "../ui/ConfirmDialog.css";
import "../link/LinkDialog.css";
import "./NoteDialog.css";

const FORMATS = NOTE_FORMATS.map((format) => ({ value: format, label: NOTE_FORMAT_LABELS[format] }));

/** Die Zählweise einer Art: Zahlenformat und erste Nummer */
function Numbering({ title, value, onChange }: { title: string; value: NoteNumbering; onChange: (value: NoteNumbering) => void }) {
  return (
    <>
      <div className="link-field">
        <span>Zahlenformat</span>
        <Select value={value.format} options={FORMATS} ariaLabel={`Zahlenformat der ${title}`} onChange={(format) => onChange({ ...value, format })} />
      </div>
      <UnitBox label="Beginnt bei" ariaLabel={`${title} beginnen bei`} value={value.start} min={1} max={MAX_NOTE_START} digits={0} onCommit={(start) => onChange({ ...value, start })} />
    </>
  );
}

/** Wie Word unter "Fußnoten- und Endnotenoptionen": womit gezählt wird, ab wann und ob jede Seite neu beginnt */
export function NoteDialog({ value, onApply, onClose }: { value: NoteSettings; onApply: (value: NoteSettings) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  const card = useRef<HTMLFormElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    card.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onApply(draft);
  };

  return createPortal(
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="confirm-card note-card" role="dialog" aria-modal="true" aria-label="Zählweise der Fuß- und Endnoten" onSubmit={submit} ref={card} tabIndex={-1}>
        <h2 className="confirm-title">Zählweise</h2>
        <fieldset className="note-part">
          <legend>Fußnoten</legend>
          <Numbering title="Fußnoten" value={draft.foot} onChange={(foot) => setDraft((d) => ({ ...d, foot }))} />
          <Checkbox label="Auf jeder Seite neu beginnen" checked={draft.foot.restartEachPage} onChange={(restartEachPage) => setDraft((d) => ({ ...d, foot: { ...d.foot, restartEachPage } }))} />
        </fieldset>
        <fieldset className="note-part">
          <legend>Endnoten</legend>
          <Numbering title="Endnoten" value={draft.end} onChange={(end) => setDraft((d) => ({ ...d, end }))} />
        </fieldset>
        <div className="confirm-actions">
          <SecondaryButton onClick={onClose}>Abbrechen</SecondaryButton>
          <Button type="submit">Übernehmen</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
