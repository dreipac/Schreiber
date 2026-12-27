import { ShapeDrawing } from "../../editor/ShapeDrawing";
import { SHAPE_GROUPS, isLine, type Shape, type ShapeKind } from "../../editor/shapes";

/** Die Vorschau einer Form im Feld der Auswahl */
function preview(kind: ShapeKind): Shape {
  // Doppelpfeile brauchen Länge, sonst sehen sie aus wie eine Raute
  const [width, height] = isLine(kind) ? [18, 14] : kind === "leftRightArrow" ? [22, 13] : kind === "upDownArrow" ? [13, 22] : kind.startsWith("wedge") ? [18, 13] : [18, 16];
  return { kind, x: 0, y: 0, width, height, fill: null, stroke: "000000", strokeWidth: 1.25, behind: false, ...(isLine(kind) ? { flipV: true } : {}) };
}

/** "Einfügen → Formen": alle Formen nach Gruppen, wie in Word */
export function ShapeGallery({ onPick }: { onPick: (kind: ShapeKind) => void }) {
  return (
    <div className="rb-shapes">
      {SHAPE_GROUPS.map((group) => (
        <div key={group.label}>
          <span className="rb-pop-title">{group.label}</span>
          <div className="rb-shape-grid">
            {group.kinds.map(([kind, label]) => (
              <button key={kind} type="button" className="rb-shape-pick" aria-label={label} title={label} onClick={() => onPick(kind)}>
                <ShapeDrawing shape={preview(kind)} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
