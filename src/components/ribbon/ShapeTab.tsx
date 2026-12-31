import { useEditorState, type Editor } from "@tiptap/react";
import { AlignVerticalJustifyCenter, AlignVerticalJustifyStart, BringToFront, ChevronDown, Image as ImageIcon, PaintBucket, PenLine, SendToBack, Trash2 } from "lucide-react";
import { inlineImage, removeShape, selectedShape, updateShape } from "../../editor/extensions/Shapes";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { isLine, isPicture, type Shape } from "../../editor/shapes";
import { ColorPalette } from "./ColorPalette";
import { RibbonBigButton, RibbonGroup, RibbonRow, RibbonStack, RibbonTextButton, useDropdown } from "./RibbonParts";
import { UnitBox } from "./UnitBox";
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
  return (
    <>
      <RibbonGroup label={picture ? "Rahmen" : isLine(shape.kind) ? "Linie" : "Füllung und Kontur"}>
        {!isLine(shape.kind) && !picture && (
          <RibbonRow>
            <ShapeColorButton label="Füllung" icon={PaintBucket} current={shape.fill} none="Keine Füllung" onPick={(fill) => change({ fill })} />
          </RibbonRow>
        )}
        <RibbonRow>
          <ShapeColorButton label="Kontur" icon={PenLine} current={shape.stroke} none="Keine Kontur" onPick={(stroke) => change({ stroke })} width={shape.strokeWidth} onWidth={(strokeWidth) => change({ strokeWidth, stroke: shape.stroke ?? "000000" })} />
        </RibbonRow>
      </RibbonGroup>

      {/* Schrift und Ausrichtung des Textes stehen unter "Start"; die Lage in der Form gibt es dort nicht */}
      {!isLine(shape.kind) && !picture && (
        <RibbonGroup label="Text in der Form">
          <RibbonStack>
            <RibbonTextButton icon={AlignVerticalJustifyStart} label="Oben" title="Text oben in der Form" active={!!shape.textTop} onClick={() => change({ textTop: true })} />
            <RibbonTextButton icon={AlignVerticalJustifyCenter} label="Mitte" title="Text in der Mitte der Form" active={!shape.textTop} onClick={() => change({ textTop: undefined })} />
          </RibbonStack>
        </RibbonGroup>
      )}

      <RibbonGroup label="Größe">
        {(["width", "height"] as const).map((key) => (
          <RibbonRow key={key}>
            <UnitBox
              label={key === "width" ? "Breite" : "Höhe"}
              ariaLabel={`${key === "width" ? "Breite" : "Höhe"} in Zentimetern`}
              unit="cm"
              step={0.1}
              // Eine Linie darf in einer Richtung 0 sein (waagrecht oder senkrecht)
              min={isLine(shape.kind) ? 0 : 0.1}
              max={52}
              value={Math.round((shape[key] / PX_PER_CM) * 100) / 100}
              onCommit={(v) => change({ [key]: v * PX_PER_CM })}
            />
          </RibbonRow>
        ))}
      </RibbonGroup>

      <RibbonGroup label="Anordnen">
        <div className="rb-row">
          <RibbonStack>
            <RibbonTextButton icon={BringToFront} label="Vor den Text" active={!shape.behind} onClick={() => change({ behind: false })} />
            <RibbonTextButton icon={SendToBack} label="Hinter den Text" active={shape.behind} onClick={() => change({ behind: true })} />
          </RibbonStack>
          {picture && <RibbonBigButton icon={ImageIcon} label="Im Text" onClick={() => inlineImage(editor.view, selected, { left: twipsToPx(setup.marginLeft), width: twipsToPx(setup.width - setup.marginLeft - setup.marginRight) })} />}
        </div>
      </RibbonGroup>

      <RibbonGroup label="Löschen" unnamed>
        <RibbonBigButton icon={Trash2} label="Löschen" onClick={() => removeShape(editor.view, selected)} />
      </RibbonGroup>
    </>
  );
}
