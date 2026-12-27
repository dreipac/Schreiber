import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bold, Italic, Underline } from "lucide-react";
import { DOC_FONTS, findFont, fontCss } from "../../editor/fonts";
import { DEFAULT_STYLES, MAX_INDENT_TWIPS, MAX_SPACE_TWIPS, STYLE_LABELS, sameStyle, type StyleDef, type StyleId } from "../../editor/styles";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { SecondaryButton } from "../ui/SecondaryButton";
import { SizeBox } from "./SizeBox";
import { UnitBox } from "./UnitBox";
import "./StyleDialog.css";

const FONT_OPTIONS = DOC_FONTS.map((f) => ({ value: f.name, label: f.name }));

/** Twips ↔ cm und pt: 567 Twips sind 1 cm, 20 Twips 1 pt */
const cm = (twips: number) => twips / 567;
const toTwipsCm = (v: number) => Math.round(v * 567);
const pt = (twips: number) => twips / 20;
const toTwipsPt = (v: number) => Math.round(v * 20);
const MAX_CM = cm(MAX_INDENT_TWIPS);

/** Die Zeilenabstände zum Wählen (Word: Einfach, 1,15, 1,5, Doppelt, Mehrfach); 1,08 ist der Standard von Word */
const LINE_PRESETS = [
  { value: 240, label: "Einfach" },
  { value: 259, label: "1,08" },
  { value: 276, label: "1,15" },
  { value: 360, label: "1,5" },
  { value: 480, label: "Doppelt" },
];

/** Wie die erste Zeile steht: Word kennt "(ohne)", "Erste Zeile" und "Hängend" */
type Special = "none" | "first" | "hanging";
const SPECIAL_OPTIONS: { value: Special; label: string }[] = [
  { value: "none", label: "(ohne)" },
  { value: "first", label: "Erste Zeile" },
  { value: "hanging", label: "Hängend" },
];
const specialOf = (firstLine: number): Special => (firstLine > 0 ? "first" : firstLine < 0 ? "hanging" : "none");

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
  /** Maß für "Erste Zeile" und "Hängend": bleibt beim Wechsel der Art erhalten, wie in Word (Standard 1,25 cm) */
  const [firstSize, setFirstSize] = useState(Math.abs(value.firstLine) || 709);
  const special = specialOf(draft.firstLine);
  const setSpecial = (kind: Special) => set({ firstLine: kind === "none" ? 0 : kind === "first" ? firstSize : -firstSize });
  const setFirstSizeTo = (twips: number) => {
    setFirstSize(twips);
    set({ firstLine: special === "hanging" ? -twips : twips });
  };
  const lineOptions = LINE_PRESETS.some((l) => l.value === draft.lineSpacing)
    ? LINE_PRESETS
    : [...LINE_PRESETS, { value: draft.lineSpacing, label: `Mehrfach ${(draft.lineSpacing / 240).toFixed(2).replace(".", ",")}` }].sort((a, b) => a.value - b.value);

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

        <h3 className="sd-section">Absatz</h3>
        <div className="sd-grid">
          <span className="sd-label">Einzug links</span>
          <UnitBox ariaLabel="Einzug links in cm" unit="cm" value={cm(draft.indentLeft)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentLeft: toTwipsCm(v) })} />
          <span className="sd-label">Einzug rechts</span>
          <UnitBox ariaLabel="Einzug rechts in cm" unit="cm" value={cm(draft.indentRight)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentRight: toTwipsCm(v) })} />
          <span className="sd-label">Erste Zeile</span>
          <Select size="sm" className="sd-special" ariaLabel="Einzug der ersten Zeile" value={special} options={SPECIAL_OPTIONS} menuWidth={140} onChange={setSpecial} />
          <span className="sd-label">Um</span>
          <UnitBox ariaLabel="Maß des Einzugs der ersten Zeile in cm" unit="cm" value={cm(firstSize)} min={0} max={MAX_CM} disabled={special === "none"} onCommit={(v) => setFirstSizeTo(toTwipsCm(v))} />
          <span className="sd-label">Abstand vor</span>
          <UnitBox ariaLabel="Abstand vor dem Absatz in pt" unit="pt" value={pt(draft.spaceBefore)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceBefore: toTwipsPt(v) })} />
          <span className="sd-label">Abstand nach</span>
          <UnitBox ariaLabel="Abstand nach dem Absatz in pt" unit="pt" value={pt(draft.spaceAfter)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceAfter: toTwipsPt(v) })} />
          <span className="sd-label">Zeilenabstand</span>
          <Select size="sm" className="sd-line" ariaLabel="Zeilenabstand" value={draft.lineSpacing} options={lineOptions} menuWidth={150} onChange={(v) => set({ lineSpacing: v })} />
        </div>

        <div className="sd-paper" aria-label="Vorschau">
          {/* Wie in Word: der vorige und der folgende Absatz grau, dazwischen ein Absatz in dieser Vorlage (Maße in Punkt) */}
          <p className="sd-ghost">Vorheriger Absatz Vorheriger Absatz Vorheriger Absatz Vorheriger Absatz Vorheriger Absatz</p>
          <p
            className="sd-sample"
            style={{
              fontFamily: fontCss(font),
              fontSize: `${Math.min(draft.fontSize, 22)}pt`,
              fontWeight: draft.bold ? 700 : 400,
              fontStyle: draft.italic ? "italic" : "normal",
              textDecoration: draft.underline ? "underline" : "none",
              color: draft.color ? `#${draft.color}` : "#000000",
              marginLeft: `${Math.max(0, draft.indentLeft) / 20}pt`,
              marginRight: `${Math.max(0, draft.indentRight) / 20}pt`,
              textIndent: `${draft.firstLine / 20}pt`,
              marginTop: `${draft.spaceBefore / 20}pt`,
              marginBottom: `${draft.spaceAfter / 20}pt`,
              lineHeight: font.lineFactor * (draft.lineSpacing / 240),
            }}
          >
            {STYLE_LABELS[id]}: AaBbCc Beispieltext 123. Dieser Text zeigt, wie Einzug, Abstand und Zeilenabstand in dieser Formatvorlage wirken, auch über mehrere Zeilen.
          </p>
          <p className="sd-ghost">Folgender Absatz Folgender Absatz Folgender Absatz Folgender Absatz Folgender Absatz</p>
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
