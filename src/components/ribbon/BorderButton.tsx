import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDown, Grid2x2 } from "lucide-react";
import { DEFAULT_LINE, lineCss, LINE_SIZES, LINE_STYLES, PRESETS, type Line, type Preset } from "../../editor/table/borders";
import { borderState } from "../../editor/table/TableTools";
import { useDropdown } from "./RibbonParts";
import { useNativeColor } from "./useNativeColor";

/** Womit gezeichnet wird; bleibt, auch wenn man den Reiter wechselt */
let lastPen: Line = DEFAULT_LINE;

const PEN_COLORS = [
  { hex: "000000", label: "Schwarz" },
  { hex: "7F7F7F", label: "Grau" },
  { hex: "BFBFBF", label: "Hellgrau" },
  { hex: "FFFFFF", label: "Weiß" },
  { hex: "156082", label: "Blaugrün" },
  { hex: "0070C0", label: "Blau" },
  { hex: "00B050", label: "Grün" },
  { hex: "C00000", label: "Dunkelrot" },
];

const SIZE_LABELS: Record<number, string> = { 2: "¼", 4: "½", 6: "¾", 8: "1", 12: "1½", 18: "2¼", 24: "3", 36: "4½", 48: "6" };

/** Vier Zellen; die Linien, um die es geht, sind durchgezogen, die übrigen nur angedeutet */
function PresetIcon({ preset }: { preset: Preset }) {
  const parts = new Set<string>(preset === "none" ? [] : PRESETS.find((p) => p.id === preset)!.parts);
  const lines: [string, string][] = [
    ["top", "M3 3h16"],
    ["bottom", "M3 19h16"],
    ["left", "M3 3v16"],
    ["right", "M19 3v16"],
    ["insideH", "M3 11h16"],
    ["insideV", "M11 3v16"],
  ];
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" aria-hidden="true">
      {lines.map(([part, d]) => (parts.has(part) ? null : <path key={part} d={d} strokeWidth="1" strokeDasharray="1 2" opacity="0.55" />))}
      {lines.map(([part, d]) => (parts.has(part) ? <path key={part} d={d} strokeWidth="1.8" strokeLinecap="square" /> : null))}
    </svg>
  );
}

/**
 * "Rahmen" wie in Word: oben die Linien, die man ein- und ausschaltet (gedrückt heißt: sind mit diesem Stift gezogen),
 * darunter Stärke, Stil und Farbe des Stifts. Die Fläche bleibt offen, damit man mehrere Linien wählen kann.
 */
export function BorderButton({ editor, disabled }: { editor: Editor | null; disabled?: boolean }) {
  const { open, trigger, toggle, render } = useDropdown();
  const [pen, setPen] = useState(lastPen);
  const change = (patch: Partial<Line>) => {
    lastPen = { ...pen, ...patch };
    setPen(lastPen);
  };
  const { input, openPicker } = useNativeColor((color) => change({ color }));
  const state = useEditorState({
    editor,
    selector: ({ editor }) => (editor && open ? borderState(editor.state, pen, PRESETS.map((p) => p.id)) : null),
  });
  // Der Stift ändert sich ohne Transaktion, deshalb hier rechnen statt im Selektor zu merken
  const now = editor && open && state ? borderState(editor.state, pen, PRESETS.map((p) => p.id)) : { active: [], possible: [] };

  return (
    <>
      <button ref={trigger} type="button" className={`rb-big${open ? " open" : ""}`} aria-haspopup="true" aria-expanded={open} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        <span className="rb-big-icon">
          <Grid2x2 size={22} strokeWidth={1.6} />
        </span>
        <span>
          Rahmen <ChevronDown size={11} />
        </span>
      </button>
      <input ref={input} className="rb-native-color" type="color" tabIndex={-1} aria-hidden="true" defaultValue="#000000" />
      {render(
        <div className="rb-borders">
          <div className="rb-presets" role="group" aria-label="Rahmenlinien">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`rb-preset${now.active.includes(p.id) ? " on" : ""}`}
                title={p.label}
                aria-label={p.label}
                aria-pressed={now.active.includes(p.id)}
                disabled={!now.possible.includes(p.id)}
                onClick={() => editor?.chain().focus().setTableBorders(p.id, pen).run()}
              >
                <PresetIcon preset={p.id} />
              </button>
            ))}
          </div>
          <div className="rb-menu-sep" />
          <span className="rb-pop-title">Stärke in Punkt</span>
          <div className="rb-options">
            {LINE_SIZES.map((size) => (
              <button key={size} type="button" className={`rb-option${pen.size === size ? " on" : ""}`} aria-pressed={pen.size === size} onClick={() => change({ size })}>
                {SIZE_LABELS[size]}
              </button>
            ))}
          </div>
          <span className="rb-pop-title">Stil</span>
          <div className="rb-options">
            {LINE_STYLES.map((s) => (
              <button key={s.id} type="button" className={`rb-option line${pen.style === s.id ? " on" : ""}`} title={s.label} aria-label={s.label} aria-pressed={pen.style === s.id} onClick={() => change({ style: s.id })}>
                <i style={{ borderTop: lineCss({ style: s.id, size: s.id === "double" ? 8 : 12, color: "000000" }).replace("#000000", "currentColor") }} />
              </button>
            ))}
          </div>
          <span className="rb-pop-title">Farbe</span>
          <div className="rb-options">
            {PEN_COLORS.map((c) => (
              <button key={c.hex} type="button" className={`rb-tile${pen.color === c.hex ? " on" : ""}`} style={{ backgroundColor: `#${c.hex}` }} title={c.label} aria-label={c.label} aria-pressed={pen.color === c.hex} onClick={() => change({ color: c.hex })} />
            ))}
            <button type="button" className="rb-option" onClick={openPicker}>
              …
            </button>
          </div>
        </div>,
      )}
    </>
  );
}
