import type { ReactNode } from "react";
import "./Segment.css";

interface SegmentProps<T extends string | number | null> {
  ariaLabel: string;
  /** Sichtbare Beschriftung im Feld, wenn die Auswahl nicht für sich spricht */
  label?: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}

/** Umschalter: alle Möglichkeiten nebeneinander, eine davon gewählt */
export function Segment<T extends string | number | null>({ ariaLabel, label, options, value, onChange, disabled }: SegmentProps<T>) {
  return (
    <div className="seg" role="group" aria-label={ariaLabel}>
      {label && <span className="seg-label">{label}</span>}
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={o.value === value ? "active" : undefined} aria-pressed={o.value === value} disabled={disabled} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
