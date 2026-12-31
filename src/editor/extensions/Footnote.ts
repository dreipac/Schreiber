import { Node, type CommandProps, type JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { Decoration } from "@tiptap/pm/view";

/**
 * Fuß- und Endnoten wie in Word: Im Text steht nur die hochgestellte Nummer, der Text der Fußnote steht unten auf derselben
 * Seite, der einer Endnote hinter dem Ende des Dokuments. Beide sind derselbe Knoten; `end` unterscheidet sie.
 * Im Dokument ist beides ein Knoten an der Stelle der Nummer; die Absätze der Fußnote hängen als `content` daran. So
 * wandert die Fußnote mit ihrer Nummer mit und verschwindet mit ihr. Gezählt wird in Lesereihenfolge, jede Art für sich:
 * `n` ist die Stelle in dieser Reihe; was dasteht (1, i, *, je Seite neu), rechnet der Seitenumbruch (notes.ts).
 * Wo sie auf der Seite steht, rechnet der Seitenumbruch (pagination/layout.ts), bearbeitet wird sie dort (FootnoteLayer.tsx).
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    footnote: {
      /** Setzt eine neue Fußnote hinter die Auswahl und öffnet ihren Text unten auf der Seite */
      insertFootnote: () => ReturnType;
      /** Dasselbe für eine Endnote: ihr Text steht am Ende des Dokuments */
      insertEndnote: () => ReturnType;
    };
  }
}

/** Transaktionen mit diesem Meta-Wert (die `fid`) verlangen, die Fußnote zum Schreiben zu öffnen */
export const OPEN_FOOTNOTE = "openFootnote";

/** Eine neue Fußnote beginnt wie in Word mit einem Leerzeichen hinter der Nummer */
export const emptyNote = (): JSONContent[] => [{ type: "paragraph", content: [{ type: "text", text: " " }] }];

let serial = 0;
export const newFootnoteId = () => `fn-${Date.now().toString(36)}-${(serial++).toString(36)}`;

export interface FoundFootnote {
  pos: number;
  node: PMNode;
}

/** Alle Fußnoten in Lesereihenfolge */
export function collectFootnotes(doc: PMNode): FoundFootnote[] {
  const out: FoundFootnote[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "footnote") out.push({ node, pos });
    return true;
  });
  return out;
}

/** Die Beschriftung der Nummer, wie sie der Seitenumbruch als Verzierung an den Knoten hängt */
const labelOf = (node: PMNode, decorations: readonly Decoration[]): string =>
  decorations.map((d) => (d.spec as { noteLabel?: string }).noteLabel).find((label) => label !== undefined) ?? String(node.attrs.n);

export const findFootnote = (doc: PMNode, fid: string): FoundFootnote | null => collectFootnotes(doc).find((f) => f.node.attrs.fid === fid) ?? null;

export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      fid: { default: null, rendered: false, parseHTML: (el) => el.getAttribute("data-footnote") },
      n: { default: 1, rendered: false, parseHTML: (el) => Number(el.textContent) || 1 },
      end: { default: false, rendered: false, parseHTML: (el) => el.hasAttribute("data-end") },
      content: {
        default: null,
        rendered: false,
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute("data-content") ?? "null") as JSONContent[] | null;
          } catch {
            return null;
          }
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-footnote]" }];
  },

  renderHTML({ node }) {
    return ["span", { class: "fn-ref", "data-footnote": node.attrs.fid ?? "", ...(node.attrs.end ? { "data-end": "" } : {}), "data-content": JSON.stringify(node.attrs.content) }, String(node.attrs.n)];
  },

  // Im Editor zeigt die Nummer, was für sie gerechnet ist
  addNodeView() {
    return ({ node, decorations }) => {
      const dom = document.createElement("span");
      dom.className = "fn-ref";
      const draw = (current: PMNode, decos: readonly Decoration[]) => {
        dom.dataset.footnote = current.attrs.fid ?? "";
        const label = labelOf(current, decos);
        if (dom.textContent !== label) dom.textContent = label;
      };
      draw(node, decorations);
      return {
        dom,
        update: (next, decos) => {
          if (next.type !== node.type) return false;
          draw(next, decos);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },

  addCommands() {
    const insert =
      (end: boolean) =>
      () =>
      ({ state, tr, dispatch }: CommandProps) => {
        const { $to } = state.selection;
        const type = state.schema.nodes.footnote;
        if (!$to.parent.inlineContent || !$to.parent.canReplaceWith($to.index(), $to.index(), type)) return false;
        if (dispatch) {
          const fid = newFootnoteId();
          const marks = (state.storedMarks ?? $to.marks()).filter((m) => !["superscript", "subscript", "link"].includes(m.type.name));
          tr.insert($to.pos, type.create({ fid, end, content: emptyNote() }, null, marks));
          tr.setSelection(TextSelection.create(tr.doc, $to.pos + 1)).setMeta(OPEN_FOOTNOTE, fid);
        }
        return true;
      };
    return { insertFootnote: insert(false), insertEndnote: insert(true) };
  },

  addKeyboardShortcuts() {
    // Wie in Word: Strg+Alt+F für eine Fußnote, Strg+Alt+D für eine Endnote
    return { "Mod-Alt-f": () => this.editor.commands.insertFootnote(), "Mod-Alt-d": () => this.editor.commands.insertEndnote() };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("footnotes"),
        // Nummern in Lesereihenfolge; eine kopierte Fußnote bekommt eine eigene Kennung
        appendTransaction(transactions, _oldState, state) {
          if (!transactions.some((t) => t.docChanged)) return null;
          const tr = state.tr;
          const seen = new Set<string>();
          const count = { foot: 0, end: 0 };
          collectFootnotes(state.doc).forEach(({ node, pos }) => {
            const n = node.attrs.end ? ++count.end : ++count.foot;
            let fid = node.attrs.fid as string | null;
            if (!fid || seen.has(fid)) fid = newFootnoteId();
            seen.add(fid);
            if (fid !== node.attrs.fid || node.attrs.n !== n) tr.setNodeMarkup(pos, undefined, { ...node.attrs, fid, n });
          });
          return tr.docChanged ? tr : null;
        },
        props: {
          // Ein Klick auf die Zahl öffnet das Feld. Die Schreibmarke steht dahinter, nicht die Zahl markiert: sonst
          // ersetzte das nächste Zeichen im Text die Fußnote
          handleClickOn(view, _pos, node, nodePos, event, direct) {
            if (!direct || node.type.name !== "footnote" || event.shiftKey || event.ctrlKey || event.metaKey) return false;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, nodePos + 1)).setMeta(OPEN_FOOTNOTE, node.attrs.fid));
            return true;
          },
        },
      }),
    ];
  },
});
