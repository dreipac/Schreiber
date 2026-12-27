import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Editor } from "@tiptap/core";
import { linkFromInput } from "../../editor/links";
import { Button } from "../ui/Button";
import { SecondaryButton } from "../ui/SecondaryButton";
import "../ui/ConfirmDialog.css";
import "./LinkDialog.css";

/** Was beim Öffnen unter der Schreibmarke liegt: der ganze Link, die Auswahl oder nichts */
function target(editor: Editor) {
  if (editor.state.selection.empty && editor.isActive("link")) editor.commands.extendMarkRange("link");
  const { from, to, $from, $to } = editor.state.selection;
  return {
    from,
    to,
    /** Über mehrere Absätze hinweg bleibt der Text, wie er ist; nur das Ziel wird gesetzt */
    oneBlock: $from.sameParent($to),
    text: editor.state.doc.textBetween(from, to, " "),
    href: (editor.getAttributes("link").href as string | undefined) ?? "",
  };
}

/** Link einfügen, ändern oder entfernen (Einfügen → Link, Strg+K) */
export function LinkDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [at] = useState(() => target(editor));
  const [text, setText] = useState(at.text);
  const [address, setAddress] = useState(at.href.replace(/^mailto:/, ""));
  const [error, setError] = useState(false);
  const addressField = useRef<HTMLInputElement>(null);

  const close = () => {
    onClose();
    editor.commands.focus();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    addressField.current?.focus();
    addressField.current?.select();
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
    const href = linkFromInput(address);
    if (!href) return setError(true);
    const shown = text.trim() ? text : address.trim();
    const chain = editor.chain().focus().setTextSelection({ from: at.from, to: at.to });
    if (at.oneBlock && (shown !== at.text || at.from === at.to)) {
      // Der neue Text behält die Formatierung der Stelle; der Link reicht genau über ihn
      const marks = editor.state.doc
        .resolve(at.from === at.to ? at.from : at.from + 1)
        .marks()
        .filter((m) => m.type.name !== "link")
        .map((m) => m.toJSON() as { type: string });
      chain.insertContent({ type: "text", text: shown, marks: [...marks, { type: "link", attrs: { href } }] }).run();
    } else chain.setMark("link", { href }).setTextSelection(at.to).run();
    onClose();
  };

  const remove = () => {
    editor.chain().focus().setTextSelection({ from: at.from, to: at.to }).unsetMark("link").setTextSelection(at.to).run();
    onClose();
  };

  return (
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="confirm-card" role="dialog" aria-modal="true" aria-label="Link" onSubmit={submit}>
        <h2 className="confirm-title">{at.href ? "Link bearbeiten" : "Link einfügen"}</h2>
        <label className="link-field">
          <span>Anzeigetext</span>
          <input value={at.oneBlock ? text : "(mehrere Absätze)"} disabled={!at.oneBlock} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="link-field">
          <span>Adresse</span>
          <input
            ref={addressField}
            value={address}
            placeholder="www.beispiel.ch oder name@beispiel.ch"
            spellCheck={false}
            aria-invalid={error}
            onChange={(e) => {
              setAddress(e.target.value);
              setError(false);
            }}
          />
        </label>
        <p className="link-error" aria-live="polite">
          {error ? "Gib eine Web-Adresse oder eine E-Mail-Adresse ein." : ""}
        </p>
        <div className="confirm-actions">
          {at.href && (
            <span className="link-remove">
              <SecondaryButton onClick={remove}>Link entfernen</SecondaryButton>
            </span>
          )}
          <SecondaryButton onClick={close}>Abbrechen</SecondaryButton>
          <Button type="submit">Übernehmen</Button>
        </div>
      </form>
    </div>
  );
}
