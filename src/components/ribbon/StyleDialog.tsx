import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bold, Italic, Underline } from "lucide-react";
import { DOC_FONTS, findFont, fontCss } from "../../editor/fonts";
import { DEFAULT_STYLES, STYLE_LABELS, sameStyle, type StyleDef, type StyleId } from "../../editor/styles";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { SecondaryButton } from "../ui/SecondaryButton";
import { SizeBox } from "./SizeBox";
import "./StyleDialog.css";

const FONT_OPTIONS = DOC_FONTS.map((f) => ({ value: f.name, label: f.name }));

/** Die Textfarben: Automatisch (Schwarz auf Weiß) und die Standardfarben von Word */
const COLORS: { hex: string | null; label: string }[] = [
  { hex: null, label: "Automatisch" },
  { hex: "000000", label: "Schwarz" },
  { hex: "595959", label: "Dunkelgrau" },
  { hex: "2F5496", label: "Blau, Akzent 1, dunkler" },
  { hex: "1F3763", label: "Dunkelblau" },
  { hex: "0070C0", label: "Blau" },
  { hex: "00B0F0", label: "Hellblau" },
  { hex: "00B050", label: "Grün" },
  { hex: "FFC000", label: "Gelb" },
  { hex: "ED7D31", label: "Orange" },
  { hex: "C00000", label: "Dunkelrot" },
  { hex: "7030A0", label: "Lila" },
];

interface StyleDialogProps {
  id: StyleId;
  value: StyleDef;
  onApply: (value: StyleDef) => void;
  onCancel: () => void;
}

/**
 * "Formatvorlage ändern" wie in Word: Schriftart, Größe, fett, kursiv, unterstrichen und Farbe, mit Vorschau auf Papier.
 * Erst "OK" übernimmt die Änderung; sie gilt dann für alle Absätze dieser Vorlage, die nicht selbst anders formatiert sind.
 */
export function StyleDialog({ id, value, onApply, onCancel }: StyleDialogProps) {
  const [draft, setDraft] = useState<StyleDef>(value);
  const card = useRef<HTMLDivElement>(null);
  const custom = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<StyleDef>) => setDraft((d) => ({ ...d, ...patch }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const font = findFont(draft.fontFamily) ?? DOC_FONTS[0];
  const inList = COLORS.some((c) => c.hex === draft.color);
  const standard = DEFAULT_STYLES[id];

  return createPortal(
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="confirm-card sd-card" role="dialog" aria-modal="true" aria-label={`Formatvorlage ändern: ${STYLE_LABELS[id]}`} ref={card}>
        <h2 className="confirm-title">Formatvorlage ändern: {STYLE_LABELS[id]}</h2>

        <div className="sd-row">
          <span className="sd-label">Schriftart</span>
          <Select size="sm" className="sd-font" ariaLabel="Schriftart" value={draft.fontFamily} options={FONT_OPTIONS} menuWidth={200} optionStyle={(name) => ({ fontFamily: fontCss(findFont(name) ?? DOC_FONTS[0]), fontSize: "1rem" })} onChange={(name) => set({ fontFamily: name })} />
          <SizeBox value={draft.fontSize} onCommit={(pt) => set({ fontSize: pt })} onDone={() => undefined} />
        </div>

        <div className="sd-row">
          <span className="sd-label">Auszeichnung</span>
          <div className="sd-toggles">
            <button type="button" className={`rb-btn${draft.bold ? " active" : ""}`} aria-label="Fett" aria-pressed={draft.bold} title="Fett" onClick={() => set({ bold: !draft.bold })}>
              <Bold size={16} />
            </button>
            <button type="button" className={`rb-btn${draft.italic ? " active" : ""}`} aria-label="Kursiv" aria-pressed={draft.italic} title="Kursiv" onClick={() => set({ italic: !draft.italic })}>
              <Italic size={16} />
            </button>
            <button type="button" className={`rb-btn${draft.underline ? " active" : ""}`} aria-label="Unterstrichen" aria-pressed={draft.underline} title="Unterstrichen" onClick={() => set({ underline: !draft.underline })}>
              <Underline size={16} />
            </button>
          </div>
        </div>

        <div className="sd-row">
          <span className="sd-label">Farbe</span>
          <div className="sd-colors">
            {COLORS.map((c) => (
              <button
                key={c.label}
                type="button"
                className={`rb-swatch${c.hex === null ? " auto" : ""}${draft.color === c.hex ? " on" : ""}`}
                style={c.hex ? { backgroundColor: `#${c.hex}` } : undefined}
                aria-label={c.label}
                aria-pressed={draft.color === c.hex}
                title={c.label}
                onClick={() => set({ color: c.hex })}
              />
            ))}
            <button
              type="button"
              className={`rb-swatch custom${!inList ? " on" : ""}`}
              style={!inList && draft.color ? { backgroundColor: `#${draft.color}` } : undefined}
              aria-label="Weitere Farben"
              title="Weitere Farben …"
              onClick={() => custom.current?.click()}
            />
            <input ref={custom} className="sd-native" type="color" tabIndex={-1} aria-hidden="true" value={`#${draft.color ?? "000000"}`} onChange={(e) => set({ color: e.target.value.slice(1).toUpperCase() })} />
          </div>
        </div>

        <div className="sd-paper" aria-label="Vorschau">
          <span
            style={{
              fontFamily: fontCss(font),
              fontSize: `${Math.min(draft.fontSize, 28)}pt`,
              fontWeight: draft.bold ? 700 : 400,
              fontStyle: draft.italic ? "italic" : "normal",
              textDecoration: draft.underline ? "underline" : "none",
              color: draft.color ? `#${draft.color}` : "#000000",
            }}
          >
            {STYLE_LABELS[id]}: AaBbCc Beispieltext 123
          </span>
        </div>

        <div className="confirm-actions sd-actions">
          <SecondaryButton onClick={() => setDraft(standard)} disabled={sameStyle(draft, standard)}>
            Wie in Word
          </SecondaryButton>
          <span className="sd-spacer" />
          <SecondaryButton onClick={onCancel}>Abbrechen</SecondaryButton>
          <Button onClick={() => onApply(draft)} disabled={sameStyle(draft, value)}>
            OK
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
