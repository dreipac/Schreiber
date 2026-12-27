import { Extension } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { DEFAULT_STROKE_WIDTH, cleanShapes, type Shape, type ShapeKind } from "../shapes";
import { MAX_SPACE_TWIPS } from "../styles";

/** Wo eine Form steht: an welchem Absatz und als wievielte seiner Liste */
export interface ShapeRef {
  pos: number;
  index: number;
}

export interface ShapeState {
  /** Die markierte Form */
  selected: ShapeRef | null;
  /** Die Art, die gerade aufgezogen werden soll ("Einfügen → Formen") */
  draw: ShapeKind | null;
}

const IDLE: ShapeState = { selected: null, draw: null };
export const shapeKey = new PluginKey<ShapeState>("shapes");
const CLIPBOARD = "text/x-schreiber-shape";

export const shapeState = (state: EditorState): ShapeState => shapeKey.getState(state) ?? IDLE;

export function shapeAt(state: EditorState, ref: ShapeRef): Shape | null {
  if (ref.pos >= state.doc.content.size) return null;
  return cleanShapes(state.doc.nodeAt(ref.pos)?.attrs.shapes)?.[ref.index] ?? null;
}

export function selectedShape(state: EditorState): (ShapeRef & { shape: Shape }) | null {
  const ref = shapeState(state).selected;
  const shape = ref && shapeAt(state, ref);
  return ref && shape ? { ...ref, shape } : null;
}

const meta = (tr: Transaction, patch: Partial<ShapeState>) => tr.setMeta(shapeKey, patch);

/** Schreibt die Formen eines Absatzes neu */
function setList(tr: Transaction, pos: number, list: Shape[]): Transaction {
  const node = tr.doc.nodeAt(pos);
  return node ? tr.setNodeMarkup(pos, undefined, { ...node.attrs, shapes: list.length ? list : null }) : tr;
}

const listAt = (state: EditorState, pos: number): Shape[] => cleanShapes(state.doc.nodeAt(pos)?.attrs.shapes) ?? [];

export function selectShape(view: EditorView, ref: ShapeRef | null) {
  view.dispatch(meta(view.state.tr, { selected: ref, draw: null }));
}

export function startDrawing(view: EditorView, kind: ShapeKind | null) {
  view.dispatch(meta(view.state.tr, { selected: null, draw: kind }));
}

export function updateShape(view: EditorView, ref: ShapeRef, patch: Partial<Shape>) {
  const list = listAt(view.state, ref.pos);
  if (!list[ref.index]) return;
  const next = list.map((s, i) => (i === ref.index ? { ...s, ...patch } : s));
  view.dispatch(meta(setList(view.state.tr, ref.pos, next), { selected: ref }));
}

export function addShape(view: EditorView, pos: number, shape: Shape) {
  const list = listAt(view.state, pos);
  view.dispatch(meta(setList(view.state.tr, pos, [...list, shape]), { selected: { pos, index: list.length }, draw: null }));
}

export function removeShape(view: EditorView, ref: ShapeRef) {
  const list = listAt(view.state, ref.pos);
  view.dispatch(meta(setList(view.state.tr, ref.pos, list.filter((_, i) => i !== ref.index)), { selected: null }));
}

/** Legt eine verschobene Form ab, wenn nötig an einem anderen Absatz (Word verankert sie beim Ziehen auch neu) */
export function placeShape(view: EditorView, ref: ShapeRef, pos: number, shape: Shape) {
  if (pos === ref.pos) return updateShape(view, ref, shape);
  const from = listAt(view.state, ref.pos);
  const to = listAt(view.state, pos);
  if (!from[ref.index]) return;
  let tr = setList(view.state.tr, ref.pos, from.filter((_, i) => i !== ref.index));
  tr = setList(tr, pos, [...to, shape]);
  view.dispatch(meta(tr, { selected: { pos, index: to.length } }));
}

export function duplicateShape(view: EditorView, ref: ShapeRef) {
  const shape = shapeAt(view.state, ref);
  if (shape) addShape(view, ref.pos, { ...shape, x: shape.x + 16, y: shape.y + 16 });
}

/** Wo der Text auf dem Blatt steht: linke Kante ab dem Papierrand und Breite, beides in px */
export interface TextBox {
  left: number;
  width: number;
}

const PX_TO_TWIPS = 15;

/**
 * Macht das markierte Bild im Text zu einem frei verschiebbaren: Es wird eine Bildform an einem Absatz (wie eine Form, siehe
 * oben), die an derselben Stelle steht, wo das Bild stand. Der Absatz behält die Höhe des Bildes, damit der Text darunter nicht
 * nach oben rutscht (in Word "Oben und unten"); wer will, verschiebt das Bild von dort weg. Gilt für Bilder im Text, nicht in
 * Tabellenzellen.
 */
export function floatImage(view: EditorView, box: TextBox): boolean {
  const { state } = view;
  const { selection, schema } = state;
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== "image" || state.doc.resolve(selection.from).depth !== 0) return false;
  const a = selection.node.attrs;
  const width = Number(a.width);
  const height = Number(a.height);
  if (!(width > 0 && height > 0) || typeof a.src !== "string") return false;
  const x = box.left + (a.textAlign === "center" ? (box.width - width) / 2 : a.textAlign === "right" ? box.width - width : 0);
  const [shape] = cleanShapes([
    {
      kind: "rect",
      x: Math.round(x * 100) / 100,
      y: 0,
      width,
      height,
      fill: null,
      stroke: null,
      strokeWidth: DEFAULT_STROKE_WIDTH,
      behind: false,
      image: { src: a.src, alt: a.alt, crop: a.crop ?? undefined, naturalWidth: a.naturalWidth ?? undefined, naturalHeight: a.naturalHeight ?? undefined },
    },
  ]) ?? [];
  if (!shape) return false;
  // Eine Zeile Höhe hat der Absatz selbst; der Rest ist Abstand danach
  const spaceAfter = Math.min(MAX_SPACE_TWIPS, Math.max(0, Math.round((height - 20) * PX_TO_TWIPS)));
  const paragraph = schema.nodes.paragraph.create({ shapes: [shape], spaceAfter, lineSpacing: 240 });
  const tr = state.tr.replaceWith(selection.from, selection.to, paragraph);
  view.dispatch(meta(tr, { selected: { pos: selection.from, index: 0 }, draw: null }));
  return true;
}

/**
 * Das Gegenstück: Eine Bildform wird wieder ein Bild im Text, an der Stelle ihres Absatzes (steht im Absatz sonst nichts,
 * ersetzt das Bild ihn). Es steht links, mittig oder rechts, je nachdem, wo die Form stand.
 */
export function inlineImage(view: EditorView, ref: ShapeRef, box: TextBox): boolean {
  const { state } = view;
  const shape = shapeAt(state, ref);
  const node = state.doc.nodeAt(ref.pos);
  if (!shape?.image || !node || !node.isTextblock || state.doc.resolve(ref.pos).depth !== 0) return false;
  const { image } = shape;
  const middle = shape.x + shape.width / 2 - box.left;
  const textAlign = middle < box.width / 3 ? null : middle < (box.width * 2) / 3 ? "center" : "right";
  const picture = state.schema.nodes.image.create({
    src: image.src,
    alt: image.alt ?? "",
    width: shape.width,
    height: shape.height,
    naturalWidth: image.naturalWidth ?? shape.width,
    naturalHeight: image.naturalHeight ?? shape.height,
    crop: image.crop ?? null,
    ...(textAlign ? { textAlign } : {}),
  });
  const rest = listAt(state, ref.pos).filter((_, i) => i !== ref.index);
  let tr = state.tr;
  if (node.content.size === 0 && rest.length === 0) tr = tr.replaceWith(ref.pos, ref.pos + node.nodeSize, picture);
  else tr = setList(tr, ref.pos, rest).insert(ref.pos + node.nodeSize, picture);
  view.dispatch(meta(tr, { selected: null, draw: null }));
  return true;
}

/** Die an einem Absatz verankerten Formen (siehe shapes.ts). Gezeichnet und gezogen werden sie von ShapeLayer.tsx. */
export const Shapes = Extension.create({
  name: "shapes",
  // Tasten gehören der markierten Form, bevor der Text sie bekommt
  priority: 200,

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          shapes: {
            default: null,
            // Beim Teilen eines Absatzes (Enter) bleiben die Formen beim ersten Teil, sonst stünden sie doppelt da
            keepOnSplit: false,
            parseHTML: (el) => {
              try {
                return cleanShapes(JSON.parse(el.getAttribute("data-shapes") ?? "null"));
              } catch {
                return null;
              }
            },
            renderHTML: (attrs) => {
              const shapes = cleanShapes(attrs.shapes);
              return shapes ? { "data-shapes": JSON.stringify(shapes) } : {};
            },
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    /** Strg+C und Strg+X nehmen die markierte Form; der Text bleibt, wie er ist */
    const copy = (view: EditorView, event: ClipboardEvent, cut: boolean) => {
      const sel = selectedShape(view.state);
      if (!sel || !event.clipboardData) return false;
      event.preventDefault();
      event.clipboardData.setData(CLIPBOARD, JSON.stringify(sel.shape));
      if (cut) removeShape(view, sel);
      return true;
    };

    return [
      new Plugin<ShapeState>({
        key: shapeKey,
        state: {
          init: () => IDLE,
          apply(tr, value, _old, state) {
            const patch = tr.getMeta(shapeKey) as Partial<ShapeState> | undefined;
            if (patch) return { ...value, ...patch };
            let { selected } = value;
            if (!selected) return value;
            // Ein Klick in den Text hebt die Markierung der Form auf
            if (tr.selectionSet && !tr.docChanged) selected = null;
            else if (tr.docChanged) {
              const mapped = tr.mapping.mapResult(selected.pos);
              selected = mapped.deleted ? null : { pos: mapped.pos, index: selected.index };
              if (selected && !shapeAt(state, selected)) selected = null;
            }
            return { ...value, selected };
          },
        },
        props: {
          attributes: (state): Record<string, string> => (shapeState(state).selected ? { "data-shape-selected": "" } : {}),
          handleKeyDown(view, event) {
            const { selected, draw } = shapeState(view.state);
            if (draw && event.key === "Escape") {
              startDrawing(view, null);
              return true;
            }
            const sel = selectedShape(view.state);
            if (!selected || !sel) return false;
            if (event.ctrlKey || event.metaKey || event.altKey) return false;
            if (event.key === "Delete" || event.key === "Backspace") {
              removeShape(view, sel);
              return true;
            }
            if (event.key === "Escape") {
              selectShape(view, null);
              return true;
            }
            const step = event.shiftKey ? 10 : 1;
            const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
            if (move) {
              updateShape(view, sel, { x: sel.shape.x + move[0], y: sel.shape.y + move[1] });
              return true;
            }
            // Wer weiterschreibt, meint den Text
            if (event.key.length === 1 || event.key === "Enter") selectShape(view, null);
            return false;
          },
          handleDOMEvents: {
            mousedown(view) {
              if (shapeState(view.state).selected) selectShape(view, null);
              return false;
            },
            copy: (view, event) => copy(view, event, false),
            cut: (view, event) => copy(view, event, true),
            paste(view, event) {
              const data = event.clipboardData?.getData(CLIPBOARD);
              if (!data) return false;
              event.preventDefault();
              let shape: Shape | undefined;
              try {
                shape = cleanShapes([JSON.parse(data)])?.[0];
              } catch {
                shape = undefined;
              }
              const sel = selectedShape(view.state);
              const $from = view.state.selection.$from;
              const pos = sel?.pos ?? ($from.depth ? $from.before($from.depth) : null);
              const node = pos === null ? null : view.state.doc.nodeAt(pos);
              if (shape && pos !== null && node?.isTextblock) addShape(view, pos, { ...shape, x: shape.x + 16, y: shape.y + 16 });
              return true;
            },
          },
        },
      }),
    ];
  },
});
