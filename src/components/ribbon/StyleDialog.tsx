import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlignLeft, Bold, Italic, ListOrdered, Type, Underline, X } from "lucide-react";
import { DOC_FONTS, findFont, fontCss } from "../../editor/fonts";
import {
  DEFAULT_NUMBER_HANGING,
  MAX_NUM_START,
  MAX_NUM_TEXT,
  NUM_FOLLOWS,
  NUM_FOLLOW_LABELS,
  NUM_FORMATS,
  NUM_FORMAT_LABELS,
  defaultNumbering,
  headingLabels,
  levelOfStyle,
  type NumFollow,
  type NumFormat,
  type NumberingDef,
} from "../../editor/numbering";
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

const FORMAT_OPTIONS = NUM_FORMATS.map((f) => ({ value: f, label: NUM_FORMAT_LABELS[f] }));
const FOLLOW_OPTIONS = NUM_FOLLOWS.map((f) => ({ value: f, label: NUM_FOLLOW_LABELS[f] }));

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

type Section = "font" | "para" | "num";

/** Eine Zeile im Dialog: Beschriftung links, Felder rechts, darunter eine feine Linie */
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="sd-f">
      <span className="sd-label">{label}</span>
      <div className="sd-c">{children}</div>
      {hint && <p className="sd-hint">{hint}</p>}
    </div>
  );
}

/** Der vorige und der folgende Absatz in der Vorschau: graue Balken statt Text, damit sie nicht ablenken */
function GhostLines({ widths }: { widths: number[] }) {
  return (
    <div className="sd-ghost" aria-hidden="true">
      {widths.map((w, i) => (
        <span key={i} style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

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
  const [section, setSection] = useState<Section>("font");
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

  const level = levelOfStyle(id);
  const numbering = draft.numbering;
  const setNumbering = (patch: Partial<NumberingDef>) => numbering && set({ numbering: { ...numbering, ...patch } });
  /** Nummer und Text einer Überschrift hängen am Einzug: der Text steht links, die Nummer um die erste Zeile davor (hängend) */
  const textAt = draft.indentLeft;
  const numberAt = draft.indentLeft + draft.firstLine;
  const toggleNumbering = (on: boolean) => {
    if (!level) return;
    if (!on) return set({ numbering: null });
    // Ohne Einzug in der Vorlage bekommt sie den hängenden Einzug, den Word für die Ebene setzt
    const plain = draft.indentLeft === 0 && draft.firstLine === 0;
    set({ numbering: defaultNumbering(level), ...(plain ? { indentLeft: DEFAULT_NUMBER_HANGING[level as 1 | 2 | 3], firstLine: -DEFAULT_NUMBER_HANGING[level as 1 | 2 | 3] } : {}) });
  };
  /** Wie die Nummer in der Vorschau aussieht: die höheren Ebenen zählen mit 1 */
  const previewLabel = (() => {
    if (!level || !numbering) return null;
    const styles = { ...DEFAULT_STYLES, h1: { ...DEFAULT_STYLES.h1, numbering: defaultNumbering(1) }, h2: { ...DEFAULT_STYLES.h2, numbering: defaultNumbering(2) }, [id]: draft };
    return headingLabels(Array.from({ length: level }, (_, i) => i + 1), styles)[level - 1];
  })();

  const font = findFont(draft.fontFamily) ?? DOC_FONTS[0];
  const inList = COLORS.some((c) => c.hex === draft.color);
  const standard = DEFAULT_STYLES[id];

  const sections: { id: Section; label: string; icon: ReactNode }[] = [
    { id: "font", label: "Schrift", icon: <Type size={16} /> },
    { id: "para", label: "Absatz", icon: <AlignLeft size={16} /> },
    ...(level !== null ? [{ id: "num" as Section, label: "Nummerierung", icon: <ListOrdered size={16} /> }] : []),
  ];
  const active: Section = sections.some((s) => s.id === section) ? section : "font";

  return createPortal(
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="confirm-card sd-card" role="dialog" aria-modal="true" aria-label={`Formatvorlage ändern: ${STYLE_LABELS[id]}`} ref={card}>
        <header className="sd-head">
          <div>
            <h2 className="sd-title">{STYLE_LABELS[id]}</h2>
            <p className="sd-sub">Formatvorlage ändern. Die Änderung gilt für alle Absätze mit dieser Vorlage.</p>
          </div>
          <button type="button" className="rb-btn" aria-label="Schließen" title="Schließen (Esc)" onClick={onCancel}>
            <X size={16} />
          </button>
        </header>

        <div className="sd-main">
          <div className="sd-nav" role="tablist" aria-label="Bereiche" aria-orientation="vertical">
            {sections.map((s) => (
              <button key={s.id} type="button" role="tab" id={`sd-tab-${s.id}`} aria-selected={active === s.id} aria-controls="sd-panel" className={`sd-nav-item${active === s.id ? " active" : ""}`} onClick={() => setSection(s.id)}>
                {s.icon}
                {s.label}
              </button>
            ))}
          </div>

          <div className="sd-panel" id="sd-panel" role="tabpanel" aria-labelledby={`sd-tab-${active}`}>
            {active === "font" && (
              <>
                <Row label="Schriftart">
                  <Select size="sm" ariaLabel="Schriftart" value={draft.fontFamily} options={FONT_OPTIONS} menuWidth={200} optionStyle={(name) => ({ fontFamily: fontCss(findFont(name) ?? DOC_FONTS[0]), fontSize: "1rem" })} onChange={(name) => set({ fontFamily: name })} />
                </Row>
                <Row label="Größe">
                  <SizeBox value={draft.fontSize} onCommit={(pt) => set({ fontSize: pt })} onDone={() => undefined} />
                </Row>
                <Row label="Auszeichnung">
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
                </Row>
                <Row label="Farbe">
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
                </Row>
              </>
            )}

            {active === "para" && (
              <>
                <Row label="Einzug links">
                  <UnitBox ariaLabel="Einzug links in cm" unit="cm" value={cm(draft.indentLeft)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentLeft: toTwipsCm(v) })} />
                </Row>
                <Row label="Einzug rechts">
                  <UnitBox ariaLabel="Einzug rechts in cm" unit="cm" value={cm(draft.indentRight)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentRight: toTwipsCm(v) })} />
                </Row>
                <Row label="Erste Zeile">
                  <Select size="sm" className="sd-narrow" ariaLabel="Einzug der ersten Zeile" value={special} options={SPECIAL_OPTIONS} menuWidth={140} onChange={setSpecial} />
                  <UnitBox ariaLabel="Maß des Einzugs der ersten Zeile in cm" unit="cm" value={cm(firstSize)} min={0} max={MAX_CM} disabled={special === "none"} onCommit={(v) => setFirstSizeTo(toTwipsCm(v))} />
                </Row>
                <Row label="Abstand vor">
                  <UnitBox ariaLabel="Abstand vor dem Absatz in pt" unit="pt" value={pt(draft.spaceBefore)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceBefore: toTwipsPt(v) })} />
                </Row>
                <Row label="Abstand nach">
                  <UnitBox ariaLabel="Abstand nach dem Absatz in pt" unit="pt" value={pt(draft.spaceAfter)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceAfter: toTwipsPt(v) })} />
                </Row>
                <Row label="Zeilenabstand">
                  <Select size="sm" ariaLabel="Zeilenabstand" value={draft.lineSpacing} options={lineOptions} menuWidth={150} onChange={(v) => set({ lineSpacing: v })} />
                </Row>
              </>
            )}

            {active === "num" && level !== null && (
              <>
                <Row label="Nummerierung">
                  <label className="sd-check">
                    <input type="checkbox" checked={numbering !== null} onChange={(e) => toggleNumbering(e.target.checked)} />
                    Automatisch nummerieren
                  </label>
                </Row>
                {numbering ? (
                  <>
                    <Row label="Zahlenart">
                      <Select size="sm" ariaLabel="Zahlenart" value={numbering.format} options={FORMAT_OPTIONS} menuWidth={150} onChange={(v: NumFormat) => setNumbering({ format: v })} />
                    </Row>
                    <Row label="Beginnen bei">
                      <UnitBox ariaLabel="Die Nummerierung beginnt bei" unit="" value={numbering.start} min={0} max={MAX_NUM_START} digits={0} onCommit={(v) => setNumbering({ start: v })} />
                    </Row>
                    <Row label="Nummerntext" hint="%1, %2 und %3 stehen für die Zähler der Überschriften 1 bis 3. „%1.%2“ ergibt zum Beispiel 2.3.">
                      <input className="sd-text" type="text" aria-label="Text der Nummer, %1 bis %3 stehen für die Zähler" maxLength={MAX_NUM_TEXT} value={numbering.text} onChange={(e) => setNumbering({ text: e.target.value })} />
                    </Row>
                    <Row label="Danach">
                      <Select size="sm" ariaLabel="Was auf die Nummer folgt" value={numbering.follow} options={FOLLOW_OPTIONS} menuWidth={150} onChange={(v: NumFollow) => setNumbering({ follow: v })} />
                    </Row>
                    <Row label="Nummer bei">
                      <UnitBox ariaLabel="Position der Nummer in cm" unit="cm" value={cm(numberAt)} min={0} max={MAX_CM} onCommit={(v) => set({ firstLine: toTwipsCm(v) - textAt })} />
                    </Row>
                    <Row label="Text bei">
                      <UnitBox ariaLabel="Position des Textes in cm" unit="cm" value={cm(textAt)} min={0} max={MAX_CM} onCommit={(v) => set({ indentLeft: toTwipsCm(v), firstLine: numberAt - toTwipsCm(v) })} />
                    </Row>
                  </>
                ) : (
                  <p className="sd-empty">Die Überschriften bekommen keine Nummer. Schalte die Nummerierung ein, um Zahlenart, Text und Einzug der Nummer zu wählen.</p>
                )}
              </>
            )}
          </div>

          <aside className="sd-side" aria-label="Vorschau">
            <span className="sd-side-title">Vorschau</span>
            {/* Wie in Word: der vorige und der folgende Absatz grau, dazwischen ein Absatz in dieser Vorlage (Maße in Punkt) */}
            <div className="sd-paper">
              <GhostLines widths={[92, 100, 64]} />
              <p
                className="sd-sample"
                style={{
                  fontFamily: fontCss(font),
                  fontSize: `${Math.min(draft.fontSize, 16)}pt`,
                  fontWeight: draft.bold ? 700 : 400,
                  fontStyle: draft.italic ? "italic" : "normal",
                  textDecoration: draft.underline ? "underline" : "none",
                  color: draft.color ? `#${draft.color}` : "#000000",
                  marginLeft: `${Math.max(0, draft.indentLeft) / 20}pt`,
                  marginRight: `${Math.max(0, draft.indentRight) / 20}pt`,
                  textIndent: `${draft.firstLine / 20}pt`,
                  marginTop: `${Math.min(draft.spaceBefore, 600) / 20}pt`,
                  marginBottom: `${Math.min(draft.spaceAfter, 600) / 20}pt`,
                  lineHeight: font.lineFactor * (draft.lineSpacing / 240),
                }}
              >
                {previewLabel !== null && (
                  <span className="sd-num" style={{ display: "inline-block", textIndent: 0, whiteSpace: "pre", minWidth: numbering?.follow === "tab" ? `${draft.firstLine < 0 ? -draft.firstLine / 20 : 36}pt` : undefined }}>
                    {previewLabel}
                    {numbering?.follow === "space" ? " " : ""}
                  </span>
                )}
                {STYLE_LABELS[id]}: AaBbCc Beispieltext 123. Der Text zeigt, wie Einzug, Abstand und Zeilenabstand wirken.
              </p>
              <GhostLines widths={[100, 88, 96, 52]} />
            </div>
          </aside>
        </div>

        <footer className="sd-foot">
          <SecondaryButton onClick={() => setDraft(standard)} disabled={sameStyle(draft, standard)}>
            Wie in Word
          </SecondaryButton>
          <span className="sd-spacer" />
          <SecondaryButton onClick={onCancel}>Abbrechen</SecondaryButton>
          <Button onClick={() => onApply(draft)} disabled={sameStyle(draft, value)}>
            OK
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
