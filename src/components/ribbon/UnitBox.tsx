import { useEffect, useState } from "react";

interface UnitBoxProps {
  /** Wert in der Einheit des Feldes (z. B. cm oder pt) */
  value: number;
  /** Wird mit dem gültigen, begrenzten und gerundeten Wert aufgerufen (Enter, Verlassen des Feldes) */
  onCommit: (value: number) => void;
  min: number;
  max: number;
  /** Nachkommastellen, auf die gerundet wird */
  digits?: number;
  /** Einheit hinter dem Wert, z. B. "cm" */
  unit: string;
  ariaLabel: string;
  disabled?: boolean;
}

const format = (v: number, digits: number) => v.toFixed(digits).replace(".", ",");

/** Liest eine Zahl mit Komma oder Punkt und einer eventuellen Einheit dahinter ("1,5 cm"); null, wenn es keine Zahl ist */
function parse(text: string): number | null {
  const n = parseFloat(text.trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Zahlenfeld mit Einheit für die Maße im Dialog der Formatvorlage: tippen und Enter oder das Feld verlassen */
export function UnitBox({ value, onCommit, min, max, digits = 2, unit, ariaLabel, disabled }: UnitBoxProps) {
  const [text, setText] = useState(format(value, digits));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setText(format(value, digits));
  }, [value, digits, editing]);

  const commit = () => {
    const n = parse(text);
    if (n !== null) {
      const factor = 10 ** digits;
      const clamped = Math.round(Math.min(max, Math.max(min, n)) * factor) / factor;
      onCommit(clamped);
      setText(format(clamped, digits));
    } else setText(format(value, digits));
    setEditing(false);
  };

  return (
    <label className={`unit-box${disabled ? " disabled" : ""}`}>
      <input
        className="unit-input"
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={text}
        disabled={disabled}
        onFocus={(e) => {
          setEditing(true);
          e.currentTarget.select();
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape" && editing) {
            // Esc verwirft die Eingabe im Feld, schließt aber nicht den Dialog
            e.stopPropagation();
            setText(format(value, digits));
            setEditing(false);
            e.currentTarget.blur();
          }
        }}
      />
      <span className="unit-suffix">{unit}</span>
    </label>
  );
}
