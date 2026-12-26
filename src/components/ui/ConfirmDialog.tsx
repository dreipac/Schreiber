import { useEffect, useRef } from "react";
import { Button } from "./Button";
import { SecondaryButton } from "./SecondaryButton";
import "./ConfirmDialog.css";

export interface ConfirmChoice {
  id: string;
  label: string;
  /** Hauptknopf (gefüllt) */
  primary?: boolean;
}

interface ConfirmDialogProps {
  title: string;
  message: string;
  choices: ConfirmChoice[];
  /** Wird mit der gewählten id aufgerufen; Esc und Klick daneben melden `cancel` */
  onChoose: (id: string) => void;
}

/** Kleine Rückfrage mit frei wählbaren Antworten, z. B. "Speichern / Nicht speichern / Abbrechen" */
export function ConfirmDialog({ title, message, choices, onChoose }: ConfirmDialogProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const buttons = ref.current?.querySelectorAll<HTMLButtonElement>("button");
    (ref.current?.querySelector<HTMLButtonElement>("button.btn") ?? buttons?.[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onChoose("cancel");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onChoose]);

  return (
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onChoose("cancel")}>
      <div className="confirm-card" role="alertdialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2 className="confirm-title">{title}</h2>
        <p className="confirm-message">{message}</p>
        <div className="confirm-actions">
          {choices.map((c) =>
            c.primary ? (
              <Button key={c.id} onClick={() => onChoose(c.id)}>
                {c.label}
              </Button>
            ) : (
              <SecondaryButton key={c.id} onClick={() => onChoose(c.id)}>
                {c.label}
              </SecondaryButton>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
