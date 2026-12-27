import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { AUTO_COLOR, STANDARD_COLORS, THEME_COLORS } from "../../editor/colors";
import { ColorPalette } from "./ColorPalette";
import { useDropdown } from "./RibbonParts";
import { useNativeColor } from "./useNativeColor";

/** Die zuletzt gewählte Farbe bleibt am Knopf, auch wenn man den Reiter wechselt (in Word ist es anfangs Rot) */
let lastColor = "FF0000";

interface FontColorButtonProps {
  /** Ausdrücklich gesetzte Farbe an der Schreibmarke (Hex oder "auto"); null: die der Formatvorlage */
  current: string | null;
  disabled?: boolean;
  /** Hex ohne "#", "auto", oder null für die Farbe der Formatvorlage */
  onPick: (color: string | null) => void;
}

/**
 * Schriftfarbe wie in Word: Der Knopf mit dem "A" setzt die zuletzt gewählte Farbe, der Pfeil daneben öffnet die Auswahl.
 */
export function FontColorButton({ current, disabled, onPick }: FontColorButtonProps) {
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

  const { input, openPicker } = useNativeColor((color) => pick(color));
  const known = [...THEME_COLORS.flat(), ...STANDARD_COLORS].find((c) => c.hex === last);
  const lastLabel = last === AUTO_COLOR ? "Automatisch" : (known?.label ?? `#${last}`);

  return (
    <div className="rb-split">
      <button type="button" className="rb-btn" aria-label={`Schriftfarbe: ${lastLabel}`} title={`Schriftfarbe: ${lastLabel}`} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(last)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 15 6-12 6 12M8.2 10.6h7.6" />
          <rect x="3" y="18.5" width="18" height="4" rx="1" stroke="none" fill={last === AUTO_COLOR ? "currentColor" : `#${last}`} />
        </svg>
      </button>
      <button ref={trigger} type="button" className={`rb-btn rb-split-arrow${open ? " active" : ""}`} aria-label="Schriftfarbe wählen" title="Schriftfarbe wählen" aria-haspopup="true" aria-expanded={open} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        <ChevronDown size={13} />
      </button>
      <input ref={input} className="rb-native-color" type="color" tabIndex={-1} aria-hidden="true" defaultValue="#ff0000" />

      {render(
        <div className="rb-palette">
          <button type="button" className={`rb-menu-item${current === AUTO_COLOR ? " on" : ""}`} onClick={() => pick(AUTO_COLOR)}>
            <i className="rb-tile auto" />
            <span>Automatisch</span>
          </button>
          <div className="rb-menu-sep" />
          <ColorPalette current={current} onPick={pick} />
          <div className="rb-menu-sep" />
          <button type="button" className="rb-menu-item" onClick={() => pick(null)}>
            <span>Farbe der Formatvorlage</span>
          </button>
          <button
            type="button"
            className="rb-menu-item"
            onClick={() => {
              close();
              openPicker();
            }}
          >
            <span>Weitere Farben …</span>
          </button>
        </div>,
      )}
    </div>
  );
}
