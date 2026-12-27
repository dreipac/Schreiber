import { useEffect, useRef, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { DEFAULT_TEXT_SIZE, TEXT_PAD_X, TEXT_PAD_Y, flipTransform, isLine, linePaths, shapePath, textColorOf, type Shape } from "./shapes";

interface ShapeDrawingProps {
  shape: Shape;
  onPointerDown?: (e: PointerEvent) => void;
  onContextMenu?: (e: MouseEvent) => void;
  onDoubleClick?: (e: MouseEvent) => void;
}

/** Die Schrift des Textes in einer Form: Größe, Farbe, Auszeichnung, Ausrichtung und Lage oben oder in der Mitte */
function textStyle(shape: Shape): CSSProperties {
  return {
    padding: `${TEXT_PAD_Y}px ${TEXT_PAD_X}px`,
    fontSize: `${shape.textSize ?? DEFAULT_TEXT_SIZE}pt`,
    color: `#${textColorOf(shape)}`,
    fontWeight: shape.textBold ? 700 : 400,
    fontStyle: shape.textItalic ? "italic" : "normal",
    textAlign: shape.textAlign ?? "left",
    justifyContent: shape.textTop ? "flex-start" : "center",
  };
}

/** Der Text in einer Form; im Bearbeiten ein Eingabefeld an derselben Stelle (Enter: neue Zeile, Esc oder Klicken daneben: fertig) */
export function ShapeText({ shape, editing, onCommit }: { shape: Shape; editing?: boolean; onCommit?: (text: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) return;
    box.current?.focus();
    box.current?.setSelectionRange(box.current.value.length, box.current.value.length);
  }, [editing]);
  if (isLine(shape.kind) || (!shape.text && !editing)) return null;
  const style = textStyle(shape);
  if (editing) {
    return (
      <div className="shape-text editing" style={style}>
        <textarea
          ref={box}
          className="shape-text-input"
          defaultValue={shape.text ?? ""}
          aria-label="Text in der Form"
          style={{ fontSize: style.fontSize, color: style.color, fontWeight: style.fontWeight, fontStyle: style.fontStyle, textAlign: style.textAlign }}
          onBlur={(e) => onCommit?.(e.currentTarget.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") e.currentTarget.blur();
          }}
          // Mausklicks und Tasten gehören dem Eingabefeld, nicht dem Dokument darunter
          onPointerDown={(e) => e.stopPropagation()}
        />
      </div>
    );
  }
  return (
    <div className="shape-text" style={style}>
      <span>{shape.text}</span>
    </div>
  );
}

/** Das Bild einer Bildform: der Ausschnitt (Zuschnitt wie bei Bildern im Text) füllt den Rahmen, ohne Klicks anzunehmen */
export function ShapePicture({ shape }: { shape: Shape }) {
  const image = shape.image;
  if (!image) return null;
  const crop = image.crop;
  // Das ganze Bild ist größer als der Rahmen, wenn Kanten weggeschnitten sind; der Rahmen blendet den Rest aus
  const fullW = crop ? shape.width / (1 - crop.l - crop.r) : shape.width;
  const fullH = crop ? shape.height / (1 - crop.t - crop.b) : shape.height;
  return (
    <div className="shape-picture" style={{ width: shape.width, height: shape.height }}>
      <img src={image.src} alt={image.alt ?? ""} draggable={false} style={{ width: fullW, height: fullH, left: crop ? -crop.l * fullW : 0, top: crop ? -crop.t * fullH : 0 }} />
    </div>
  );
}

/** Eine Form als SVG in ihrem Rahmen (Linien, Pfeilspitzen und Sprechblasen dürfen darüber hinausragen) */
export function ShapeDrawing({ shape, onPointerDown, onContextMenu, onDoubleClick }: ShapeDrawingProps) {
  const { width, height, fill, stroke, strokeWidth, kind } = shape;
  const interactive = onPointerDown !== undefined;
  const outline = stroke ? `#${stroke}` : "none";
  const events = { onPointerDown, onContextMenu, onDoubleClick };

  if (isLine(kind)) {
    const { line, heads } = linePaths(shape);
    return (
      <svg width={Math.max(1, width)} height={Math.max(1, height)}>
        <path d={line} fill="none" stroke={outline} strokeWidth={strokeWidth} />
        {heads && <path d={heads} fill={outline} stroke="none" />}
        {/* eine dünne Linie ist schwer zu treffen: ein breiter unsichtbarer Streifen nimmt die Klicks */}
        {interactive && <path className="shape-hit" d={line} fill="none" stroke="transparent" strokeWidth={Math.max(12, strokeWidth)} style={{ pointerEvents: "stroke" }} {...events} />}
      </svg>
    );
  }
  return (
    <svg width={width} height={height}>
      <path
        className={interactive ? "shape-hit" : undefined}
        d={shapePath(kind, width, height)}
        transform={flipTransform(shape)}
        fill={fill ? `#${fill}` : "none"}
        stroke={outline}
        strokeWidth={strokeWidth}
        strokeLinejoin="miter"
        style={interactive ? { pointerEvents: "all" } : undefined}
        {...events}
      />
    </svg>
  );
}
