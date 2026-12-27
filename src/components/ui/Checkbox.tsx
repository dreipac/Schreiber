import type { ReactNode } from "react";
import "./Checkbox.css";

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
}

/**
 * Kontrollkästchen: ein echtes `input` (Tastatur, Screenreader), davor das gezeichnete Kästchen. Beim Einschalten füllt
 * es sich von der Mitte, dann zeichnet sich der Haken; beim Ausschalten geht zuerst der Haken.
 */
export function Checkbox({ checked, onChange, label, disabled, title }: CheckboxProps) {
  return (
    // mousedown: der Editor behält seine Auswahl
    <label className={`check${disabled ? " disabled" : ""}`} title={title} onMouseDown={(e) => e.preventDefault()}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="check-box" aria-hidden="true">
        <svg viewBox="0 0 16 16">
          <path d="M3.6 8.3 6.6 11.2 12.4 4.9" pathLength={1} />
        </svg>
      </span>
      <span className="check-label">{label}</span>
    </label>
  );
}
