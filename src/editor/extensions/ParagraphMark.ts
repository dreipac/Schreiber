import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { findFont, fontCss, spaceShrinkEm } from "../fonts";

/** Faktor des Zeilenabstands der Vorlage "1,08-fach" (Word: 259/240), siehe --lm in editor.css */
const LINE_MULTIPLIER = 259 / 240;

/**
 * Schrift und Größe der "Absatzmarke". In Word hat jeder Absatz eine Marke (¶) mit eigener Formatierung, und sie
 * bestimmt die Mindesthöhe der Zeilen mit. Markiert man einen ganzen Absatz und stellt 9 pt ein, gilt das auch für die
 * Marke, und die Zeilen werden entsprechend niedrig. Im Browser übernimmt die Grundschrift des Absatzes diese Rolle
 * (die "Strut"). Sie bekommt hier dieselbe Schrift und Größe wie der Text, wenn der ganze Text eines Absatzes einheitlich
 * formatiert ist (so verhält sich auch der Export, siehe src/export/docx.ts). Sonst bleibt es bei der Vorlage.
 */
export function uniformMark(block: PMNode): { fontFamily: string | null; fontSize: number | null } | null {
  let first: { fontFamily: string | null; fontSize: number | null } | null = null;
  let uniform = true;
  block.forEach((child) => {
    if (!uniform || !child.isText) return;
    const style = child.marks.find((m) => m.type.name === "textStyle");
    const current = {
      fontFamily: (style?.attrs.fontFamily as string | null | undefined) ?? null,
      fontSize: (style?.attrs.fontSize as number | null | undefined) ?? null,
    };
    if (!first) first = current;
    else if (first.fontFamily !== current.fontFamily || first.fontSize !== current.fontSize) uniform = false;
  });
  if (!uniform || !first) return null;
  const mark = first as { fontFamily: string | null; fontSize: number | null };
  return mark.fontFamily || mark.fontSize ? mark : null;
}

function build(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const mark = uniformMark(node);
    if (mark) {
      const font = findFont(mark.fontFamily);
      const css: string[] = [];
      if (font) css.push(`font-family: ${fontCss(font)}`, `--lhf: ${font.lineFactor}`, `--shrink: ${spaceShrinkEm(font)}`, `line-height: ${+(font.lineFactor * LINE_MULTIPLIER).toFixed(6)}`);
      if (mark.fontSize) css.push(`font-size: ${mark.fontSize}pt`);
      if (css.length) decorations.push(Decoration.node(pos, pos + node.nodeSize, { style: css.join("; ") }));
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

const key = new PluginKey<DecorationSet>("paragraphMark");

export const ParagraphMark = Extension.create({
  name: "paragraphMark",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: (_, state) => build(state.doc),
          apply: (tr, old) => (tr.docChanged ? build(tr.doc) : old),
        },
        props: {
          decorations: (state) => key.getState(state),
        },
      }),
    ];
  },
});
