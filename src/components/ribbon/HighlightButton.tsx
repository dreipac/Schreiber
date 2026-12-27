import { useState } from "react";
import { ChevronDown, Highlighter } from "lucide-react";
import { HIGHLIGHT_COLORS } from "../../editor/colors";
import { useDropdown } from "./RibbonParts";

/** Die zuletzt gewählte Farbe bleibt am Knopf (in Word ist es anfangs Gelb) */
let lastColor = "FFFF00";

interface HighlightButtonProps {
  /** Hervorhebung an der Schreibmarke; null: keine */
  current: string | null;
  disabled?: boolean;
  onPick: (color: string | null) => void;
}

/** Texthervorhebung wie in Word: Der Stift setzt die zuletzt gewählte Farbe (oder nimmt sie weg), der Pfeil wählt */
export function HighlightButton({ current, disabled, onPick }: HighlightButtonProps) {
  const { open, trigger, toggle, close, render } = useDropdown();
  const [last, setLast] = useState(lastColor);
  const pick = (color: string | null) => {
    if (color !== null) {
      lastColor = color;
      setLast(color);
    }
    close();
    onPick(color);
  };
  const label = `Texthervorhebung: ${HIGHLIGHT_COLORS.find((c) => c.hex === last)?.label ?? `#${last}`}`;

  return (
    <div className="rb-split">
      <button type="button" className="rb-btn rb-marker" aria-label={label} title={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(current === last ? null : last)}>
        <Highlighter size={15} strokeWidth={1.75} />
        <i style={{ backgroundColor: `#${last}` }} />
      </button>
      <button ref={trigger} type="button" className={`rb-btn rb-split-arrow${open ? " active" : ""}`} aria-label="Hervorhebungsfarbe wählen" title="Hervorhebungsfarbe wählen" aria-haspopup="true" aria-expanded={open} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        <ChevronDown size={13} />
      </button>
      {render(
        <div className="rb-palette">
          <span className="rb-pop-title">Texthervorhebung</span>
          <div className="rb-tiles marker">
            {HIGHLIGHT_COLORS.map((c) => (
              <button key={c.val} type="button" className={`rb-tile${current === c.hex ? " on" : ""}`} style={{ backgroundColor: `#${c.hex}` }} aria-label={c.label} aria-pressed={current === c.hex} title={c.label} onClick={() => pick(c.hex)} />
            ))}
          </div>
          <div className="rb-menu-sep" />
          <button type="button" className="rb-menu-item" onClick={() => pick(null)}>
            <span>Keine Farbe</span>
          </button>
        </div>,
      )}
    </div>
  );
}
