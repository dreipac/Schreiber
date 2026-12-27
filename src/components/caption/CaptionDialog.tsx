import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/core";
import { CAPTION_LABELS, insertCaptionAt, nextCaptionNumber } from "../../editor/extensions/Captions";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { SecondaryButton } from "../ui/SecondaryButton";
import "../ui/ConfirmDialog.css";
import "../link/LinkDialog.css";
import "./CaptionDialog.css";

/** Wo die Beschriftung hinkommt: zwischen zwei Blöcken (hinter dem Bild) und wie sie steht */
export interface CaptionTarget {
  pos: number;
  align?: "left" | "center" | "right";
}

/**
 * "Beschriftung einfügen" (Rechtsklick auf ein Bild): Bezeichnung und Text. Die Beschriftung steht danach unter dem Bild, mit
 * einer Zahl, die sich selbst zählt; ein Abbildungsverzeichnis im Dokument nimmt sie von selbst mit auf.
 */
export function CaptionDialog({ editor, target, onClose }: { editor: Editor; target: CaptionTarget; onClose: () => void }) {
  const [label, setLabel] = useState<string>(CAPTION_LABELS[0]);
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const number = nextCaptionNumber(editor.state.doc, label, target.pos);

  const close = () => {
    onClose();
    editor.commands.focus();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    field.current?.focus();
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
    onClose();
    insertCaptionAt(editor.view, target.pos, label, text, target.align);
  };

  return createPortal(
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="confirm-card caption-card" role="dialog" aria-modal="true" aria-label="Beschriftung" onSubmit={submit}>
        <h2 className="confirm-title">Beschriftung einfügen</h2>
        <div className="link-field">
          <span>Bezeichnung</span>
          <Select value={label} options={CAPTION_LABELS.map((l) => ({ value: l as string, label: l }))} ariaLabel="Bezeichnung" onChange={setLabel} />
        </div>
        <label className="link-field">
          <span>Beschriftung</span>
          <input ref={field} value={text} placeholder="z. B. Titelbild" onChange={(e) => setText(e.target.value)} />
        </label>
        <p className="caption-preview" aria-live="polite">
          <span>Vorschau</span>
          <em>{`${label} ${number}: ${text.trim()}`}</em>
        </p>
        <div className="confirm-actions">
          <SecondaryButton onClick={close}>Abbrechen</SecondaryButton>
          <Button type="submit">Einfügen</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
