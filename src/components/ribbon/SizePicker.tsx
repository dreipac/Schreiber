import { useState } from "react";

interface SizePickerProps {
  cols: number;
  rows: number;
  /** Beschriftung unter dem Raster, solange man nichts überfährt */
  idle: string;
  label: (cols: number, rows: number) => string;
  disabled?: (cols: number, rows: number) => boolean;
  onPick: (rows: number, cols: number) => void;
}

/** Auswahl einer Größe: Man fährt über das Raster und klickt auf die Größe */
export function SizePicker({ cols, rows, idle, label, disabled, onPick }: SizePickerProps) {
  const [hover, setHover] = useState<{ rows: number; cols: number }>({ rows: 0, cols: 0 });
  return (
    <div onMouseLeave={() => setHover({ rows: 0, cols: 0 })}>
      <div className="tp-grid" style={{ gridTemplateColumns: `repeat(${cols}, 20px)` }}>
        {Array.from({ length: rows * cols }, (_, i) => {
          const row = Math.floor(i / cols) + 1;
          const col = (i % cols) + 1;
          return (
            <button
              key={i}
              type="button"
              className={`tp-cell${row <= hover.rows && col <= hover.cols ? " on" : ""}`}
              aria-label={label(col, row)}
              disabled={disabled?.(col, row)}
              onMouseEnter={() => setHover({ rows: row, cols: col })}
              onFocus={() => setHover({ rows: row, cols: col })}
              onClick={() => onPick(row, col)}
            />
          );
        })}
      </div>
      <div className="tp-label">{hover.rows ? label(hover.cols, hover.rows) : idle}</div>
    </div>
  );
}
