import { Extension } from "@tiptap/core";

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
 * Seitenumbruch wie in Word: Ein Absatz oder eine Überschrift hat die Eigenschaft "Seitenumbruch davor" und beginnt dann
 * immer oben auf einer Seite (siehe `breakBefore` in pagination/layout.ts; im Export `pageBreakBefore`). Rückgängig macht
 * man ihn wie in Word, indem man am Anfang dieses Absatzes die Rücktaste drückt.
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
          // Nur zwischen Absätzen und Überschriften des Textes, nicht in Listen oder Tabellen
          if ($from.depth !== 1 || !$from.parent.isTextblock) return false;
          return chain()
            .splitBlock()
            .command(({ tr }) => {
              const pos = tr.selection.$from.before(1);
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
    return { "Mod-Enter": () => this.editor.commands.insertPageBreak() };
  },
});
