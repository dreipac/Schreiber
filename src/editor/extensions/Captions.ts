import { Node } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Beschriftungen wie in Word: "Abbildung 1: Titelbild". Die Zahl ist ein Feld (in Word `SEQ Abbildung`), das sich selbst
 * hochzählt: Wird eine Beschriftung eingefügt, verschoben oder gelöscht, zählen alle danach neu. Gezählt wird je Bezeichnung
 * (Abbildung, Tabelle, ...) für sich, in Lesereihenfolge. Das Abbildungsverzeichnis (TableOfContents.ts) sammelt diese
 * Absätze.
 */

/** Die Bezeichnungen, die Word anbietet */
export const CAPTION_LABELS = ["Abbildung", "Tabelle", "Gleichung"] as const;

/** Der Name des Verzeichnisses zu einer Bezeichnung: "Abbildungsverzeichnis", "Tabellenverzeichnis" */
export const captionListTitle = (label: string) => `${label}sverzeichnis`.replace(/^Tabellesverzeichnis$/, "Tabellenverzeichnis");

/** Der Text eines Knotens mit der Zahl der Beschriftungsfelder darin (`textContent` kennt die Zahl nicht) */
export function plainText(node: PMNode): string {
  return node.textBetween(0, node.content.size, "", (leaf) => (leaf.type.name === "captionNumber" ? String(leaf.attrs.n) : ""));
}

export interface Caption {
  /** Die Bezeichnung des (ersten) Feldes im Absatz */
  label: string;
  /** Die laufende Nummer dieser Beschriftung unter allen mit gleicher Bezeichnung (ab 1) */
  n: number;
  /** Der ganze Text des Absatzes: "Abbildung 1: Titelbild" */
  text: string;
  /** Position vor dem Absatz */
  pos: number;
}

/** Die Absätze mit einer Beschriftung der Bezeichnung `label` (ohne: alle), in Lesereihenfolge */
export function collectCaptions(doc: PMNode, label?: string): Caption[] {
  const out: Caption[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let field: PMNode | null = null;
    node.forEach((child) => {
      if (!field && child.type.name === "captionNumber") field = child;
    });
    const found = field as PMNode | null;
    if (found && (label === undefined || found.attrs.label === label)) out.push({ label: found.attrs.label as string, n: found.attrs.n as number, text: plainText(node).trim(), pos });
    return false;
  });
  return out;
}

const key = new PluginKey("captionNumbers");

/** Zählt alle Felder in Lesereihenfolge je Bezeichnung durch; was nicht stimmt, wird in `fix` gemeldet */
function renumber(doc: PMNode, fix: (pos: number, node: PMNode, n: number) => void): void {
  const counters = new Map<string, number>();
  doc.descendants((node, pos) => {
    if (node.type.name !== "captionNumber") return true;
    const label = node.attrs.label as string;
    const n = (counters.get(label) ?? 0) + 1;
    counters.set(label, n);
    if (node.attrs.n !== n) fix(pos, node, n);
    return false;
  });
}

/**
 * Der Absatz einer Beschriftung: "Abbildung 1: Text" mit dem Zählfeld, in der Formatvorlage "Beschriftung" (wie in Word kursiv und
 * klein; ändert man die Vorlage, folgen alle Beschriftungen). `align` setzt die Ausrichtung (unter einem mittigen Bild mittig).
 */
export function captionParagraph(schema: Schema, label: string, text = "", align?: "left" | "center" | "right"): PMNode {
  return schema.nodes.paragraph.create({ paraStyle: "caption", ...(align && align !== "left" ? { textAlign: align } : {}) }, [
    schema.text(`${label} `),
    schema.nodes.captionNumber.create({ label, n: 1 }),
    schema.text(`: ${text.trim()}`),
  ]);
}

/** Die Nummer, die eine Beschriftung dieser Bezeichnung bekäme, wenn sie an dieser Stelle stünde */
export function nextCaptionNumber(doc: PMNode, label: string, pos: number): number {
  return collectCaptions(doc, label).filter((c) => c.pos < pos).length + 1;
}

/**
 * Fügt eine Beschriftung an dieser Stelle ein (zwischen zwei Blöcken, zum Beispiel hinter einem Bild) und setzt die
 * Schreibmarke an das Ende ihres Textes. Die Zahl zählt das Feld selbst; ein Abbildungsverzeichnis nimmt sie mit auf.
 */
export function insertCaptionAt(view: EditorView, pos: number, label: string, text: string, align?: "left" | "center" | "right"): void {
  const paragraph = captionParagraph(view.state.schema, label, text, align);
  const tr = view.state.tr.insert(pos, paragraph);
  tr.setSelection(TextSelection.create(tr.doc, pos + paragraph.nodeSize - 1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    captions: {
      /**
       * Fügt eine Beschriftung ("Abbildung 1: ") unter dem aktuellen Block ein (an Stelle eines leeren Absatzes) und setzt die
       * Schreibmarke dahinter
       */
      insertCaption: (label?: string) => ReturnType;
    };
  }
}

export const CaptionNumber = Node.create({
  name: "captionNumber",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      label: { default: "Abbildung" },
      n: { default: 1 },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-caption]",
        getAttrs: (el) => ({ label: (el as HTMLElement).dataset.caption || "Abbildung", n: Number((el as HTMLElement).textContent) || 1 }),
      },
    ];
  },

  renderHTML({ node }) {
    return ["span", { class: "caption-no", "data-caption": String(node.attrs.label), title: `Feld: ${node.attrs.label}`, contenteditable: "false" }, String(node.attrs.n)];
  },

  renderText: ({ node }) => String(node.attrs.n),

  addCommands() {
    return {
      insertCaption:
        (label = "Abbildung") =>
        ({ state, tr, dispatch }) => {
          const { schema, selection } = state;
          const { $from } = selection;
          if ($from.depth < 1) return false;
          // Nach dem Block, in dem die Schreibmarke steht; ein leerer Absatz wird selbst zur Beschriftung
          const top = $from.node(1);
          const empty = top.type.name === "paragraph" && top.content.size === 0;
          const from = empty ? $from.before(1) : $from.after(1);
          const to = empty ? $from.after(1) : from;
          const paragraph = captionParagraph(schema, label);
          tr.replaceWith(from, to, paragraph);
          // Hinter den Doppelpunkt
          tr.setSelection(TextSelection.create(tr.doc, from + paragraph.nodeSize - 1));
          dispatch?.(tr.scrollIntoView());
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [captionNumbering()];
  },
});

/** Hält die Zahlen aktuell, wenn Beschriftungen dazukommen, wegfallen oder wandern */
export function captionNumbering(): Plugin {
  return new Plugin({
    key,
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((t) => t.docChanged)) return null;
      let tr = state.tr;
      renumber(state.doc, (pos, node, n) => {
        tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, n });
      });
      return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
    },
  });
}
