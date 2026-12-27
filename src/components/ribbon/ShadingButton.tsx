import { ChevronDown, PaintBucket } from "lucide-react";
import { STANDARD_COLORS, THEME_COLORS } from "../../editor/colors";
import { useDropdown } from "./RibbonParts";
import { useNativeColor } from "./useNativeColor";

interface ShadingButtonProps {
  /** Schattierung der Zelle an der Schreibmarke (Hex ohne "#") oder null */
  current: string | null;
  disabled?: boolean;
  onPick: (color: string | null) => void;
}

/** "Schattierung" wie in Word: Designfarben mit Abstufungen, Standardfarben, keine Farbe und weitere Farben */
export function ShadingButton({ current, disabled, onPick }: ShadingButtonProps) {
  const { open, trigger, toggle, close, render } = useDropdown();
  const { input, openPicker } = useNativeColor(onPick);
  const pick = (color: string | null) => {
    close();
    onPick(color);
  };
  const swatch = (c: { hex: string; label: string }) => (
    <button key={c.label} type="button" className={`rb-tile${current === c.hex ? " on" : ""}`} style={{ backgroundColor: `#${c.hex}` }} aria-label={c.label} aria-pressed={current === c.hex} title={c.label} onClick={() => pick(c.hex)} />
  );
  const [base, ...tints] = THEME_COLORS;

  return (
    <>
      <button ref={trigger} type="button" className={`rb-big${open ? " open" : ""}`} aria-haspopup="true" aria-expanded={open} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        <span className="rb-big-icon">
          <PaintBucket size={22} strokeWidth={1.6} />
          <i style={current ? { backgroundColor: `#${current}` } : undefined} />
        </span>
        <span>
          Schattierung <ChevronDown size={11} />
        </span>
      </button>
      <input ref={input} className="rb-native-color" type="color" tabIndex={-1} aria-hidden="true" defaultValue="#d9d9d9" />
      {render(
        <div className="rb-palette">
          <span className="rb-pop-title">Designfarben</span>
          <div className="rb-tiles">{base.map(swatch)}</div>
          <div className="rb-tiles tints">{tints.flat().map(swatch)}</div>
          <span className="rb-pop-title">Standardfarben</span>
          <div className="rb-tiles">{STANDARD_COLORS.map(swatch)}</div>
          <div className="rb-menu-sep" />
          <button type="button" className={`rb-menu-item${current === null ? " on" : ""}`} onClick={() => pick(null)}>
            <span>Keine Farbe</span>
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
    </>
  );
}
