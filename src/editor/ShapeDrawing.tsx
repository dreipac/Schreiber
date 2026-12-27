import type { MouseEvent, PointerEvent } from "react";
import { flipTransform, isLine, linePaths, shapePath, type Shape } from "./shapes";

interface ShapeDrawingProps {
  shape: Shape;
  onPointerDown?: (e: PointerEvent) => void;
  onContextMenu?: (e: MouseEvent) => void;
}

/** Eine Form als SVG in ihrem Rahmen (Linien, Pfeilspitzen und Sprechblasen dürfen darüber hinausragen) */
export function ShapeDrawing({ shape, onPointerDown, onContextMenu }: ShapeDrawingProps) {
  const { width, height, fill, stroke, strokeWidth, kind } = shape;
  const interactive = onPointerDown !== undefined;
  const outline = stroke ? `#${stroke}` : "none";
  const events = { onPointerDown, onContextMenu };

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
