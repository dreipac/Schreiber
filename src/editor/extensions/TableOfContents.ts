import { Node, mergeAttributes } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Das Inhaltsverzeichnis: ein Block aus Titel und einem Eintrag je Überschrift (Ebene 1 bis 3), jeder mit Seitenzahl und
 * Punkten davor, wie die automatische Tabelle in Word.
 *
 * Der Block hält sich selbst aktuell: Ändern sich Überschriften (Text, Ebene, Reihenfolge), baut ein Plugin die Einträge
 * neu; die Seitenzahlen trägt die Umbruchrechnung nach (`syncTocPages`, aufgerufen aus Pagination.ts). Im Dokument stehen
 * die Einträge als Absätze, damit sie sich wie Text umbrechen und über Seiten verteilen lassen; bearbeiten kann man sie
 * nicht (der Block ist ein Atom: anklicken markiert ihn, Entf löscht ihn). Strg+Klick auf einen Eintrag springt zur Überschrift.
 */

export interface TocHeading {
  index: number;
  level: number;
  text: string;
  /** Position vor dem Knoten */
  pos: number;
}

/** Die Überschriften des Dokuments in Lesereihenfolge; leere zählen nicht (auch Word listet sie nicht) */
export function collectHeadings(doc: PMNode): TocHeading[] {
  const out: TocHeading[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const text = node.textContent.trim();
      if (text) out.push({ index: out.length, level: Math.min(3, Math.max(1, Number(node.attrs.level) || 1)), text, pos });
      return false;
    }
    return !node.isTextblock;
  });
  return out;
}

export const TOC_TITLE = "Inhaltsverzeichnis";
export const TOC_EMPTY = "Es wurden keine Einträge für das Inhaltsverzeichnis gefunden.";

function findToc(doc: PMNode): { node: PMNode; pos: number } | null {
  let found: { node: PMNode; pos: number } | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name === "tableOfContents") {
      found = { node, pos };
      return false;
    }
    return !node.isTextblock;
  });
  return found;
}

export const hasToc = (state: EditorState) => findToc(state.doc) !== null;

/** Baut den Block für diese Überschriften; `pages` sind die Seitenzahlen in derselben Reihenfolge (soweit bekannt) */
function buildToc(schema: Schema, headings: TocHeading[], pages: (number | null | undefined)[], attrs: Record<string, unknown> | null = null): PMNode {
  const { tableOfContents, tocTitle, tocEntry } = schema.nodes;
  const entries = headings.length
    ? headings.map((h, i) => tocEntry.create({ level: h.level, index: h.index, page: pages[i] ?? null }, schema.text(h.text)))
    : [tocEntry.create({ level: 0, index: 0, page: null }, schema.text(TOC_EMPTY))];
  return tableOfContents.create(attrs, [tocTitle.create(null, schema.text(TOC_TITLE)), ...entries]);
}

/** Die Einträge (Text, Ebene) eines vorhandenen Blocks */
function entriesOf(toc: PMNode): { text: string; level: number; page: number | null }[] {
  const out: { text: string; level: number; page: number | null }[] = [];
  toc.forEach((child) => {
    if (child.type.name === "tocEntry") out.push({ text: child.textContent, level: child.attrs.level as number, page: (child.attrs.page as number | null) ?? null });
  });
  return out;
}

const key = new PluginKey("tableOfContents");

/** Trägt die Seitenzahlen der Überschriften (in Lesereihenfolge, ab 1) in die Einträge ein. Ändert nichts, wenn sie stimmen. */
export function syncTocPages(view: EditorView, pages: number[]): void {
  const found = findToc(view.state.doc);
  if (!found) return;
  const tr = view.state.tr;
  let changed = false;
  let i = 0;
  found.node.forEach((child, offset) => {
    if (child.type.name !== "tocEntry") return;
    const level = child.attrs.level as number;
    const page = level === 0 ? null : (pages[i++] ?? null);
    if (page !== (child.attrs.page ?? null)) {
      tr.setNodeMarkup(found.pos + 1 + offset, undefined, { ...child.attrs, page });
      changed = true;
    }
  });
  if (changed) view.dispatch(tr.setMeta("addToHistory", false).setMeta(key, true));
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableOfContents: {
      /** Fügt das Inhaltsverzeichnis hinter dem aktuellen Absatz ein (an Stelle eines leeren Absatzes); es gibt höchstens eins */
      insertTableOfContents: () => ReturnType;
      /** Entfernt das Inhaltsverzeichnis */
      removeTableOfContents: () => ReturnType;
    };
  }
}

/** Eine Zeile des Verzeichnisses: Text, Punkte, Seitenzahl. Die Seitenzahl ist ein Attribut, kein Text im Dokument. */
export const TocEntry = Node.create({
  name: "tocEntry",
  content: "text*",
  marks: "",
  selectable: false,
  addAttributes() {
    return { level: { default: 1 }, page: { default: null }, index: { default: 0 } };
  },
  parseHTML: () => [],
  renderHTML: ({ HTMLAttributes }) => ["p", mergeAttributes(HTMLAttributes, { class: "toc-entry" }), 0],
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("p");
      dom.className = "toc-entry";
      const contentDOM = document.createElement("span");
      contentDOM.className = "toc-text";
      const fill = document.createElement("span");
      fill.className = "toc-fill";
      fill.contentEditable = "false";
      const leader = document.createElement("i");
      leader.className = "toc-leader";
      const num = document.createElement("b");
      num.className = "toc-num";
      fill.append(leader, num);
      dom.append(contentDOM, fill);

      const show = (n: PMNode) => {
        const level = n.attrs.level as number;
        dom.dataset.level = String(level);
        dom.dataset.index = String(n.attrs.index);
        dom.style.setProperty("--toc-level", String(Math.max(1, level)));
        dom.title = level === 0 ? "" : "Strg+Klick: zur Überschrift";
        const page = n.attrs.page as number | null;
        num.textContent = page === null ? "" : String(page);
        fill.hidden = level === 0;
      };
      show(node);

      return {
        dom,
        contentDOM,
        update(updated) {
          if (updated.type !== node.type) return false;
          show(updated);
          return true;
        },
        // Seitenzahl und Attribute ändern wir selbst; nur Änderungen im Text gehen den Editor etwas an
        ignoreMutation: (mutation) => !contentDOM.contains(mutation.target),
      };
    };
  },
});

/** Der Titel des Verzeichnisses ("Inhaltsverzeichnis"), wie "Überschrift 1" gesetzt, aber ohne selbst im Verzeichnis zu stehen */
export const TocTitle = Node.create({
  name: "tocTitle",
  content: "text*",
  marks: "",
  selectable: false,
  parseHTML: () => [],
  renderHTML: ({ HTMLAttributes }) => ["p", mergeAttributes(HTMLAttributes, { class: "toc-title" }), 0],
});

export const TableOfContents = Node.create({
  name: "tableOfContents",
  group: "block",
  content: "tocTitle tocEntry+",
  atom: true,
  selectable: true,
  isolating: true,
  draggable: false,
  addAttributes() {
    // "Seitenumbruch davor" (aus einer Word-Datei, in der der Titel des Verzeichnisses auf einer neuen Seite beginnt)
    return { pageBreakBefore: { default: false, rendered: false } };
  },
  parseHTML: () => [{ tag: "div.toc" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { class: "toc", contenteditable: "false" }), 0],

  addCommands() {
    return {
      insertTableOfContents:
        () =>
        ({ state, tr, dispatch }) => {
          if (hasToc(state)) return false;
          const node = buildToc(state.schema, collectHeadings(state.doc), []);
          const { $from } = state.selection;
          let from = $from.pos;
          let to = $from.pos;
          if ($from.depth >= 1) {
            const top = $from.node(1);
            // Ein leerer Absatz wird zum Verzeichnis; sonst steht es dahinter
            from = top.type.name === "paragraph" && top.content.size === 0 ? $from.before(1) : $from.after(1);
            to = $from.after(1);
          }
          dispatch?.(tr.replaceWith(from, to, node).scrollIntoView());
          return true;
        },
      removeTableOfContents:
        () =>
        ({ state, tr, dispatch }) => {
          const found = findToc(state.doc);
          if (!found) return false;
          dispatch?.(tr.delete(found.pos, found.pos + found.node.nodeSize));
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        // Hält die Einträge aktuell, wenn sich Überschriften ändern
        appendTransaction(transactions, _old, state) {
          if (!transactions.some((t) => t.docChanged) || transactions.every((t) => t.getMeta(key))) return null;
          const found = findToc(state.doc);
          if (!found) return null;
          const headings = collectHeadings(state.doc);
          const current = entriesOf(found.node);
          const same = headings.length
            ? headings.length === current.length && headings.every((h, i) => h.text === current[i].text && h.level === current[i].level)
            : current.length === 1 && current[0].level === 0;
          if (same) return null;
          // Seitenzahlen bleiben, solange es dieselbe Zahl an Einträgen ist; die Umbruchrechnung gleicht sie danach ab
          const pages = current.map((c) => c.page);
          const next = buildToc(state.schema, headings, headings.length === current.length ? pages : [], found.node.attrs);
          return state.tr.replaceWith(found.pos, found.pos + found.node.nodeSize, next).setMeta("addToHistory", false).setMeta(key, true);
        },
        props: {
          // Strg+Klick (in Word ebenso) springt zur Überschrift
          handleClick(view, _pos, event) {
            const entry = (event.target as HTMLElement | null)?.closest<HTMLElement>(".toc-entry");
            if (!entry || !(event.ctrlKey || event.metaKey)) return false;
            const heading = collectHeadings(view.state.doc)[Number(entry.dataset.index)];
            if (!heading) return false;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, heading.pos + 1)).scrollIntoView());
            view.focus();
            return true;
          },
        },
      }),
    ];
  },
});
