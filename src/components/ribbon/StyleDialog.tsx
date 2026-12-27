import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bold, IndentIncrease, Italic, ListOrdered, Type, Underline, UnfoldVertical, X } from "lucide-react";
import { DOC_FONTS, MAX_SIZE_PT, MIN_SIZE_PT, clampSize, findFont, fontCss } from "../../editor/fonts";
import {
  DEFAULT_NUMBER_HANGING,
  MAX_NUM_START,
  MAX_NUM_TEXT,
  NUM_FOLLOWS,
  NUM_FOLLOW_LABELS,
  NUM_FORMATS,
  NUM_FORMAT_LABELS,
  defaultNumberText,
  defaultNumbering,
  levelOfStyle,
  sampleLabel,
  type NumFormat,
  type NumberingDef,
} from "../../editor/numbering";
import { DEFAULT_STYLES, MAX_INDENT_TWIPS, MAX_SPACE_TWIPS, STYLE_LABELS, sameStyle, type DocStyles, type StyleDef, type StyleId } from "../../editor/styles";
import { Button } from "../ui/Button";
import { Ruler } from "../ui/Ruler";
import { SecondaryButton } from "../ui/SecondaryButton";
import { Segment } from "../ui/Segment";
import { Select } from "../ui/Select";
import { UnitBox } from "./UnitBox";
import "./StyleDialog.css";

const FONT_OPTIONS = DOC_FONTS.map((f) => ({ value: f.name, label: f.name }));

/** Twips ↔ cm und pt: 567 Twips sind 1 cm, 20 Twips 1 pt */
const cm = (twips: number) => twips / 567;
const toTwipsCm = (v: number) => Math.round(v * 567);
const pt = (twips: number) => twips / 20;
const toTwipsPt = (v: number) => Math.round(v * 20);
const MAX_CM = cm(MAX_INDENT_TWIPS);

/** Zentimeter in px bei 96 dpi und der Rand des Papiers im Dialog (muss zu .sd-sheet passen): So stehen Lineal und Text übereinander */
const PX_PER_CM = 96 / 2.54;
const SHEET_PAD = 30;
/** Abstände der Vorschau enden bei 30 pt, sonst schöbe ein großer Wert den Text aus dem Papier */
const MAX_PREVIEW_SPACE = 600;
const MAX_PREVIEW_SIZE = 48;

/** Die Zeilenabstände zum Wählen; 1,08 ist der Standard von Word */
const LINE_PRESETS = [240, 259, 276, 360, 480];
const lineText = (v: number) => String(+(v / 240).toFixed(2)).replace(".", ",");

/** Wie die erste Zeile steht (Word: "(ohne)", "Erste Zeile" und "Hängend") */
type Special = "none" | "first" | "hanging";
const SPECIAL_OPTIONS: { value: Special; label: string }[] = [
  { value: "none", label: "Gerade" },
  { value: "first", label: "Eingerückt" },
  { value: "hanging", label: "Hängend" },
];
const specialOf = (firstLine: number): Special => (firstLine > 0 ? "first" : firstLine < 0 ? "hanging" : "none");

const FORMAT_OPTIONS: { value: NumFormat | null; label: string }[] = [{ value: null, label: "Ohne Nummer" }, ...NUM_FORMATS.map((f) => ({ value: f, label: NUM_FORMAT_LABELS[f] }))];
const FOLLOW_OPTIONS = NUM_FOLLOWS.map((f) => ({ value: f, label: f === "none" ? "Nichts danach" : NUM_FOLLOW_LABELS[f] }));

/** Die üblichen Schreibweisen der Nummer: "1", "1.", "1)" und ab der zweiten Ebene "1.1", "1.1." und nur die eigene Zahl */
const patternsFor = (level: number) => (level === 1 ? ["%1", "%1.", "%1)"] : [defaultNumberText(level), `${defaultNumberText(level)}.`, `%${level}.`, `%${level})`]);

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

/** Eine Zeile des Dialogs: ein Symbol sagt, worum es geht, daneben die Felder */
function Line({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="sd-line" role="group" aria-label={label}>
      {icon}
      <div className="sd-fields">{children}</div>
    </div>
  );
}

interface StyleDialogProps {
  id: StyleId;
  /** Alle Vorlagen des Dokuments: Die Nummer einer Überschrift hängt auch von den Ebenen darüber ab */
  styles: DocStyles;
  onApply: (value: StyleDef) => void;
  onCancel: () => void;
}

/**
 * Eine Formatvorlage ändern: oben ein Stück Papier mit Lineal, auf dem der Absatz in echter Größe steht, darunter die Einstellungen
 * für Schrift, Einzug, Abstand und Nummer. Die Einzüge lassen sich am Lineal ziehen. Erst "Vorlage ändern" übernimmt; das gilt
 * dann für alle Absätze dieser Vorlage, die nicht selbst anders formatiert sind.
 */
export function StyleDialog({ id, styles, onApply, onCancel }: StyleDialogProps) {
  const value = styles[id];
  const standard = DEFAULT_STYLES[id];
  const level = levelOfStyle(id);
  const [draft, setDraft] = useState<StyleDef>(value);
  const set = useCallback((patch: Partial<StyleDef>) => setDraft((d) => ({ ...d, ...patch })), []);
  const card = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const custom = useRef<HTMLInputElement>(null);

  /** Maß der ersten Zeile: bleibt erhalten, wenn man zwischen gerade, eingerückt und hängend wechselt (Standard von Word: 1,25 cm) */
  const lastFirst = useRef(Math.abs(value.firstLine) || 709);
  if (draft.firstLine !== 0) lastFirst.current = Math.abs(draft.firstLine);
  const special = specialOf(draft.firstLine);

  const numbering = draft.numbering;
  const patterns = level ? patternsFor(level) : [];
  const setNumbering = (patch: Partial<NumberingDef>) => numbering && set({ numbering: { ...numbering, ...patch } });
  const setFormat = (format: NumFormat | null) => {
    if (!level) return;
    if (format === null) return set({ numbering: null });
    if (numbering) return setNumbering({ format });
    // Ohne Einzug in der Vorlage bekommt sie den hängenden Einzug, den Word für die Ebene setzt
    const plain = draft.indentLeft === 0 && draft.firstLine === 0;
    const hanging = DEFAULT_NUMBER_HANGING[level as 1 | 2 | 3];
    set({ numbering: { ...defaultNumbering(level), format }, ...(plain ? { indentLeft: hanging, firstLine: -hanging } : {}) });
  };
  /** Selteneres (Startwert, Trennzeichen, eigener Text) ist zugeklappt, außer die Vorlage nutzt es schon */
  const [more, setMore] = useState(() => !!value.numbering && (value.numbering.start !== 1 || value.numbering.follow !== "tab" || !patterns.includes(value.numbering.text)));

  const label = sampleLabel(id, { ...styles, [id]: draft });
  const patternLabel = (text: string) => (numbering ? sampleLabel(id, { ...styles, [id]: { ...draft, numbering: { ...numbering, text, start: 1 } } }) : "");

  const lines = [...new Set([...LINE_PRESETS, value.lineSpacing, draft.lineSpacing])].sort((a, b) => a - b).map((v) => ({ value: v, label: lineText(v) }));
  const font = findFont(draft.fontFamily) ?? DOC_FONTS[0];
  const inList = COLORS.some((c) => c.hex === draft.color);

  // Das Lineal ist so breit wie das Papier darunter
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => card.current?.focus(), []);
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

  return createPortal(
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="confirm-card sd-card" role="dialog" aria-modal="true" aria-labelledby="sd-title" ref={card} tabIndex={-1}>
        <header className="sd-head">
          <h2 id="sd-title">{STYLE_LABELS[id]} ändern</h2>
          <button type="button" className="rb-btn" aria-label="Schließen" title="Schließen (Esc)" onClick={onCancel}>
            <X size={18} strokeWidth={1.75} />
          </button>
        </header>

        <div className="sd-body">
          <Ruler width={width} textLeft={SHEET_PAD} textWidth={Math.max(0, width - 2 * SHEET_PAD)} pxPerCm={PX_PER_CM} indents={draft} onChange={(i) => set({ indentLeft: i.indentLeft, indentRight: i.indentRight, firstLine: i.firstLine })} />
          <div className="sd-sheet" ref={sheet} aria-label="Vorschau">
            <p className="sd-other">Der Absatz davor, zum Vergleich.</p>
            <p
              className="sd-sample"
              style={{
                fontFamily: fontCss(font),
                fontSize: `${Math.min(draft.fontSize, MAX_PREVIEW_SIZE)}pt`,
                fontWeight: draft.bold ? 700 : 400,
                fontStyle: draft.italic ? "italic" : "normal",
                textDecoration: draft.underline ? "underline" : "none",
                color: draft.color ? `#${draft.color}` : "#000000",
                marginLeft: `${draft.indentLeft / 20}pt`,
                marginRight: `${draft.indentRight / 20}pt`,
                textIndent: `${draft.firstLine / 20}pt`,
                paddingTop: `${Math.min(draft.spaceBefore, MAX_PREVIEW_SPACE) / 20}pt`,
                paddingBottom: `${Math.min(draft.spaceAfter, MAX_PREVIEW_SPACE) / 20}pt`,
                lineHeight: font.lineFactor * (draft.lineSpacing / 240),
              }}
            >
              {label !== null && (
                <span className="sd-num" style={{ minWidth: numbering?.follow === "tab" ? `${draft.firstLine < 0 ? -draft.firstLine / 20 : 36}pt` : undefined }}>
                  {label}
                  {numbering?.follow === "space" ? " " : ""}
                </span>
              )}
              So sieht {STYLE_LABELS[id]} aus. Der Text ist lang genug für eine zweite Zeile, damit man den Einzug erkennt.
            </p>
            <p className="sd-other">Der Absatz danach. An ihm sieht man, wie viel Abstand die Vorlage lässt.</p>
          </div>

          <Line icon={<Type size={19} strokeWidth={1.75} />} label="Schrift">
            <Select className="sd-font" size="sm" ariaLabel="Schriftart" value={draft.fontFamily} options={FONT_OPTIONS} menuWidth={200} optionStyle={(name) => ({ fontFamily: fontCss(findFont(name) ?? DOC_FONTS[0]), fontSize: "1rem" })} onChange={(name) => set({ fontFamily: name })} />
            <UnitBox ariaLabel="Schriftgröße in Punkt" unit="pt" value={draft.fontSize} min={MIN_SIZE_PT} max={MAX_SIZE_PT} digits={1} onCommit={(v) => set({ fontSize: clampSize(v) })} />
            <div className="seg" role="group" aria-label="Auszeichnung">
              <button type="button" className={draft.bold ? "active" : undefined} aria-label="Fett" aria-pressed={draft.bold} title="Fett" onClick={() => set({ bold: !draft.bold })}>
                <Bold size={16} />
              </button>
              <button type="button" className={draft.italic ? "active" : undefined} aria-label="Kursiv" aria-pressed={draft.italic} title="Kursiv" onClick={() => set({ italic: !draft.italic })}>
                <Italic size={16} />
              </button>
              <button type="button" className={draft.underline ? "active" : undefined} aria-label="Unterstrichen" aria-pressed={draft.underline} title="Unterstrichen" onClick={() => set({ underline: !draft.underline })}>
                <Underline size={16} />
              </button>
            </div>
            <div className="sd-colors" role="group" aria-label="Textfarbe">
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
              {!inList && draft.color && <button type="button" className="rb-swatch on" style={{ backgroundColor: `#${draft.color}` }} aria-label={`Eigene Farbe #${draft.color}`} aria-pressed title={`Eigene Farbe #${draft.color}`} />}
              <button type="button" className="link-btn" onClick={() => custom.current?.click()}>
                Andere Farbe
              </button>
              <input ref={custom} className="sd-native" type="color" tabIndex={-1} aria-hidden="true" value={`#${draft.color ?? "000000"}`} onChange={(e) => set({ color: e.target.value.slice(1).toUpperCase() })} />
            </div>
          </Line>

          <Line icon={<IndentIncrease size={19} strokeWidth={1.75} />} label="Einzug">
            <UnitBox label="Links" ariaLabel="Einzug links in cm" unit="cm" step={0.25} value={cm(draft.indentLeft)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentLeft: toTwipsCm(v) })} />
            <UnitBox label="Rechts" ariaLabel="Einzug rechts in cm" unit="cm" step={0.25} value={cm(draft.indentRight)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentRight: toTwipsCm(v) })} />
            <span className="sd-break" />
            <Segment ariaLabel="Erste Zeile" label="Erste Zeile" options={SPECIAL_OPTIONS} value={special} onChange={(k) => set({ firstLine: k === "none" ? 0 : k === "first" ? lastFirst.current : -lastFirst.current })} />
            {special !== "none" && <UnitBox label="um" ariaLabel="Einzug der ersten Zeile in cm" unit="cm" step={0.25} value={cm(Math.abs(draft.firstLine))} min={0.01} max={MAX_CM} onCommit={(v) => set({ firstLine: special === "hanging" ? -toTwipsCm(v) : toTwipsCm(v) })} />}
          </Line>

          <Line icon={<UnfoldVertical size={19} strokeWidth={1.75} />} label="Abstand">
            <UnitBox label="Davor" ariaLabel="Abstand vor dem Absatz in Punkt" unit="pt" value={pt(draft.spaceBefore)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceBefore: toTwipsPt(v) })} />
            <UnitBox label="Danach" ariaLabel="Abstand nach dem Absatz in Punkt" unit="pt" value={pt(draft.spaceAfter)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceAfter: toTwipsPt(v) })} />
            <Segment ariaLabel="Zeilenabstand" label="Zeilen" options={lines} value={draft.lineSpacing} onChange={(v) => set({ lineSpacing: v })} />
          </Line>

          {level !== null && (
            <Line icon={<ListOrdered size={19} strokeWidth={1.75} />} label="Nummerierung">
              <Segment ariaLabel="Zahlenart" options={FORMAT_OPTIONS} value={numbering?.format ?? null} onChange={setFormat} />
              {numbering && (
                <>
                  <span className="sd-break" />
                  <Segment ariaLabel="Schreibweise der Nummer" options={patterns.map((p) => ({ value: p, label: patternLabel(p) }))} value={numbering.text} onChange={(text) => setNumbering({ text })} />
                  <button type="button" className="link-btn" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                    {more ? "Weniger" : "Mehr"}
                  </button>
                </>
              )}
              {numbering && more && (
                <>
                  <span className="sd-break" />
                  <UnitBox label="Beginnt bei" ariaLabel="Die Nummerierung beginnt bei" value={numbering.start} min={0} max={MAX_NUM_START} digits={0} onCommit={(v) => setNumbering({ start: v })} />
                  <Segment ariaLabel="Was auf die Nummer folgt" options={FOLLOW_OPTIONS} value={numbering.follow} onChange={(follow) => setNumbering({ follow })} />
                  <span className="sd-break" />
                  <label className="unit-box">
                    <span className="unit-label">Eigener Text</span>
                    <input className="unit-input sd-pattern" type="text" spellCheck={false} aria-label="Eigener Text der Nummer" aria-describedby="sd-pattern-hint" maxLength={MAX_NUM_TEXT} value={numbering.text} onChange={(e) => setNumbering({ text: e.target.value })} />
                  </label>
                  <p className="sd-hint" id="sd-pattern-hint">
                    %{level} ist die Zahl dieser Überschrift. „Kapitel %{level}“ ergibt „{patternLabel(`Kapitel %${level}`)}“.
                  </p>
                </>
              )}
            </Line>
          )}
        </div>

        <footer className="sd-foot">
          <button type="button" className="link-btn" onClick={() => setDraft(standard)} disabled={sameStyle(draft, standard)}>
            Wie in Word
          </button>
          <SecondaryButton onClick={onCancel}>Abbrechen</SecondaryButton>
          <Button onClick={() => onApply(draft)} disabled={sameStyle(draft, value)}>
            Vorlage ändern
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
