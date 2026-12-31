import { useCallback, useEffect, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";
import { addShape, duplicateShape, placeShape, removeShape, selectShape, shapeState, startDrawing, updateShape, shapeAt, type ShapeRef, type ShapeState } from "./extensions/Shapes";
import type { CaptionTarget } from "../components/caption/CaptionDialog";
import { layoutScale } from "./page";
import { ShapeDrawing, ShapePicture, ShapeText } from "./ShapeDrawing";
import { ShapeMenu } from "./ShapeMenu";
import { docRuns } from "./shapeTextEditor";
import { DEFAULT_FILL, DEFAULT_STROKE, DEFAULT_STROKE_WIDTH, HANDLES, cleanShapes, drawnBox, isLine, isPicture, lineEnds, packRuns, resizeBox, type Handle, type Shape, type ShapeKind } from "./shapes";

interface Placed extends ShapeRef {
  shape: Shape;
  /** Oberkante des Absatzes, an dem die Form hängt, in px ab der Oberkante des ersten Blattes */
  anchorTop: number;
}

/** Ein Absatz, an dem eine Form verankert werden kann */
interface Anchor {
  pos: number;
  top: number;
}

type Point = [number, number];

/** Wo ein Zeiger auf den Seiten liegt, in Layout-px (die Ansicht kann gezoomt sein) */
function pointIn(root: HTMLElement, e: { clientX: number; clientY: number }): Point {
  const rect = root.getBoundingClientRect();
  const scale = layoutScale(root) || 1;
  return [(e.clientX - rect.left) / scale, (e.clientY - rect.top) / scale];
}

/** Der Absatz für eine Form, deren Oberkante bei y liegt: der letzte, der darüber beginnt. Absätze in Tabellen nicht */
function anchorFor(view: EditorView, root: HTMLElement, y: number): Anchor | null {
  const origin = root.getBoundingClientRect().top;
  const scale = layoutScale(root) || 1;
  let found: Anchor | null = null;
  let done = false;
  view.state.doc.descendants((node, pos) => {
    if (done || node.type.name === "table" || node.type.name === "tableOfContents") return false;
    if (!node.isTextblock) return true;
    const el = view.nodeDOM(pos);
    if (!(el instanceof HTMLElement) || !("shapes" in node.attrs)) return false;
    const top = (el.getBoundingClientRect().top - origin) / scale;
    if (!found || top <= y + 1) found = { pos, top };
    else done = true;
    return false;
  });
  return found;
}

/** Liegt unter dem Zeiger Schrift? Dann gehört ein Klick dem Text, auch wenn eine Form dahinter liegt */
function onText(e: MouseEvent): boolean {
  const range = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  const node = range?.startContainer;
  if (!node || node.nodeType !== Node.TEXT_NODE) return false;
  const length = node.textContent?.length ?? 0;
  const probe = document.createRange();
  probe.setStart(node, Math.max(0, range.startOffset - 1));
  probe.setEnd(node, Math.min(length, range.startOffset + 1));
  return Array.from(probe.getClientRects()).some((r) => e.clientX >= r.left - 2 && e.clientX <= r.right + 2 && e.clientY >= r.top && e.clientY <= r.bottom);
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Ob zwei Listen gleich viele gleiche Formen enthalten; Bilddaten werden nur als Zeichenkette verglichen (nicht als JSON) */
function samePlaced(a: { pos: number; index: number; anchorTop: number; shape: Shape }[], b: typeof a): boolean {
  if (a.length !== b.length) return false;
  return a.every((p, i) => {
    const q = b[i];
    if (p.pos !== q.pos || p.index !== q.index || p.anchorTop !== q.anchorTop) return false;
    const keys = Object.keys(p.shape) as (keyof Shape)[];
    if (keys.length !== Object.keys(q.shape).length) return false;
    return keys.every((k) => {
      const x = p.shape[k];
      const y = q.shape[k];
      if (k === "image") {
        const i1 = x as Shape["image"];
        const i2 = y as Shape["image"];
        return !!i1 && !!i2 && i1.src === i2.src && i1.alt === i2.alt && JSON.stringify(i1.crop) === JSON.stringify(i2.crop);
      }
      if (k === "textRuns") return JSON.stringify(x) === JSON.stringify(y);
      return x === y;
    });
  });
}

/** Verfolgt das Ziehen mit der Maus bis zum Loslassen */
function follow(move: (e: PointerEvent) => void, up: (e: PointerEvent) => void) {
  const onUp = (e: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    up(e);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

/** Größe einer Form, die nur angeklickt und nicht aufgezogen wird (Word: rund 2,5 cm) */
function defaultSize(kind: ShapeKind): [number, number] {
  if (isLine(kind)) return [96, 0];
  if (kind === "rightArrow" || kind === "leftArrow" || kind === "leftRightArrow" || kind === "homePlate" || kind === "chevron") return [96, 64];
  if (kind === "upArrow" || kind === "downArrow" || kind === "upDownArrow") return [64, 96];
  if (kind.startsWith("wedge")) return [144, 96];
  return [96, 96];
}

const newShape = (kind: ShapeKind, box: ReturnType<typeof drawnBox>, anchorTop: number): Shape => ({
  kind,
  x: round(box.x),
  y: round(box.y - anchorTop),
  width: round(box.width),
  height: round(box.height),
  fill: isLine(kind) ? null : DEFAULT_FILL,
  stroke: isLine(kind) ? DEFAULT_FILL : DEFAULT_STROKE,
  strokeWidth: DEFAULT_STROKE_WIDTH,
  behind: false,
  ...(box.flipH ? { flipH: true } : {}),
  ...(box.flipV ? { flipV: true } : {}),
});

/**
 * Zeichnet die verankerten Formen (shapes.ts) über die Seiten und lässt sie markieren, ziehen und in der Größe ändern.
 * Sie liegen in einer eigenen Schicht, weil die Seitenränder alles darunter abdecken. Formen "hinter dem Text" werden
 * multipliziert: auf weißem Papier sieht das aus wie dahinter.
 */
export function ShapeLayer({ editor, wrap, onCaption }: { editor: Editor | null; wrap: RefObject<HTMLDivElement | null>; onCaption: (target: CaptionTarget) => void }) {
  const [shapes, setShapes] = useState<Placed[]>([]);
  const [ui, setUi] = useState<ShapeState>({ selected: null, draw: null });
  /** Während des Ziehens: die Form, wie sie gerade aussieht; im Dokument steht sie erst beim Loslassen */
  const [preview, setPreview] = useState<Placed | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; ref: ShapeRef } | null>(null);
  /** Die Form, deren Text gerade bearbeitet wird */
  const [editing, setEditing] = useState<ShapeRef | null>(null);

  // Das Bearbeiten endet mit einem Klick woandershin. Menüband und seine Flächen gehören dazu: dort wird formatiert
  useEffect(() => {
    if (!editing) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".shape-text.editing, .shape-handle, .ribbon, .titlebar, .rb-pop, .sel-menu, .rb-size-menu")) setEditing(null);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [editing]);
  // Und wenn die Form nicht mehr markiert ist (gelöscht, neues Dokument)
  useEffect(() => {
    if (editing && !(ui.selected && ui.selected.pos === editing.pos && ui.selected.index === editing.index)) setEditing(null);
  }, [ui.selected]);

  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const place = () => {
      const root = wrap.current;
      if (!root || editor.isDestroyed) return;
      const origin = root.getBoundingClientRect().top;
      const scale = layoutScale(root) || 1;
      const found: Placed[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return true;
        const list = cleanShapes(node.attrs.shapes);
        const el = list ? editor.view.nodeDOM(pos) : null;
        if (list && el instanceof HTMLElement) {
          const anchorTop = (el.getBoundingClientRect().top - origin) / scale;
          list.forEach((shape, index) => found.push({ shape, pos, index, anchorTop }));
        }
        return false;
      });
      setShapes((old) => (samePlaced(old, found) ? old : found));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      setUi(shapeState(editor.state));
      // Nach dem Verschieben oder Ändern gleich neu lesen: im selben Zug endet die Vorschau des Ziehens. Erst im nächsten
      // Bild gelesen, stünde die Form kurz wieder an der alten Stelle
      if (transaction.docChanged) place();
      // und noch einmal, wenn der Seitenumbruch Absätze verschoben hat
      schedule();
    };
    schedule();
    editor.on("transaction", onTransaction);
    // Andere Ränder, Vorlagen oder Schriften verschieben Absätze, ohne dass sich das Dokument ändert
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(editor.view.dom);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("transaction", onTransaction);
      observer?.disconnect();
    };
  }, [editor, wrap]);

  const editable = editor?.isEditable ?? false;
  const same = (a: ShapeRef | null | undefined, b: ShapeRef) => !!a && a.pos === b.pos && a.index === b.index;

  /** Ziehen an der Form selbst: verschieben */
  const startMove = useCallback(
    (item: Placed, from: { clientX: number; clientY: number }) => {
      const root = wrap.current;
      if (!editor || !root) return;
      selectShape(editor.view, item);
      editor.view.focus();
      const start = pointIn(root, from);
      let current: Placed | null = null;
      follow(
        (e) => {
          const [x, y] = pointIn(root, e);
          const dx = x - start[0];
          const dy = y - start[1];
          if (!current && Math.hypot(dx, dy) < 3) return;
          // Ein Rand der Form bleibt auf dem Blatt, sonst ließe sie sich nicht mehr greifen
          const nx = Math.min(root.offsetWidth - 8, Math.max(8 - item.shape.width, item.shape.x + dx));
          current = { ...item, shape: { ...item.shape, x: round(nx), y: round(item.shape.y + dy) } };
          setPreview(current);
        },
        () => {
          setPreview(null);
          if (!current) return;
          const top = current.anchorTop + current.shape.y;
          const anchor = anchorFor(editor.view, root, top);
          if (anchor) placeShape(editor.view, item, anchor.pos, { ...current.shape, y: round(top - anchor.top) });
        },
      );
    },
    [editor, wrap],
  );

  /** Ziehen an einem Griff: Größe ändern (bei Linien: ein Ende versetzen) */
  const startResize = (item: Placed, handle: Handle | "start" | "end", down: ReactPointerEvent) => {
    const root = wrap.current;
    if (!editor || !root || down.button !== 0) return;
    down.preventDefault();
    down.stopPropagation();
    const start = pointIn(root, down);
    const s = item.shape;
    const box = { x: s.x, y: item.anchorTop + s.y, width: s.width, height: s.height, flipH: s.flipH, flipV: s.flipV };
    const [a, b] = lineEnds(s).map(([x, y]) => [box.x + x, box.y + y] as Point);
    let current: Placed | null = null;
    follow(
      (e) => {
        const [x, y] = pointIn(root, e);
        let next;
        if (handle === "start" || handle === "end") {
          const moved = handle === "start" ? a : b;
          const fixed = handle === "start" ? b : a;
          const line = drawnBox(s.kind, fixed, [moved[0] + x - start[0], moved[1] + y - start[1]], e.shiftKey);
          next = handle === "start" ? { ...line, flipH: !line.flipH, flipV: !line.flipV } : line;
        } else next = resizeBox(box, handle, x - start[0], y - start[1], isPicture(s) ? !e.shiftKey : e.shiftKey);
        current = { ...item, shape: { ...s, x: round(next.x), y: round(next.y - item.anchorTop), width: round(next.width), height: round(next.height), flipH: !!next.flipH, flipV: !!next.flipV } };
        setPreview(current);
      },
      () => {
        setPreview(null);
        if (current) updateShape(editor.view, item, current.shape);
      },
    );
  };

  const openMenu = useCallback(
    (item: Placed, at: { clientX: number; clientY: number }) => {
      if (!editor) return;
      selectShape(editor.view, item);
      editor.view.focus();
      setMenu({ x: at.clientX, y: at.clientY, ref: { pos: item.pos, index: item.index } });
    },
    [editor],
  );

  // Formen hinter dem Text nehmen keine Klicks an, damit der Text bedienbar bleibt. Wo keine Schrift steht, greift man sie doch
  useEffect(() => {
    const root = wrap.current;
    if (!editor || !root) return;
    const hit = (e: MouseEvent): Placed | undefined => {
      if (!editor.isEditable || !(e.target as Element).closest?.(".doc") || (e.target as Element).closest("img, table") || onText(e)) return;
      const [x, y] = pointIn(root, e);
      return [...shapes].reverse().find((p) => p.shape.behind && x >= p.shape.x && x <= p.shape.x + p.shape.width && y >= p.anchorTop + p.shape.y && y <= p.anchorTop + p.shape.y + p.shape.height);
    };
    const onDown = (e: MouseEvent) => {
      const item = e.button === 0 && e.detail === 1 ? hit(e) : undefined;
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      startMove(item, e);
    };
    const onContext = (e: MouseEvent) => {
      const item = hit(e);
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      openMenu(item, e);
    };
    root.addEventListener("mousedown", onDown, true);
    root.addEventListener("contextmenu", onContext, true);
    return () => {
      root.removeEventListener("mousedown", onDown, true);
      root.removeEventListener("contextmenu", onContext, true);
    };
  }, [editor, wrap, shapes, startMove, openMenu]);

  const draw = (down: ReactPointerEvent) => {
    const root = wrap.current;
    const kind = ui.draw;
    if (!editor || !root || !kind || down.button !== 0) return;
    down.preventDefault();
    const start = pointIn(root, down);
    let box: ReturnType<typeof drawnBox> | null = null;
    follow(
      (e) => {
        const to = pointIn(root, e);
        if (!box && Math.hypot(to[0] - start[0], to[1] - start[1]) < 4) return;
        box = drawnBox(kind, start, to, e.shiftKey);
        setPreview({ shape: newShape(kind, box, 0), pos: -1, index: 0, anchorTop: 0 });
      },
      () => {
        setPreview(null);
        const [w, h] = defaultSize(kind);
        const final = box ?? { x: start[0], y: start[1], width: w, height: h };
        const anchor = anchorFor(editor.view, root, final.y);
        if (!anchor) return startDrawing(editor.view, null);
        addShape(editor.view, anchor.pos, newShape(kind, final, anchor.top));
        editor.view.focus();
      },
    );
  };

  /** Doppelklick (oder "Text bearbeiten"): der Text der Form wird bearbeitet; Linien haben keinen */
  const editText = (item: Placed) => {
    if (!editor || isLine(item.shape.kind) || isPicture(item.shape)) return;
    selectShape(editor.view, item);
    setEditing({ pos: item.pos, index: item.index });
  };

  const shown = shapes.map((p) => (preview && same(preview, p) ? preview : p));
  const selected = editable ? shown.find((p) => same(ui.selected, p)) : undefined;
  const menuItem = menu ? shapes.find((p) => same(menu.ref, p)) : undefined;

  return (
    <>
      <div className="pages-shapes">
        {shown.map((p) => (
          <div key={`${p.pos}-${p.index}`} className={`doc-shape${p.shape.behind ? " behind" : ""}`} style={{ left: p.shape.x, top: p.anchorTop + p.shape.y, width: p.shape.width, height: p.shape.height }}>
            <ShapePicture shape={p.shape} />
            <ShapeDrawing
              shape={p.shape}
              onPointerDown={
                editable && !p.shape.behind
                  ? (e) => {
                      if (e.button !== 0) return;
                      e.preventDefault();
                      startMove(p, e);
                    }
                  : undefined
              }
              onContextMenu={
                editable && !p.shape.behind
                  ? (e) => {
                      e.preventDefault();
                      openMenu(p, e);
                    }
                  : undefined
              }
              onDoubleClick={editable && !p.shape.behind ? () => editText(p) : undefined}
            />
            <ShapeText
              shape={p.shape}
              editing={same(editing, p)}
              onChange={(doc) => {
                const now = editor && shapeAt(editor.state, p);
                if (!editor || !now) return;
                const next = packRuns(now, docRuns(doc, now));
                // Neuer Text in einer Form steht wie in Word in der Mitte (ein Textfeld, das oben beginnt, links)
                updateShape(editor.view, p, { ...next, ...(!now.text && next.text && !now.textTop && !now.textAlign ? { textAlign: "center" as const } : {}) });
              }}
              onExit={() => {
                setEditing(null);
                editor?.view.focus();
              }}
            />
          </div>
        ))}
        {preview && preview.pos < 0 && (
          <div className="doc-shape" style={{ left: preview.shape.x, top: preview.shape.y, width: preview.shape.width, height: preview.shape.height }}>
            <ShapeDrawing shape={preview.shape} />
          </div>
        )}
      </div>

      <div className="pages-shapes-ui">
        {ui.draw && editable && <div className="shape-draw" onPointerDown={draw} />}
        {selected && !ui.draw && (
          <div
            className={`shape-selection${isLine(selected.shape.kind) ? " line" : ""}${selected.shape.behind ? " behind" : ""}${same(editing, selected) ? " editing" : ""}`}
            style={{ left: selected.shape.x, top: selected.anchorTop + selected.shape.y, width: selected.shape.width, height: selected.shape.height }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              startMove(selected, e);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              openMenu(selected, e);
            }}
            onDoubleClick={() => editText(selected)}
          >
            {isLine(selected.shape.kind)
              ? lineEnds(selected.shape).map(([x, y], i) => <i key={i} className="shape-handle end" style={{ left: x, top: y }} onPointerDown={(e) => startResize(selected, i ? "end" : "start", e)} />)
              : HANDLES.map((h) => <i key={h} className={`shape-handle ${h}`} onPointerDown={(e) => startResize(selected, h, e)} />)}
          </div>
        )}
      </div>

      {editor && menu && menuItem && (
        <ShapeMenu
          x={menu.x}
          y={menu.y}
          shape={menuItem.shape}
          onClose={() => setMenu(null)}
          onEditText={() => editText(menuItem)}
          onCaption={() => {
            // Die Beschriftung steht unter dem Bild: vor dem ersten Block hinter dem Absatz des Bildes, der erst unter dessen
            // Unterkante beginnt (leere Absätze, die den Platz freihalten, bleiben davor); mittig, wenn das Bild in der Mitte steht
            const anchor = editor.state.doc.nodeAt(menu.ref.pos);
            const root = wrap.current;
            if (!anchor || !root) return;
            const scale = layoutScale(root) || 1;
            const origin = root.getBoundingClientRect().top;
            const bottom = menuItem.anchorTop + menuItem.shape.y + menuItem.shape.height;
            let pos = menu.ref.pos + anchor.nodeSize;
            let found = false;
            editor.state.doc.forEach((_node, offset) => {
              if (found || offset < pos) return;
              const el = editor.view.nodeDOM(offset);
              const top = el instanceof HTMLElement ? (el.getBoundingClientRect().top - origin) / scale : null;
              // Ein Block ohne Maß (nicht gezeichnet) zählt nicht; sonst der erste, der nicht mehr vom Bild bedeckt wird
              if (top !== null && top >= bottom - 6) {
                pos = offset;
                found = true;
              }
            });
            // Kein solcher Block: die Beschriftung kommt ans Ende des Textes
            if (!found) pos = editor.state.doc.content.size;
            const page = root.offsetWidth;
            const middle = menuItem.shape.x + menuItem.shape.width / 2;
            onCaption({ pos, align: page > 0 && Math.abs(middle - page / 2) < page / 8 ? "center" : "left" });
          }}
          onChange={(patch) => updateShape(editor.view, menu.ref, patch)}
          onDuplicate={() => duplicateShape(editor.view, menu.ref)}
          onRemove={() => removeShape(editor.view, menu.ref)}
        />
      )}
    </>
  );
}
