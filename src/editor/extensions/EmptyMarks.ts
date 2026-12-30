import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";

/**
 * Die Schrift eines leeren Absatzes (in Word trägt sie die Absatzmarke ¶). Eine Markierung am Text geht nicht, solange es
 * keinen Text gibt; deshalb merkt sie sich der Absatz in `markFormat`, etwa in einer neuen Tabellenzeile. Steht die
 * Schreibmarke darin, schreibt man so weiter. Sobald Text da ist, gilt dessen eigene Formatierung.
 */
export function emptyMarksPlugin() {
  return new Plugin({
    key: new PluginKey("emptyMarks"),
    appendTransaction(transactions, _oldState, state) {
      const { selection } = state;
      const $cursor = selection instanceof TextSelection ? selection.$cursor : null;
      const saved = $cursor?.parent.attrs.markFormat as object[] | null | undefined;
      if (!$cursor || !saved) return null;
      const pos = $cursor.before();
      if ($cursor.parent.content.size > 0) return state.tr.setNodeAttribute(pos, "markFormat", null);

      // Wer hier die Schrift umstellt, ändert, was sich der Absatz merkt
      if (transactions.some((t) => t.storedMarksSet) && state.storedMarks) {
        const marks = state.storedMarks;
        const value = marks.length ? marks.map((m) => m.toJSON()) : null;
        if (JSON.stringify(value) === JSON.stringify(saved)) return null;
        return state.tr.setNodeAttribute(pos, "markFormat", value).setStoredMarks(marks).setMeta("addToHistory", false);
      }

      if (state.storedMarks || !transactions.some((t) => t.selectionSet || t.docChanged)) return null;
      return state.tr.setStoredMarks(saved.map((json) => state.schema.markFromJSON(json))).setMeta("addToHistory", false);
    },
  });
}

export const EmptyMarks = Extension.create({
  name: "emptyMarks",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          markFormat: {
            default: null,
            keepOnSplit: false,
            parseHTML: (el: HTMLElement) => {
              try {
                return JSON.parse(el.dataset.mark ?? "null") as object[] | null;
              } catch {
                return null;
              }
            },
            renderHTML: (attrs: Record<string, unknown>) => (attrs.markFormat ? { "data-mark": JSON.stringify(attrs.markFormat) } : {}),
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [emptyMarksPlugin()];
  },
});
