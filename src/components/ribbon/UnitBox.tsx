import { useEffect, useRef, useState } from "react";

interface UnitBoxProps {
  /** Wert in der Einheit des Feldes (z. B. cm oder pt) */
  value: number;
  /** Wird mit dem gültigen, begrenzten und gerundeten Wert aufgerufen, schon beim Tippen */
  onCommit: (value: number) => void;
  min: number;
  max: number;
  /** Nachkommastellen, auf die gerundet wird */
  digits?: number;
  /** Schritt der Pfeiltasten hoch und runter */
  step?: number;
  /** Beschriftung im Feld vor dem Wert, z. B. "Links" */
  label?: string;
  /** Einheit hinter dem Wert, z. B. "cm" */
  unit?: string;
  ariaLabel: string;
  disabled?: boolean;
}

/** Zentimeter immer mit zwei Stellen, Punkt nur mit den nötigen ("12", "10,5") */
const format = (v: number, digits: number) => (digits === 2 ? v.toFixed(2) : String(+v.toFixed(digits))).replace(".", ",");

/** Liest eine Zahl mit Komma oder Punkt und einer eventuellen Einheit dahinter ("1,5 cm"); null, wenn es keine Zahl ist */
function parse(text: string): number | null {
  const n = parseFloat(text.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * Zahlenfeld mit Beschriftung und Einheit für die Maße der Formatvorlage. Was man tippt, gilt sofort (die Vorschau folgt); Pfeil
 * hoch und runter ändert den Wert schrittweise, Esc stellt den Wert von vorher wieder her.
 */
export function UnitBox({ value, onCommit, min, max, digits = 2, step = 1, label, unit, ariaLabel, disabled }: UnitBoxProps) {
  const [text, setText] = useState(format(value, digits));
  const [editing, setEditing] = useState(false);
  /** Wert beim Betreten des Feldes, für Esc */
  const before = useRef(value);

  useEffect(() => {
    if (!editing) setText(format(value, digits));
  }, [value, digits, editing]);

  const fit = (n: number) => {
    const factor = 10 ** digits;
    return Math.round(Math.min(max, Math.max(min, n)) * factor) / factor;
  };
  const onText = (next: string) => {
    setText(next);
    const n = parse(next);
    if (n !== null) onCommit(fit(n));
  };

  return (
    <label className={`unit-box${disabled ? " disabled" : ""}`}>
      {label && <span className="unit-label">{label}</span>}
      <input
        className="unit-input"
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        style={{ width: `${Math.max(digits === 2 ? 5 : 3, text.length + 0.5)}ch` }}
        value={text}
        disabled={disabled}
        onFocus={(e) => {
          before.current = value;
          setEditing(true);
          e.currentTarget.select();
        }}
        onChange={(e) => onText(e.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const next = fit((parse(text) ?? value) + (e.key === "ArrowUp" ? step : -step));
            onText(format(next, digits));
          } else if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape" && editing) {
            // Esc verwirft die Eingabe im Feld, schließt aber nicht den Dialog
            e.stopPropagation();
            onCommit(before.current);
            e.currentTarget.blur();
          }
        }}
      />
      {unit && <span className="unit-suffix">{unit}</span>}
    </label>
  );
}
