import { useSyncExternalStore } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { runsOf, type FullRun, type Shape } from "./shapes";

/**
 * Der Text einer Form wird in einem kleinen eigenen Editor bearbeitet (ShapeTextEditor.tsx). Hier steht die Übersetzung
 * zwischen den Stücken der Form und seinem Dokument, und wer gerade offen ist: Das Menüband formatiert dann darin.
 */
let current: Editor | null = null;
const listeners = new Set<() => void>();

export function setShapeTextEditor(editor: Editor | null) {
  current = editor;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useShapeTextEditor = () => useSyncExternalStore(subscribe, () => current);

const look = (shape: Shape) => runsOf({ ...shape, text: " ", textRuns: undefined })[0];

/** Ein Absatz je Zeile; Auszeichnungen nur, wo ein Stück von der Schrift der ganzen Form abweicht */
export function shapeTextDoc(shape: Shape): JSONContent {
  const base = look(shape);
  const lines: JSONContent[][] = [[]];
  for (const run of runsOf(shape)) {
    const marks: NonNullable<JSONContent["marks"]> = [];
    if (run.bold && !base.bold) marks.push({ type: "bold" });
    if (run.italic && !base.italic) marks.push({ type: "italic" });
    const style = {
      ...(!run.bold && base.bold ? { boldOff: true } : {}),
      ...(!run.italic && base.italic ? { italicOff: true } : {}),
      ...(run.size !== base.size ? { fontSize: run.size } : {}),
      ...(run.color !== base.color ? { color: run.color } : {}),
    };
    if (Object.keys(style).length) marks.push({ type: "textStyle", attrs: style });
    run.text.split("\n").forEach((text, i) => {
      if (i) lines.push([]);
      if (text) lines[lines.length - 1].push({ type: "text", text, ...(marks.length ? { marks } : {}) });
    });
  }
  return { type: "doc", content: lines.map((content) => ({ type: "paragraph", ...(content.length ? { content } : {}) })) };
}

/** Das Dokument des kleinen Editors als Stücke; ohne Auszeichnung gilt die Schrift der ganzen Form */
export function docRuns(doc: JSONContent, shape: Shape): FullRun[] {
  const base = look(shape);
  const runs: FullRun[] = [];
  (doc.content ?? []).forEach((paragraph, i) => {
    if (i) runs.push({ ...base, text: "\n" });
    for (const node of paragraph.content ?? []) {
      if (node.type === "hardBreak") {
        runs.push({ ...base, text: "\n" });
        continue;
      }
      const has = (type: string) => !!node.marks?.some((m) => m.type === type);
      const style = node.marks?.find((m) => m.type === "textStyle")?.attrs ?? {};
      runs.push({
        text: node.text ?? "",
        bold: has("bold") ? true : style.boldOff ? false : base.bold,
        italic: has("italic") ? true : style.italicOff ? false : base.italic,
        size: typeof style.fontSize === "number" ? style.fontSize : base.size,
        color: typeof style.color === "string" ? style.color : base.color,
      });
    }
  });
  return runs;
}
