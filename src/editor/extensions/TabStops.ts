import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { DEFAULT_TAB_TWIPS, cleanTabStops, decimalSplit, tabEnd, type TabLeader, type TabStop } from "../tabs";

/**
 * Tabulatoren wie in Word. Ein Tabulator ist ein Zeichen (`\t`) im Text; wohin er springt, bestimmen die Tabstopps des
 * Absatzes (Attribut `tabStops`, Stellen in Twips vom linken Textrand, Art und Füllzeichen).
 *
 * Absätze ohne eigene Tabstopps lässt der Browser setzen (`tab-size` in editor.css, alle 36 pt). Bei Absätzen mit
 * Tabstopps misst `layoutTabs`, wo jeder Tabulator beginnt, sucht den Stopp, zu dem er springt (`tabEnd` in tabs.ts), und
 * setzt dem Zeichen ein eigenes `tab-size`: Der Browser lässt einen Tabulator an dem nächsten Vielfachen von `tab-size`
 * enden, das hinter seinem Anfang liegt. Ist `tab-size` gleich dem gewünschten Ende (vom linken Rand des Absatzes aus), endet
 * er genau dort. Das Füllzeichen malt CSS als Hintergrund des Zeichens.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tabStops: {
      /** Ändert die Tabstopps aller markierten Absätze; `change` bekommt die des Absatzes und gibt die neuen zurück (null: keine) */
      changeTabStops: (change: (stops: TabStop[] | null) => TabStop[] | null) => ReturnType;
    };
  }
}

/** Wo ein Tabulator endet (px vom linken Rand des Absatztextes) und welches Füllzeichen davor steht */
interface TabLayout {
  end: number;
  leader: TabLeader;
}

interface TabState {
  /** Nach Stelle des Tabulators im Dokument */
  layouts: Map<number, TabLayout>;
  deco: DecorationSet;
}

export const tabStopsKey = new PluginKey<TabState>("tabStops");

/** Ein Absatz mit Tabstopps, in dem Tabulatoren stehen */
interface TabParagraph {
  /** Stelle des Absatzes im Dokument */
  pos: number;
  node: PMNode;
  stops: TabStop[];
  tabs: { pos: number; /** Wo der Text nach dem Tabulator endet: beim nächsten Tabulator, Zeilenumbruch oder Absatzende */ until: number }[];
}

/** Alle Absätze mit eigenen Tabstopps und mindestens einem Tabulator */
export function tabParagraphs(doc: PMNode): TabParagraph[] {
  const out: TabParagraph[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const stops = cleanTabStops(node.attrs.tabStops);
    if (stops) {
      const tabs: number[] = [];
      const breaks: number[] = [];
      node.forEach((child, offset) => {
        const at = pos + 1 + offset;
        if (child.isText) {
          const text = child.text ?? "";
          for (let i = text.indexOf("\t"); i >= 0; i = text.indexOf("\t", i + 1)) {
            tabs.push(at + i);
            breaks.push(at + i);
          }
        } else if (child.type.name === "hardBreak") breaks.push(at);
      });
      if (tabs.length) {
        const end = pos + node.nodeSize - 1;
        out.push({ pos, node, stops, tabs: tabs.map((t) => ({ pos: t, until: breaks.find((b) => b > t) ?? end })) });
      }
    }
    return false;
  });
  return out;
}

function build(doc: PMNode, layouts: Map<number, TabLayout>): DecorationSet {
  const decorations: Decoration[] = [];
  for (const p of tabParagraphs(doc)) {
    for (const t of p.tabs) {
      const layout = layouts.get(t.pos);
      decorations.push(
        Decoration.inline(t.pos, t.pos + 1, {
          class: `doc-tab${layout && layout.leader !== "none" ? ` lead-${layout.leader}` : ""}`,
          ...(layout ? { style: `tab-size: ${layout.end.toFixed(2)}px` } : {}),
        }),
      );
    }
  }
  return DecorationSet.create(doc, decorations);
}

/** Mehr Durchgänge sind nur bei sehr vielen Tabulatoren in einem Absatz nötig: Jeder legt einen weiteren fest */
const MAX_ROUNDS = 10;

const px = (value: string) => parseFloat(value) || 0;

/** Linker Rand des Inhalts eines Elements (ohne Rahmen und Innenabstand) */
function contentLeft(el: HTMLElement): number {
  const style = getComputedStyle(el);
  return el.getBoundingClientRect().left + px(style.borderLeftWidth) + px(style.paddingLeft);
}

/**
 * Misst jeden Tabulator und setzt sein Ende. Wird von der Seitenrechnung aufgerufen, ohne Zoom (siehe Pagination.ts). Ein
 * Tabulator hängt von dem Text und den Tabulatoren davor ab, deshalb wiederholt sich die Messung, bis sich nichts mehr ändert.
 */
export function layoutTabs(view: EditorView, defaultTwips = DEFAULT_TAB_TWIPS): void {
  const paras = tabParagraphs(view.state.doc);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const current = tabStopsKey.getState(view.state)?.layouts ?? new Map<number, TabLayout>();
    const next = new Map<number, TabLayout>();
    for (const p of paras) {
      const dom = view.nodeDOM(p.pos);
      if (!(dom instanceof HTMLElement)) continue;
      // Word zählt vom linken Rand des Textes (in einer Tabellenzelle vom Rand der Zelle), nicht vom Einzug des Absatzes
      const origin = contentLeft((dom.closest("td, th") as HTMLElement | null) ?? view.dom);
      const shift = contentLeft(dom) - origin;
      const right = dom.getBoundingClientRect().right;
      for (const t of p.tabs) {
        const start = view.coordsAtPos(t.pos, 1);
        const after = view.coordsAtPos(t.pos + 1, 1);
        /** Breite des Textes von `from` bis zum Ende des Abschnitts; umbricht er in die nächste Zeile, zählt der Rest dieser */
        const reach = (to: number) => {
          if (to <= t.pos + 1) return 0;
          const last = view.coordsAtPos(to, -1);
          return Math.max(0, (Math.abs(last.top - after.top) > 2 ? right : last.right) - after.left);
        };
        const x = start.left - origin;
        const { end, stop } = tabEnd(
          p.stops,
          x,
          (s) => {
            if (s.type === "center") return reach(t.until) / 2;
            if (s.type === "right") return reach(t.until);
            // Dezimal: bis zum Komma; "\uFFFC" hält Bilder und Felder im Text auf einer Stelle, damit Zeichen und Stellen übereinstimmen
            const text = view.state.doc.textBetween(t.pos + 1, t.until, "", "\uFFFC");
            return reach(t.pos + 1 + decimalSplit(text));
          },
          defaultTwips,
        );
        const css = end - shift;
        if (css >= 1) next.set(t.pos, { end: css, leader: stop?.leader ?? "none" });
      }
    }
    const same = next.size === current.size && [...next].every(([pos, l]) => {
      const old = current.get(pos);
      return !!old && old.leader === l.leader && Math.abs(old.end - l.end) < 0.25;
    });
    if (same) return;
    view.dispatch(view.state.tr.setMeta(tabStopsKey, { layouts: next }).setMeta("addToHistory", false));
  }
}

/** Ob die Schreibmarke in einem Absatz oder einer Überschrift steht, der direkt im Text liegt (nicht in Liste oder Tabelle) */
function inPlainText(state: EditorState): boolean {
  const { selection } = state;
  return selection instanceof TextSelection && selection.$from.depth === 1 && ["paragraph", "heading"].includes(selection.$from.parent.type.name);
}

export const TabStops = Extension.create({
  name: "tabStops",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          tabStops: {
            default: null,
            parseHTML: (el: HTMLElement) => {
              try {
                return cleanTabStops(JSON.parse(el.getAttribute("data-tab-stops") ?? "null"));
              } catch {
                return null;
              }
            },
            renderHTML: (attrs: Record<string, unknown>) => {
              const stops = cleanTabStops(attrs.tabStops);
              return stops ? { "data-tab-stops": JSON.stringify(stops) } : {};
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      changeTabStops:
        (change) =>
        ({ state, tr, dispatch }) => {
          let found = false;
          state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
            if (node.type.name !== "paragraph" && node.type.name !== "heading") return true;
            found = true;
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, tabStops: cleanTabStops(change(cleanTabStops(node.attrs.tabStops))) });
            return false;
          });
          if (found) dispatch?.(tr);
          return found;
        },
    };
  },

  addKeyboardShortcuts() {
    const insert = () =>
      this.editor.commands.command(({ tr, dispatch }) => {
        tr.insertText("\t");
        dispatch?.(tr.scrollIntoView());
        return true;
      });
    return {
      // Im Fließtext schreibt Tab einen Tabulator. In Listen rückt er den Eintrag ein, in Tabellen geht er zur nächsten Zelle.
      Tab: () => inPlainText(this.editor.state) && insert(),
      // Wie in Word: Strg+Tab schreibt auch in einer Tabellenzelle einen Tabulator
      "Mod-Tab": () => this.editor.state.selection instanceof TextSelection && ["paragraph", "heading"].includes(this.editor.state.selection.$from.parent.type.name) && insert(),
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<TabState>({
        key: tabStopsKey,
        state: {
          init: (_, state) => ({ layouts: new Map(), deco: build(state.doc, new Map()) }),
          apply(tr, value) {
            const meta = tr.getMeta(tabStopsKey) as { layouts?: Map<number, TabLayout> } | undefined;
            if (meta?.layouts) return { layouts: meta.layouts, deco: build(tr.doc, meta.layouts) };
            if (!tr.docChanged) return value;
            // Bis zur nächsten Messung wandern die Enden mit dem Text mit
            const layouts = new Map<number, TabLayout>();
            for (const [pos, layout] of value.layouts) {
              const mapped = tr.mapping.mapResult(pos);
              if (!mapped.deleted) layouts.set(mapped.pos, layout);
            }
            return { layouts, deco: build(tr.doc, layouts) };
          },
        },
        props: {
          decorations: (state) => tabStopsKey.getState(state)?.deco,
        },
      }),
    ];
  },
});
