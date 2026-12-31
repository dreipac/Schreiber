import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Command } from "@tiptap/pm/state";

/** Meta der Transaktion eines eingefügten Umbruchs: Sobald neu umbrochen ist, rollt die Ansicht zur neuen Seite */
export const REVEAL_PAGE = "revealPage";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: {
      /** Beginnt hinter der Schreibmarke eine neue Seite (Strg+Eingabe, wie in Word) */
      insertPageBreak: () => ReturnType;
    };
  }
}

/**
 * Der Knoten ab `pos`, der die Eigenschaft "Seitenumbruch davor" tragen kann: ein Absatz, eine Überschrift oder ein
 * Verzeichnis; bei einer Liste der erste Absatz ihres ersten Eintrags. null bei Tabelle, Bild und am Ende.
 */
export function breakCarrier(doc: PMNode, pos: number): { pos: number; node: PMNode } | null {
  let node = doc.nodeAt(pos);
  let at = pos;
  while (node && ["bulletList", "orderedList", "listItem"].includes(node.type.name)) {
    node = node.firstChild;
    at++;
  }
  return node && ["paragraph", "heading", "tableOfContents"].includes(node.type.name) ? { pos: at, node } : null;
}

/** Die Stelle hinter dem Block in der Tiefe `depth`; endet dort eine Liste, die Stelle hinter der Liste */
function nextBlock(doc: PMNode, pos: number, depth: number): number {
  const $pos = doc.resolve(pos);
  let d = depth;
  let after = $pos.after(d);
  while (d > 1 && after === $pos.end(d - 1)) after = $pos.after(--d);
  return after;
}

const inTable = (doc: PMNode, pos: number) => {
  const $pos = doc.resolve(pos);
  for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === "table") return true;
  return false;
};

/**
 * Rücktaste oder Entf in der leeren Zeile, die oben auf der neuen Seite den Umbruch trägt: Die Zeile verschwindet, der
 * Umbruch geht an das, was nachrückt. Sonst spränge der Text auf die vorige Seite zurück.
 */
export const removeEmptyBreakLine: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const line = $from.parent;
  if (!empty || !line.isTextblock || line.content.size > 0 || line.attrs.pageBreakBefore !== true) return false;
  if (inTable(state.doc, $from.pos)) return false;
  // Steht die Zeile allein in ihrem Listeneintrag, geht der Eintrag mit (und eine Liste, die nur aus ihm besteht)
  let depth = $from.depth;
  while (depth > 1 && $from.node(depth - 1).childCount === 1) depth--;
  // Ein Eintrag mit Unterpunkten lässt sich nicht so entfernen
  if (depth > 1 && $from.node(depth - 1).type.name === "listItem") return false;
  const after = nextBlock(state.doc, $from.pos, depth);
  const next = breakCarrier(state.doc, after);
  if (!next) return false;
  if (dispatch) {
    const tr = state.tr.delete($from.before(depth), $from.after(depth));
    const at = tr.mapping.map(next.pos);
    tr.setNodeMarkup(at, undefined, { ...next.node.attrs, pageBreakBefore: true });
    dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1))).scrollIntoView());
  }
  return true;
};

/** Rücktaste am Anfang des Absatzes, mit dem die neue Seite beginnt: Zuerst verschwindet nur der Umbruch, wie in Word */
export const removeBreakBefore: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const block = $from.parent;
  if (!empty || $from.parentOffset > 0 || !block.isTextblock || block.attrs.pageBreakBefore !== true) return false;
  // Eine leere Zeile ganz am Ende darf mit dem Umbruch zusammen verschwinden
  if (block.content.size === 0 && $from.depth === 1 && $from.after() === state.doc.content.size) return false;
  if (dispatch) dispatch(state.tr.setNodeMarkup($from.before(), undefined, { ...block.attrs, pageBreakBefore: false }).scrollIntoView());
  return true;
};

/** Entf am Ende der letzten Zeile vor dem Umbruch: Zuerst verschwindet nur der Umbruch */
export const removeBreakAfter: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const block = $from.parent;
  // Eine leere Zeile davor löscht Entf wie gewohnt, der Umbruch dahinter bleibt
  if (!empty || !block.isTextblock || block.content.size === 0 || $from.parentOffset < block.content.size || inTable(state.doc, $from.pos)) return false;
  const next = breakCarrier(state.doc, nextBlock(state.doc, $from.pos, $from.depth));
  if (!next || next.node.attrs.pageBreakBefore !== true) return false;
  if (dispatch) dispatch(state.tr.setNodeMarkup(next.pos, undefined, { ...next.node.attrs, pageBreakBefore: false }).scrollIntoView());
  return true;
};

/**
 * Seitenumbruch wie in Word: Ein Absatz oder eine Überschrift hat die Eigenschaft "Seitenumbruch davor" und beginnt dann
 * immer oben auf einer Seite (siehe `breakBefore` in pagination/layout.ts; im Export `pageBreakBefore`). Rückgängig macht
 * man ihn wie in Word, indem man am Anfang dieses Absatzes die Rücktaste drückt (oder Entf am Ende der Zeile davor).
 */
export const PageBreak = Extension.create({
  name: "pageBreak",
  // Vor dem Zeilenumbruch von StarterKit, der ebenfalls auf Strg+Eingabe liegt
  priority: 200,

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          pageBreakBefore: {
            default: false,
            // Ein neuer Absatz mit Eingabe erbt den Umbruch nicht
            keepOnSplit: false,
            parseHTML: (el) => (el as HTMLElement).dataset.pageBreakBefore === "true",
            renderHTML: (attrs) => (attrs.pageBreakBefore ? { "data-page-break-before": "true" } : {}),
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ state, chain }) => {
          const { $from } = state.selection;
          if (!$from.parent.isTextblock || inTable(state.doc, $from.pos)) return false;
          // Zwischen Absätzen und Überschriften des Textes; in einer Liste beginnt die neue Seite mit einem neuen Eintrag
          const inList = $from.depth > 1 && $from.parent.type.name === "paragraph" && $from.node(-1).type.name === "listItem";
          if ($from.depth !== 1 && !inList) return false;
          // Ein leerer Eintrag wird nicht geteilt (Eingabe würde hier die Liste beenden)
          const start = inList && $from.parent.content.size === 0 ? chain() : inList ? chain().splitListItem("listItem") : chain().splitBlock();
          return start
            .command(({ tr }) => {
              const pos = tr.selection.$from.before();
              const node = tr.doc.nodeAt(pos);
              if (!node) return false;
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, pageBreakBefore: true }).setMeta(REVEAL_PAGE, true);
              return true;
            })
            .run();
        },
    };
  },

  addKeyboardShortcuts() {
    const run = (...commands: Command[]) => () => commands.some((command) => command(this.editor.state, this.editor.view.dispatch, this.editor.view));
    const backward = run(removeEmptyBreakLine, removeBreakBefore);
    const forward = run(removeEmptyBreakLine, removeBreakAfter);
    return {
      "Mod-Enter": () => this.editor.commands.insertPageBreak(),
      Backspace: backward,
      "Shift-Backspace": backward,
      "Mod-Backspace": backward,
      Delete: forward,
      "Mod-Delete": forward,
    };
  },
});
