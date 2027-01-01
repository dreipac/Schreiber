import { useEffect, useRef } from "react";
import { MAX_TAB_POS, TAB_LABELS, snapTwips, withTab, withoutTab, type TabKind, type TabStop } from "../../editor/tabs";
import "./Ruler.css";

/** Die Einzüge eines Absatzes in Twips (567 = 1 cm), wie in den Formatvorlagen */
export interface Indents {
  indentLeft: number;
  indentRight: number;
  firstLine: number;
}

type Marker = "first" | "left" | "right";

/** Tabstopps auf dem Lineal: anklicken setzt einen der gewählten Art, ziehen verschiebt, nach unten oder oben herausziehen löscht */
export interface RulerTabs {
  stops: TabStop[];
  /** Art des Stopps, den ein Klick auf das Lineal setzt */
  kind: TabKind;
  onChange: (change: (stops: TabStop[] | null) => TabStop[] | null) => void;
  /** Doppelklick auf einen Stopp: der Dialog */
  onDialog?: () => void;
}

/** Das Zeichen eines Tabstopps wie in Word: L, umgedrehtes L, umgedrehtes T (mit Punkt bei dezimal) */
export function TabGlyph({ kind, size = 9 }: { kind: TabKind; size?: number }) {
  return (
    <svg viewBox="0 0 9 9" width={size} height={size} aria-hidden="true" className="tab-glyph">
      {kind === "left" && <path d="M2.5 0v6.5h5" />}
      {kind === "right" && <path d="M6.5 0v6.5h-5" />}
      {(kind === "center" || kind === "decimal") && <path d="M4.5 0v6.5M1 6.5h7" />}
      {kind === "decimal" && <circle cx="7" cy="3" r="0.9" className="dot" />}
    </svg>
  );
}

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
  /** Tabstopps des Absatzes; null: keine zeigen und nicht bearbeiten */
  tabs?: RulerTabs | null;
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
export function Ruler({ width, textLeft, textWidth, pxPerCm, indents, onChange, tabs }: RulerProps) {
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


  /** Stelle eines Klicks oder Zeigers in Twips vom linken Textrand, auf Zehntel Zentimeter gerundet */
  const twipsAt = (clientX: number) => {
    const left = (root.current?.getBoundingClientRect().left ?? 0) + textLeft;
    return Math.round(snapTwips(((clientX - left) / pxPerCm) * TWIPS_PER_CM));
  };
  const inRange = (pos: number) => pos > 0 && pos <= Math.min(MAX_TAB_POS, Math.floor(textCm * TWIPS_PER_CM));

  const addTab = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!tabs || e.button !== 0 || (e.target as Element).closest(".ruler-mark, .ruler-tab")) return;
    const pos = twipsAt(e.clientX);
    if (!inRange(pos)) return;
    e.preventDefault();
    tabs.onChange((stops) => withTab(stops, { pos, type: tabs.kind, leader: "none" }));
  };

  /** Zieht einen Tabstopp; lässt man ihn weit über oder unter dem Lineal los, ist er gelöscht */
  const startTabDrag = (tab: TabStop) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!tabs || !root.current || e.button !== 0) return;
    // Ohne Fokuswechsel: Der Text behält die Schreibmarke
    e.preventDefault();
    const bar = root.current.getBoundingClientRect();
    let now = tab;
    let away = false;
    const onMove = (ev: PointerEvent) => {
      away = ev.clientY < bar.top - 22 || ev.clientY > bar.bottom + 22;
      const pos = twipsAt(ev.clientX);
      if (away || !inRange(pos) || pos === now.pos) return;
      const from = now;
      now = { ...from, pos };
      tabs.onChange((stops) => withTab(withoutTab(stops, from.pos), now));
    };
    const end = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      stop.current = null;
      if (away) tabs.onChange((stops) => withoutTab(stops, now.pos));
    };
    stop.current = end;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onTabKey = (tab: TabStop) => (e: React.KeyboardEvent) => {
    if (!tabs) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      tabs.onChange((stops) => withoutTab(stops, tab.pos));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const pos = Math.round(tab.pos + (e.key === "ArrowRight" ? 1 : -1) * 0.1 * TWIPS_PER_CM);
      if (inRange(pos)) tabs.onChange((stops) => withTab(withoutTab(stops, tab.pos), { ...tab, pos }));
    } else if (e.key === "Enter") {
      e.preventDefault();
      tabs.onDialog?.();
    }
  };

  return (
    <div ref={root} className={`ruler${onChange ? " editable" : ""}${tabs ? " tabbable" : ""}`} style={{ width }} aria-hidden={onChange || tabs ? undefined : true} onPointerDown={addTab}>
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
      {tabs?.stops.map((stop) => {
        const x = textLeft + (stop.pos / TWIPS_PER_CM) * pxPerCm;
        if (x < 0 || x > width) return null;
        const text = `${TAB_LABELS[stop.type]}: ${cmText(stop.pos / TWIPS_PER_CM)}`;
        return (
          <button key={stop.pos} type="button" className="ruler-tab" style={{ left: x }} aria-label={`Tabstopp ${text}`} title={`${text} (ziehen zum Verschieben, aus dem Lineal ziehen zum Löschen, Doppelklick für mehr)`} onPointerDown={startTabDrag(stop)} onKeyDown={onTabKey(stop)} onDoubleClick={tabs.onDialog}>
            <TabGlyph kind={stop.type} />
          </button>
        );
      })}
    </div>
  );
}
