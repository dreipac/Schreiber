import { useEditorState, type Editor } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, Bold, BringToFront, ChevronDown, Copy, Image as ImageIcon, Italic, PaintBucket, PenLine, SendToBack, Trash2, Type } from "lucide-react";
import { duplicateShape, inlineImage, removeShape, selectedShape, updateShape } from "../../editor/extensions/Shapes";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { DEFAULT_TEXT_SIZE, isLine, isPicture, type Shape } from "../../editor/shapes";
import { ColorPalette } from "./ColorPalette";
import { NumberField } from "./NumberField";
import { RibbonGroup, RibbonRow, RibbonTextButton, useDropdown } from "./RibbonParts";
import { useNativeColor } from "./useNativeColor";

const PX_PER_CM = 96 / 2.54;
const PX_PER_PT = 96 / 72;
/** Die Stärken, die Word bei der Kontur anbietet (in pt) */
const WIDTHS = [0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6];

const comma = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");

/** "Füllung" und "Kontur": die Farben wie bei der Schattierung, bei der Kontur dazu die Stärke */
function ShapeColorButton({ label, icon: Icon, current, none, onPick, width, onWidth }: { label: string; icon: typeof PaintBucket; current: string | null; none: string; onPick: (hex: string | null) => void; width?: number; onWidth?: (px: number) => void }) {
  const { open, trigger, toggle, close, render } = useDropdown();
  const pick = (hex: string | null) => {
    close();
    onPick(hex);
  };
  const { input, openPicker } = useNativeColor(pick);

  return (
    <>
      <button ref={trigger} type="button" className={`rb-btn rb-wide${open ? " active" : ""}`} aria-haspopup="true" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        <Icon size={16} strokeWidth={1.75} />
        <span>{label}</span>
        <i className={`rb-swatch${current === null ? " none" : ""}`} style={current ? { backgroundColor: `#${current}` } : undefined} />
        <ChevronDown size={13} />
      </button>
      <input ref={input} className="rb-native-color" type="color" tabIndex={-1} aria-hidden="true" defaultValue="#156082" />
      {open &&
        render(
          <div className="rb-palette">
            <ColorPalette current={current} onPick={pick} />
            <div className="rb-menu-sep" />
            <button type="button" className={`rb-menu-item${current === null ? " on" : ""}`} onClick={() => pick(null)}>
              <span>{none}</span>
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
            {onWidth && (
              <>
                <span className="rb-pop-title">Stärke</span>
                <div className="rb-widths">
                  {WIDTHS.map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      className={`rb-menu-item${width !== undefined && Math.abs(width - pt * PX_PER_PT) < 0.05 ? " on" : ""}`}
                      onClick={() => {
                        close();
                        onWidth(pt * PX_PER_PT);
                      }}
                    >
                      <span>{comma(pt)} pt</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>,
        )}
    </>
  );
}

/** Reiter "Form": erscheint, solange eine Form markiert ist */
export function ShapeTab({ editor, setup }: { editor: Editor | null; setup: PageSetup }) {
  const selected = useEditorState({ editor, selector: ({ editor }) => (editor ? selectedShape(editor.state) : null) });
  if (!editor || !selected) return null;
  const { shape } = selected;
  // Ein frei stehendes Bild hat Rahmen, Größe und Anordnung, aber keine Füllung und keinen Text
  const picture = isPicture(shape);
  const change = (patch: Partial<Shape>) => {
    updateShape(editor.view, selected, patch);
    editor.view.focus();
  };
  const size = (key: "width" | "height", text: string) => {
    const v = parseFloat(text.replace(",", "."));
    // Eine Linie darf in einer Richtung 0 sein (waagrecht oder senkrecht)
    if (Number.isFinite(v) && (v > 0 || (v === 0 && isLine(shape.kind)))) change({ [key]: Math.min(v * PX_PER_CM, 2000) });
  };

  return (
    <>
      <RibbonGroup label="Formarten">
        {!isLine(shape.kind) && !picture && (
          <RibbonRow>
            <ShapeColorButton label="Füllung" icon={PaintBucket} current={shape.fill} none="Keine Füllung" onPick={(fill) => change({ fill })} />
          </RibbonRow>
        )}
        <RibbonRow>
          <ShapeColorButton label="Kontur" icon={PenLine} current={shape.stroke} none="Keine Kontur" onPick={(stroke) => change({ stroke })} width={shape.strokeWidth} onWidth={(strokeWidth) => change({ strokeWidth, stroke: shape.stroke ?? "000000" })} />
        </RibbonRow>
      </RibbonGroup>

      {!isLine(shape.kind) && !picture && (
        <RibbonGroup label="Text">
          <RibbonRow>
            <span className="rb-field-label">Größe</span>
            <NumberField
              label="Schriftgröße in Punkt"
              value={comma(shape.textSize ?? DEFAULT_TEXT_SIZE)}
              onCommit={(t) => {
                const v = parseFloat(t.replace(",", "."));
                if (Number.isFinite(v) && v >= 1 && v <= 400) change({ textSize: v });
              }}
            />
            <span className="rb-static">pt</span>
            <RibbonTextButton icon={Bold} label="Fett" active={!!shape.textBold} onClick={() => change({ textBold: !shape.textBold })} />
            <RibbonTextButton icon={Italic} label="Kursiv" active={!!shape.textItalic} onClick={() => change({ textItalic: !shape.textItalic })} />
          </RibbonRow>
          <RibbonRow>
            <RibbonTextButton icon={AlignLeft} label="Links" active={!shape.textAlign || shape.textAlign === "left"} onClick={() => change({ textAlign: undefined })} />
            <RibbonTextButton icon={AlignCenter} label="Mitte" active={shape.textAlign === "center"} onClick={() => change({ textAlign: "center" })} />
            <RibbonTextButton icon={AlignRight} label="Rechts" active={shape.textAlign === "right"} onClick={() => change({ textAlign: "right" })} />
          </RibbonRow>
          <RibbonRow>
            <ShapeColorButton label="Textfarbe" icon={Type} current={shape.textColor ?? null} none="Automatisch" onPick={(textColor) => change({ textColor: textColor ?? undefined })} />
            <RibbonTextButton icon={Type} label={shape.textTop ? "Oben" : "Mitte"} active={!!shape.textTop} onClick={() => change({ textTop: shape.textTop ? undefined : true })} />
          </RibbonRow>
        </RibbonGroup>
      )}

      <RibbonGroup label="Größe">
        <RibbonRow>
          <span className="rb-field-label">Breite</span>
          <NumberField label="Breite in Zentimetern" value={comma(shape.width / PX_PER_CM)} onCommit={(t) => size("width", t)} />
          <span className="rb-static">cm</span>
        </RibbonRow>
        <RibbonRow>
          <span className="rb-field-label">Höhe</span>
          <NumberField label="Höhe in Zentimetern" value={comma(shape.height / PX_PER_CM)} onCommit={(t) => size("height", t)} />
          <span className="rb-static">cm</span>
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Anordnen">
        <RibbonRow>
          <RibbonTextButton icon={BringToFront} label="Vor den Text" active={!shape.behind} onClick={() => change({ behind: false })} />
          <RibbonTextButton icon={Copy} label="Duplizieren" onClick={() => duplicateShape(editor.view, selected)} />
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={SendToBack} label="Hinter den Text" active={shape.behind} onClick={() => change({ behind: true })} />
          <RibbonTextButton icon={Trash2} label="Löschen" onClick={() => removeShape(editor.view, selected)} />
        </RibbonRow>
        {picture && (
          <RibbonRow>
            <RibbonTextButton icon={ImageIcon} label="Im Text" onClick={() => inlineImage(editor.view, selected, { left: twipsToPx(setup.marginLeft), width: twipsToPx(setup.width - setup.marginLeft - setup.marginRight) })} />
          </RibbonRow>
        )}
      </RibbonGroup>
    </>
  );
}
