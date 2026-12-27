import { useEffect, useState } from "react";

/** Eingabefeld mit Zahl; übernimmt den Wert beim Verlassen oder mit Enter, aber nur, wenn er geändert wurde */
export function NumberField({ value, label, onCommit }: { value: string; label: string; onCommit: (text: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    if (text !== value) onCommit(text);
  };
  return (
    <input
      className="rb-input"
      aria-label={label}
      value={text}
      inputMode="decimal"
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          setText(value);
        }
      }}
    />
  );
}
