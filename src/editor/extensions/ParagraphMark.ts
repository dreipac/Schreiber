import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { cleanColor, colorCss } from "../colors";
import { findFont, fontCss, spaceShrinkEm } from "../fonts";

/**
 * Schrift, Größe und Farbe der "Absatzmarke". In Word hat jeder Absatz eine Marke (¶) mit eigener Formatierung, und sie
 * bestimmt die Mindesthöhe der Zeilen mit; auch Aufzählungszeichen und Nummer sehen aus wie sie. Markiert man einen ganzen
 * Absatz und stellt 9 pt ein, gilt das auch für die Marke. Im Browser übernimmt die Grundschrift des Absatzes diese Rolle
 * (die "Strut"). Sie bekommt hier dieselben Werte wie der Text, wenn der ganze Text eines Absatzes darin einheitlich
 * formatiert ist (so verhält sich auch der Export, siehe src/export/docx.ts). Sonst bleibt es bei der Vorlage.
 */
export interface MarkFormat {
  fontFamily: string | null;
  fontSize: number | null;
  color: string | null;
}

export function uniformMark(block: PMNode): MarkFormat | null {
  const formats: MarkFormat[] = [];
  const add = (attrs: Record<string, unknown> | undefined) =>
    formats.push({
      fontFamily: (attrs?.fontFamily as string | null | undefined) ?? null,
      fontSize: (attrs?.fontSize as number | null | undefined) ?? null,
      color: cleanColor(attrs?.color),
    });
  block.forEach((child) => {
    if (child.isText) add(child.marks.find((m) => m.type.name === "textStyle")?.attrs);
  });
  // Ein leerer Absatz hat die Schrift, die er sich gemerkt hat (siehe EmptyMarks.ts)
  if (block.content.size === 0) {
    const saved = block.attrs.markFormat as { type: string; attrs?: Record<string, unknown> }[] | null | undefined;
    const style = saved?.find((m) => m.type === "textStyle");
    if (style) add(style.attrs);
  }
  if (formats.length === 0) return null;
  const same = <K extends keyof MarkFormat>(key: K) => (formats.every((f) => f[key] === formats[0][key]) ? formats[0][key] : null);
  // Schrift und Größe gelten nur zusammen (sie bestimmen die Höhe der Zeile), die Farbe für sich
  const sized = same("fontFamily") === formats[0].fontFamily && same("fontSize") === formats[0].fontSize;
  const mark: MarkFormat = { fontFamily: sized ? formats[0].fontFamily : null, fontSize: sized ? formats[0].fontSize : null, color: same("color") };
  return mark.fontFamily || mark.fontSize || mark.color ? mark : null;
}

/** Der Stil (CSS) für die Grundschrift eines Absatzes mit einheitlich formatiertem Text, oder null */
export function paragraphMarkStyle(block: PMNode): string | null {
  const mark = uniformMark(block);
  if (!mark) return null;
  const font = findFont(mark.fontFamily);
  const css: string[] = [];
  if (font) css.push(`font-family: ${fontCss(font)}`, `--lhf: ${font.lineFactor}`, `--shrink: ${spaceShrinkEm(font)}`, `line-height: calc(${font.lineFactor} * var(--lm))`);
  if (mark.fontSize) css.push(`font-size: ${mark.fontSize}pt`);
  if (mark.color) css.push(`color: ${colorCss(mark.color)}`);
  return css.length ? css.join("; ") : null;
}

/**
 * Aufzählungszeichen und Nummer einer Liste gehören in Word zum ersten Absatz des Eintrags und haben die Farbe seiner Marke.
 * Im Browser zeichnet sie der Listeneintrag, deshalb bekommt er die Farbe als Variable (siehe editor.css).
 */
function markerStyle(item: PMNode): string | null {
  const first = item.firstChild;
  const color = first?.isTextblock ? uniformMark(first)?.color : null;
  return color ? `--marker-color: ${colorCss(color)}` : null;
}

function build(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "listItem") {
      const marker = markerStyle(node);
      if (marker) decorations.push(Decoration.node(pos, pos + node.nodeSize, { style: marker }));
      return true;
    }
    if (!node.isTextblock) return true;
    const style = paragraphMarkStyle(node);
    if (style) decorations.push(Decoration.node(pos, pos + node.nodeSize, { style }));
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
