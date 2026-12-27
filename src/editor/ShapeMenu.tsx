import { useState } from "react";
import { BringToFront, Captions, ChevronDown, Copy, PaintBucket, PenLine, SendToBack, Trash2, Type } from "lucide-react";
import { ContextMenu } from "../components/ContextMenu";
import { ColorPalette } from "../components/ribbon/ColorPalette";
import { isLine, isPicture, type Shape } from "./shapes";

interface ShapeMenuProps {
  x: number;
  y: number;
  shape: Shape;
  onClose: () => void;
  onChange: (patch: Partial<Shape>) => void;
  onEditText: () => void;
  /** Nur bei einem frei stehenden Bild: "Beschriftung einfügen" */
  onCaption: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

/** Rechtsklick auf eine Form */
export function ShapeMenu({ x, y, shape, onClose, onChange, onEditText, onCaption, onDuplicate, onRemove }: ShapeMenuProps) {
  const [colors, setColors] = useState<"fill" | "stroke" | null>(null);
  const run = (action: () => void) => () => {
    action();
    onClose();
  };
  const section = (id: "fill" | "stroke", label: string, Icon: typeof PaintBucket, none: string) => (
    <>
      <button type="button" role="menuitem" className="rb-menu-item" aria-expanded={colors === id} onClick={() => setColors(colors === id ? null : id)}>
        <Icon size={14} /> <span>{label}</span>
        <ChevronDown size={13} />
      </button>
      {colors === id && (
        <div className="rb-palette rb-palette-inline">
          <ColorPalette current={shape[id]} onPick={(hex) => run(() => onChange({ [id]: hex }))()} />
          <button type="button" className={`rb-menu-item${shape[id] === null ? " on" : ""}`} onClick={run(() => onChange({ [id]: null }))}>
            <span>{none}</span>
          </button>
        </div>
      )}
    </>
  );

  return (
    <ContextMenu x={x} y={y} onClose={onClose}>
      {!isLine(shape.kind) && !isPicture(shape) && (
        <button type="button" role="menuitem" className="rb-menu-item" onClick={run(onEditText)}>
          <Type size={14} /> <span>{shape.text ? "Text bearbeiten" : "Text hinzufügen"}</span>
        </button>
      )}
      {isPicture(shape) && (
        <button type="button" role="menuitem" className="rb-menu-item" onClick={run(onCaption)}>
          <Captions size={14} /> <span>Beschriftung einfügen …</span>
        </button>
      )}
      <button type="button" role="menuitem" className="rb-menu-item" onClick={run(onDuplicate)}>
        <Copy size={14} /> <span>Duplizieren</span>
      </button>
      <button type="button" role="menuitem" className="rb-menu-item" onClick={run(onRemove)}>
        <Trash2 size={14} /> <span>Löschen</span>
      </button>
      <div className="rb-menu-sep" />
      <button type="button" role="menuitem" className={`rb-menu-item${shape.behind ? "" : " on"}`} onClick={run(() => onChange({ behind: false }))}>
        <BringToFront size={14} /> <span>Vor den Text</span>
      </button>
      <button type="button" role="menuitem" className={`rb-menu-item${shape.behind ? " on" : ""}`} onClick={run(() => onChange({ behind: true }))}>
        <SendToBack size={14} /> <span>Hinter den Text</span>
      </button>
      <div className="rb-menu-sep" />
      {!isLine(shape.kind) && !isPicture(shape) && section("fill", "Füllung", PaintBucket, "Keine Füllung")}
      {section("stroke", "Kontur", PenLine, "Keine Kontur")}
    </ContextMenu>
  );
}
