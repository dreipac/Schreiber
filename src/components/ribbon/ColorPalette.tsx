import { STANDARD_COLORS, THEME_COLORS } from "../../editor/colors";

/** Die Felder, wie Word sie bei Schriftfarbe und Schattierung zeigt: Designfarben mit Abstufungen und Standardfarben */
export function ColorPalette({ current, onPick }: { current: string | null; onPick: (hex: string) => void }) {
  const swatch = (c: { hex: string; label: string }) => (
    <button key={c.label} type="button" className={`rb-tile${current === c.hex ? " on" : ""}`} style={{ backgroundColor: `#${c.hex}` }} aria-label={c.label} aria-pressed={current === c.hex} title={c.label} onClick={() => onPick(c.hex)} />
  );
  const [base, ...tints] = THEME_COLORS;
  return (
    <>
      <span className="rb-pop-title">Designfarben</span>
      <div className="rb-tiles">{base.map(swatch)}</div>
      <div className="rb-tiles tints">{tints.flat().map(swatch)}</div>
      <span className="rb-pop-title">Standardfarben</span>
      <div className="rb-tiles">{STANDARD_COLORS.map(swatch)}</div>
    </>
  );
}
