import { useEffect, useState, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { X } from "lucide-react";
import { layoutScale } from "./page";
import { cleanShapes, type Shape } from "./shapes";

interface Placed extends Shape {
  /** Der Absatz, an dem die Form verankert ist, und ihre Stelle in seiner Liste */
  pos: number;
  index: number;
  /** Oberkante in px ab der Oberkante des Papiers */
  top: number;
  /** Die Schreibmarke steht im Absatz der Form: dann lässt sie sich entfernen */
  active: boolean;
}

/**
 * Zeichnet die verankerten Formen (shapes.ts) über die Seiten. Sie liegen in einer eigenen Schicht, weil die Seitenränder
 * alles darunter abdecken. Formen "hinter dem Text" werden multipliziert: auf weißem Papier sieht das aus wie dahinter.
 */
export function ShapeLayer({ editor, wrap }: { editor: Editor | null; wrap: RefObject<HTMLDivElement | null> }) {
  const [shapes, setShapes] = useState<Placed[]>([]);

  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const place = () => {
      const root = wrap.current;
      if (!root || editor.isDestroyed) return;
      const origin = root.getBoundingClientRect().top;
      const scale = layoutScale(root);
      const from = editor.state.selection.$from;
      const found: Placed[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return true;
        const list = cleanShapes(node.attrs.shapes);
        const el = list ? editor.view.nodeDOM(pos) : null;
        if (list && el instanceof HTMLElement) {
          const top = (el.getBoundingClientRect().top - origin) / scale;
          const active = from.depth > 0 && from.before(from.depth) === pos;
          list.forEach((s, index) => found.push({ ...s, pos, index, top: top + s.y, active }));
        }
        return false;
      });
      setShapes((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    schedule();
    editor.on("transaction", schedule);
    // Andere Ränder, Vorlagen oder Schriften verschieben Absätze, ohne dass sich das Dokument ändert
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(editor.view.dom);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("transaction", schedule);
      observer?.disconnect();
    };
  }, [editor, wrap]);

  const remove = (shape: Placed) => {
    const node = editor?.state.doc.nodeAt(shape.pos);
    const list = cleanShapes(node?.attrs.shapes);
    if (!editor || !node || !list) return;
    const rest = list.filter((_, i) => i !== shape.index);
    editor.view.dispatch(editor.state.tr.setNodeMarkup(shape.pos, undefined, { ...node.attrs, shapes: rest.length ? rest : null }));
    editor.commands.focus(null, { scrollIntoView: false });
  };

  if (!shapes.length) return null;
  return (
    <div className="pages-shapes">
      {shapes.map((s) => (
        <div key={`${s.pos}-${s.index}`} className={`doc-shape${s.behind ? " behind" : ""}`} style={{ left: s.x, top: s.top, width: s.width, height: s.height, backgroundColor: `#${s.color}` }} />
      ))}
      {shapes
        .filter((s) => s.active && editor?.isEditable)
        .map((s) => (
          <button key={`x-${s.pos}-${s.index}`} type="button" className="doc-shape-remove" style={{ left: Math.max(0, s.x + s.width) + 4, top: Math.max(0, s.top) + 8 }} title="Form entfernen" aria-label="Form entfernen" onMouseDown={(e) => e.preventDefault()} onClick={() => remove(s)}>
            <X size={14} />
          </button>
        ))}
    </div>
  );
}
