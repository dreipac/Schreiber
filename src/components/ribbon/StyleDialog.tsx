import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Bold, ChevronDown, Italic, Underline, X } from "lucide-react";
import { STANDARD_COLORS, TEXT_COLORS, THEME_COLORS } from "../../editor/colors";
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
import { MAX_INDENT_TWIPS, MAX_SPACE_TWIPS, STYLE_LABELS, sameStyle, type DocStyles, type StyleDef, type StyleId } from "../../editor/styles";
import { Button } from "../ui/Button";
import { Ruler } from "../ui/Ruler";
import { SecondaryButton } from "../ui/SecondaryButton";
import { Segment } from "../ui/Segment";
import { Select } from "../ui/Select";
import { UnitBox } from "./UnitBox";
import { ColorPalette } from "./ColorPalette";
import { useDropdown } from "./RibbonParts";
import { useNativeColor } from "./useNativeColor";
import { NoteNumberFields, NotePreview, type NoteStyles } from "../notes/NoteStyleParts";
import { DEFAULT_NOTES, formatNote, sameNotes, type NoteSettings } from "../../editor/notes";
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
  { value: "none", label: "Erste Zeile gerade" },
  { value: "first", label: "Erste Zeile eingerückt" },
  { value: "hanging", label: "Erste Zeile hängend" },
];
const specialOf = (firstLine: number): Special => (firstLine > 0 ? "first" : firstLine < 0 ? "hanging" : "none");

const FORMAT_OPTIONS: { value: NumFormat | null; label: string }[] = [{ value: null, label: "Ohne Nummer" }, ...NUM_FORMATS.map((f) => ({ value: f, label: NUM_FORMAT_LABELS[f] }))];
const FOLLOW_OPTIONS = NUM_FOLLOWS.map((f) => ({ value: f, label: f === "none" ? "Nichts danach" : `Danach ${NUM_FOLLOW_LABELS[f]}` }));

/** Die üblichen Schreibweisen der Nummer: "1", "1.", "1)" und ab der zweiten Ebene "1.1", "1.1." und nur die eigene Zahl */
const patternsFor = (level: number) => (level === 1 ? ["%1", "%1.", "%1)"] : [defaultNumberText(level), `${defaultNumberText(level)}.`, `%${level}.`, `%${level})`]);

/** Eine Gruppe von Einstellungen in der rechten Spalte */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sd-group" aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

interface StyleDialogProps {
  id: StyleId;
  /** Alle Vorlagen des Dokuments: Die Nummer einer Überschrift hängt auch von den Ebenen darüber ab */
  styles: DocStyles;
  onApply: (value: StyleDef) => void;
  onCancel: () => void;
  /**
   * Bei Fuß- und Endnoten: ihre Zählweise. Der Dialog bearbeitet dann beide Arten (oben umschaltbar), und statt `onApply`
   * gilt dieses hier.
   */
  notes?: { value: NoteSettings; onApply: (styles: NoteStyles, numbering: NoteSettings) => void };
}

/**
 * Eine Formatvorlage ändern: links ein Blatt mit Lineal, auf dem der Absatz in echter Größe steht, rechts die Einstellungen
 * für Schrift, Absatz und Nummer. Die Einzüge lassen sich am Lineal ziehen. Erst "Vorlage ändern" übernimmt; das gilt
 * dann für alle Absätze dieser Vorlage, die nicht selbst anders formatiert sind. Fuß- und Endnoten zeigt das Blatt am
 * Seiten- bzw. Dokumentende.
 */
export function StyleDialog({ id: initial, styles, onApply, onCancel, notes }: StyleDialogProps) {
  const [id, setId] = useState(initial);
  const value = styles[id];
  const level = levelOfStyle(id);
  /** Der Entwurf je Vorlage: beim Umschalten zwischen Fuß- und Endnote bleibt beides erhalten */
  const [drafts, setDrafts] = useState<Partial<DocStyles>>({});
  const draft = drafts[id] ?? value;
  const set = useCallback((patch: Partial<StyleDef>) => setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? styles[id]), ...patch } })), [id, styles]);

  /** "foot" oder "end" bei den Vorlagen der Fuß- und Endnoten, sonst null */
  const note = id === "footnote" ? "foot" : id === "endnote" ? "end" : null;
  const [counting, setCounting] = useState(notes?.value ?? DEFAULT_NOTES);
  const noteStyles: NoteStyles = { footnote: drafts.footnote ?? styles.footnote, endnote: drafts.endnote ?? styles.endnote };
  const both = note !== null && notes !== undefined;
  const unchanged = both ? sameStyle(noteStyles.footnote, styles.footnote) && sameStyle(noteStyles.endnote, styles.endnote) && sameNotes(counting, notes.value) : sameStyle(draft, value);
  const card = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const colors = useDropdown();
  const pickColor = (color: string | null) => {
    colors.close();
    set({ color });
  };
  const custom = useNativeColor(pickColor);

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
  const colorName = [...TEXT_COLORS, ...THEME_COLORS.flat(), ...STANDARD_COLORS].find((c) => c.hex === draft.color)?.label ?? `#${draft.color}`;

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
  // Esc schließt zuerst die Farbauswahl, dann den Dialog. Einmal angemeldet, läuft diese Prüfung vor der der Farbauswahl.
  const escape = useRef(() => {});
  escape.current = () => {
    if (!colors.open) onCancel();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        escape.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sampleCss: CSSProperties = {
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
  };
  const body = findFont(styles.paragraph.fontFamily) ?? DOC_FONTS[0];
  const bodyCss: CSSProperties = { fontFamily: fontCss(body), fontSize: `${styles.paragraph.fontSize}pt`, lineHeight: body.lineFactor };

  return createPortal(
    <div className="confirm-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="confirm-card sd-card" role="dialog" aria-modal="true" aria-labelledby="sd-title" ref={card} tabIndex={-1}>
        <header className="sd-head">
          <h2 id="sd-title">{both ? "Fuß- und Endnoten" : STYLE_LABELS[id]} ändern</h2>
          {both && (
            <div className="sd-kind">
              <Segment
                ariaLabel="Art der Note"
                options={[
                  { value: "footnote", label: "Fußnote" },
                  { value: "endnote", label: "Endnote" },
                ]}
                value={id}
                onChange={(kind) => setId(kind as StyleId)}
              />
            </div>
          )}
          <button type="button" className="rb-btn" aria-label="Schließen" title="Schließen (Esc)" onClick={onCancel}>
            <X size={18} strokeWidth={1.75} />
          </button>
        </header>

        <div className="sd-two">
          <div className="sd-desk">
            <Ruler width={width} textLeft={SHEET_PAD} textWidth={Math.max(0, width - 2 * SHEET_PAD)} pxPerCm={PX_PER_CM} indents={draft} onChange={(i) => set({ indentLeft: i.indentLeft, indentRight: i.indentRight, firstLine: i.firstLine })} />
            <div className="sd-sheet" ref={sheet} aria-label="Vorschau">
              {note ? (
                <NotePreview foot={note === "foot"} label={formatNote(counting[note].start, counting[note].format)} body={bodyCss} style={sampleCss} />
              ) : (
                <>
                  <p className="sd-other">Der Absatz davor, zum Vergleich. An ihm sieht man, wie weit die Vorlage vom Text darüber wegrückt und ob die Schriften zueinander passen.</p>
                  <p className="sd-sample" style={sampleCss}>
                    {label !== null && (
                      <span className="sd-num" style={{ minWidth: numbering?.follow === "tab" ? `${draft.firstLine < 0 ? -draft.firstLine / 20 : 36}pt` : undefined }}>
                        {label}
                        {numbering?.follow === "space" ? " " : ""}
                      </span>
                    )}
                    So sieht {STYLE_LABELS[id]} aus. Der Text ist lang genug für eine zweite Zeile, damit man den Einzug erkennt.
                  </p>
                  <p className="sd-other">Der Absatz danach. An ihm sieht man, wie viel Abstand die Vorlage lässt und wo der Text darunter beginnt. Er läuft über mehrere Zeilen, so wie es im Dokument auch wäre.</p>
                  <p className="sd-other">Noch ein Absatz, damit das Blatt wie eine Seite wirkt und nicht wie ein schmaler Streifen. So lässt sich die Vorlage im Zusammenhang beurteilen.</p>
                </>
              )}
            </div>
          </div>

          <div className="sd-panel">
            <Group title="Schrift">
              <div className="sd-row">
                <Select size="sm" ariaLabel="Schriftart" value={draft.fontFamily} options={FONT_OPTIONS} menuWidth={200} optionStyle={(name) => ({ fontFamily: fontCss(findFont(name) ?? DOC_FONTS[0]), fontSize: "1rem" })} onChange={(name) => set({ fontFamily: name })} />
                <div className="sd-size">
                  <UnitBox ariaLabel="Schriftgröße in Punkt" unit="pt" value={draft.fontSize} min={MIN_SIZE_PT} max={MAX_SIZE_PT} digits={1} onCommit={(v) => set({ fontSize: clampSize(v) })} />
                </div>
              </div>
              <div className="sd-row">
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
                <button ref={colors.trigger} type="button" className="sd-colorbtn" aria-haspopup="true" aria-expanded={colors.open} title={`Textfarbe: ${draft.color ? colorName : "Automatisch"}`} onClick={colors.toggle}>
                  <i className={draft.color ? undefined : "auto"} style={draft.color ? { backgroundColor: `#${draft.color}` } : undefined} />
                  Farbe
                  <ChevronDown size={15} />
                </button>
                <input ref={custom.input} className="sd-native" type="color" tabIndex={-1} aria-hidden="true" defaultValue={`#${value.color ?? "000000"}`} />
                {colors.render(
                  <div className="rb-palette">
                    <ColorPalette current={draft.color} onPick={pickColor} />
                    <div className="sd-pop-foot">
                      <button type="button" className="link-btn" onClick={() => pickColor(null)}>
                        Automatisch
                      </button>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          colors.close();
                          custom.openPicker();
                        }}
                      >
                        Andere Farbe
                      </button>
                    </div>
                  </div>,
                  "sd-pop",
                )}
              </div>
            </Group>

            <Group title="Absatz">
              <div className="sd-row">
                <UnitBox label="Links" ariaLabel="Einzug links in cm" unit="cm" step={0.25} value={cm(draft.indentLeft)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentLeft: toTwipsCm(v) })} />
                <UnitBox label="Rechts" ariaLabel="Einzug rechts in cm" unit="cm" step={0.25} value={cm(draft.indentRight)} min={-MAX_CM} max={MAX_CM} onCommit={(v) => set({ indentRight: toTwipsCm(v) })} />
              </div>
              <div className="sd-row">
                <Select size="sm" ariaLabel="Erste Zeile" options={SPECIAL_OPTIONS} value={special} onChange={(k) => set({ firstLine: k === "none" ? 0 : k === "first" ? lastFirst.current : -lastFirst.current })} />
                {special !== "none" && (
                  <div className="sd-size">
                    <UnitBox ariaLabel="Einzug der ersten Zeile in cm" unit="cm" step={0.25} value={cm(Math.abs(draft.firstLine))} min={0.01} max={MAX_CM} onCommit={(v) => set({ firstLine: special === "hanging" ? -toTwipsCm(v) : toTwipsCm(v) })} />
                  </div>
                )}
              </div>
              <div className="sd-row">
                <UnitBox label="Davor" ariaLabel="Abstand vor dem Absatz in Punkt" unit="pt" value={pt(draft.spaceBefore)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceBefore: toTwipsPt(v) })} />
                <UnitBox label="Danach" ariaLabel="Abstand nach dem Absatz in Punkt" unit="pt" value={pt(draft.spaceAfter)} min={0} max={pt(MAX_SPACE_TWIPS)} digits={1} onCommit={(v) => set({ spaceAfter: toTwipsPt(v) })} />
              </div>
              <div className="sd-row sd-lines">
                <Segment ariaLabel="Zeilenabstand" label="Zeilen" options={lines} value={draft.lineSpacing} onChange={(v) => set({ lineSpacing: v })} />
              </div>
            </Group>

            {both && (
              <Group title="Nummer">
                <NoteNumberFields name={note === "foot" ? "Fußnoten" : "Endnoten"} foot={note === "foot"} value={counting[note]} onChange={(next) => setCounting((c) => ({ ...c, [note]: next }))} />
              </Group>
            )}

            {level !== null && (
              <Group title="Nummer">
                <div className="sd-row">
                  <Select size="sm" ariaLabel="Zahlenart" options={FORMAT_OPTIONS} value={numbering?.format ?? null} onChange={setFormat} />
                </div>
                {numbering && (
                  <div className="sd-row">
                    <Segment ariaLabel="Schreibweise der Nummer" options={patterns.map((p) => ({ value: p, label: patternLabel(p) }))} value={numbering.text} onChange={(text) => setNumbering({ text })} />
                    <button type="button" className="link-btn" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                      {more ? "Weniger" : "Mehr"}
                    </button>
                  </div>
                )}
                {numbering && more && (
                  <>
                    <div className="sd-row">
                      <div className="sd-start">
                        <UnitBox label="Beginnt bei" ariaLabel="Die Nummerierung beginnt bei" value={numbering.start} min={0} max={MAX_NUM_START} digits={0} onCommit={(v) => setNumbering({ start: v })} />
                      </div>
                      <Select size="sm" ariaLabel="Was auf die Nummer folgt" options={FOLLOW_OPTIONS} value={numbering.follow} onChange={(follow) => setNumbering({ follow })} />
                    </div>
                    <div className="sd-row">
                      <label className="unit-box">
                        <span className="unit-label">Eigener Text</span>
                        <input className="unit-input sd-pattern" type="text" spellCheck={false} aria-label="Eigener Text der Nummer" aria-describedby="sd-pattern-hint" maxLength={MAX_NUM_TEXT} value={numbering.text} onChange={(e) => setNumbering({ text: e.target.value })} />
                      </label>
                    </div>
                    <p className="sd-hint" id="sd-pattern-hint">
                      %{level} ist die Zahl dieser Überschrift.
                    </p>
                  </>
                )}
              </Group>
            )}
          </div>
        </div>

        <footer className="sd-foot">
          <SecondaryButton onClick={onCancel}>Abbrechen</SecondaryButton>
          <Button onClick={() => (both ? notes.onApply(noteStyles, counting) : onApply(draft))} disabled={unchanged}>
            Vorlage ändern
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
