import { useEffect, useRef } from "react";
import "./Ruler.css";

/** Die Einzüge eines Absatzes in Twips (567 = 1 cm), wie in den Formatvorlagen */
export interface Indents {
  indentLeft: number;
  indentRight: number;
  firstLine: number;
}

type Marker = "first" | "left" | "right";

interface RulerProps {
  /** Breite des Lineals, Beginn und Breite des Textbereichs in px */
  width: number;
  textLeft: number;
  textWidth: number;
  /** Wie viele px ein Zentimeter breit ist (96 dpi: 37,8; im Hauptfenster mal Zoom) */
  pxPerCm: number;
  /** Null: keine Marken (z. B. in Tabellen, wo die Spalte den Platz bestimmt) */
  indents: Indents | null;
  /** Wird beim Ziehen einer Marke aufgerufen; ohne diese Funktion zeigt das Lineal nur an */
  onChange?: (indents: Indents) => void;
}

const TWIPS_PER_CM = 567;
/** Schrittweite beim Ziehen und mit den Pfeiltasten: ein Viertel Zentimeter */
const STEP_CM = 0.25;

const LABELS: Record<Marker, string> = { first: "Erste Zeile", left: "Einzug links", right: "Einzug rechts" };
const cmText = (cm: number) => `${cm.toFixed(2).replace(".", ",")} cm`;

/**
 * Das Lineal: Zentimeter vom linken Rand des Textes aus gezählt, der Textbereich hell, dazu die drei Marken von Word: oben die
 * erste Zeile, unten der linke und der rechte Einzug.
 */
export function Ruler({ width, textLeft, textWidth, pxPerCm, indents, onChange }: RulerProps) {
  const root = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  // Das Ziehen hört auf dem Fenster zu; verschwindet das Lineal dabei, endet es
  useEffect(() => () => stop.current?.(), []);

  const toCm = (twips: number) => twips / TWIPS_PER_CM;
  const textCm = textWidth / pxPerCm;
  const first = Math.floor(-textLeft / pxPerCm);
  const last = Math.ceil((width - textLeft) / pxPerCm);
  const marks: { x: number; label?: number }[] = [];
  for (let c = first; c <= last; c++) {
    const x = textLeft + c * pxPerCm;
    if (c !== 0 && x > 0.45 * pxPerCm && x < width - 0.45 * pxPerCm) marks.push({ x, label: Math.abs(c) });
    const half = x + pxPerCm / 2;
    if (half > 2 && half < width - 2) marks.push({ x: half });
  }

  /** Stelle jeder Marke in cm; die rechte zählt vom rechten Rand des Textes */
  const at: Record<Marker, number> | null = indents && {
    first: toCm(indents.indentLeft + indents.firstLine),
    left: toCm(indents.indentLeft),
    right: toCm(indents.indentRight),
  };

  /** Setzt eine Marke. Beim linken Einzug bleibt die erste Zeile stehen, wo sie ist: So entsteht der hängende Einzug. */
  const move = (marker: Marker, cm: number, from: Indents) => {
    const other = marker === "right" ? Math.max(toCm(from.indentLeft), toCm(from.indentLeft + from.firstLine)) : toCm(from.indentRight);
    const value = Math.round(Math.min(Math.max(0, textCm - other - 1), Math.max(0, cm)) * TWIPS_PER_CM);
    if (marker === "right") onChange?.({ ...from, indentRight: value });
    else if (marker === "left") onChange?.({ ...from, indentLeft: value, firstLine: from.indentLeft + from.firstLine - value });
    else onChange?.({ ...from, firstLine: value - from.indentLeft });
  };
  const snap = (cm: number) => Math.round(cm / STEP_CM) * STEP_CM;

  const startDrag = (marker: Marker) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!indents || !onChange || !root.current || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    const from = indents;
    const left = root.current.getBoundingClientRect().left + textLeft;
    const onMove = (ev: PointerEvent) => {
      const cm = (ev.clientX - left) / pxPerCm;
      move(marker, snap(marker === "right" ? textCm - cm : cm), from);
    };
    const end = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      stop.current = null;
    };
    stop.current = end;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onKeyDown = (marker: Marker) => (e: React.KeyboardEvent) => {
    if (!indents || !at || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const direction = (e.key === "ArrowRight" ? 1 : -1) * (marker === "right" ? -1 : 1);
    move(marker, snap(at[marker] + direction * STEP_CM), indents);
  };

  return (
    <div ref={root} className={`ruler${onChange ? " editable" : ""}`} style={{ width }} aria-hidden={onChange ? undefined : true}>
      <div className="ruler-text" style={{ left: textLeft, width: textWidth }} />
      {marks.map((m, i) =>
        m.label === undefined ? (
          <i key={i} style={{ left: m.x }} />
        ) : (
          <span key={i} style={{ left: m.x }}>
            {m.label}
          </span>
        ),
      )}
      {at &&
        (Object.keys(LABELS) as Marker[]).map((marker) => {
          const x = marker === "right" ? textLeft + textWidth - at.right * pxPerCm : textLeft + at[marker] * pxPerCm;
          const style = { left: Math.min(width, Math.max(0, x)) };
          const shape = (
            <svg viewBox="0 0 15 12" width="15" height="12">
              <path d={marker === "first" ? "M2 1h11v5l-5.5 5L2 6z" : "M2 11h11V6L7.5 1 2 6z"} />
            </svg>
          );
          const className = `ruler-mark ${marker === "first" ? "top" : "bottom"}`;
          if (!onChange)
            return (
              <div key={marker} className={className} style={style}>
                {shape}
              </div>
            );
          return (
            <button
              key={marker}
              type="button"
              role="slider"
              className={className}
              style={style}
              aria-label={LABELS[marker]}
              aria-valuemin={0}
              aria-valuemax={+textCm.toFixed(2)}
              aria-valuenow={+at[marker].toFixed(2)}
              aria-valuetext={cmText(at[marker])}
              title={`${LABELS[marker]}: ${cmText(at[marker])}`}
              onPointerDown={startDrag(marker)}
              onKeyDown={onKeyDown(marker)}
            >
              {shape}
            </button>
          );
        })}
    </div>
  );
}
