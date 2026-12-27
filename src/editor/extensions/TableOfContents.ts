import { Node, mergeAttributes } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { headingLabels } from "../numbering";
import { DEFAULT_STYLES, type DocStyles } from "../styles";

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
  /** Die Nummer der Überschrift ("2.3"), wenn ihre Formatvorlage nummeriert */
  label: string | null;
  /** Position vor dem Knoten */
  pos: number;
}

/**
 * Die Überschriften des Dokuments in Lesereihenfolge; leere zählen nicht (auch Word listet sie nicht). Die Nummern zählen
 * alle Überschriften mit, auch leere (der Editor nummeriert sie ebenfalls).
 */
export function collectHeadings(doc: PMNode, styles: DocStyles = DEFAULT_STYLES): TocHeading[] {
  const found: { level: number; text: string; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      found.push({ level: Math.min(3, Math.max(1, Number(node.attrs.level) || 1)), text: node.textContent.trim(), pos });
      return false;
    }
    return !node.isTextblock;
  });
  const labels = headingLabels(found.map((h) => h.level), styles);
  const out: TocHeading[] = [];
  found.forEach((h, i) => {
    if (h.text) out.push({ index: out.length, level: h.level, text: h.text, label: labels[i], pos: h.pos });
  });
  return out;
}

export const TOC_TITLE = "Inhaltsverzeichnis";
export const TOC_EMPTY = "Es wurden keine Einträge für das Inhaltsverzeichnis gefunden.";

/** Was sich am Verzeichnis einstellen lässt (Reiter "Inhaltsverzeichnis"), wie in Words Dialog */
export interface TocOptions {
  /** Bis zu welcher Überschriftenebene: 1, 2 oder 3 */
  levels: number;
  /** Seitenzahlen anzeigen */
  numbers: boolean;
  /** Füllzeichen zwischen Text und Seitenzahl */
  leader: TocLeader;
}

export type TocLeader = "dot" | "line" | "none";

export const DEFAULT_TOC: TocOptions = { levels: 3, numbers: true, leader: "dot" };

/** Die Einstellungen eines Blocks; unbekannte Werte fallen auf die Vorgabe zurück */
export function tocOptions(attrs: Record<string, unknown> | null | undefined): TocOptions {
  const levels = Number(attrs?.levels);
  return {
    levels: levels === 1 || levels === 2 ? levels : DEFAULT_TOC.levels,
    numbers: attrs?.numbers !== false,
    leader: attrs?.leader === "line" || attrs?.leader === "none" ? attrs.leader : DEFAULT_TOC.leader,
  };
}

/** Die Überschriften, die in diesem Verzeichnis stehen (ihre Nummer `index` zählt weiter über alle) */
function headingsIn(doc: PMNode, styles: DocStyles, levels: number): TocHeading[] {
  return collectHeadings(doc, styles).filter((h) => h.level <= levels);
}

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

/** Ob das Verzeichnis als Ganzes markiert ist (angeklickt) */
export const isTocSelected = (state: EditorState) => state.selection instanceof NodeSelection && state.selection.node.type.name === "tableOfContents";

/** Steht die Auswahl ganz im Verzeichnis, wird daraus die Markierung des ganzen Blocks */
function selectWholeToc(state: EditorState) {
  const { selection } = state;
  if (!(selection instanceof TextSelection)) return null;
  const { $from, $to } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name !== "tableOfContents") continue;
    const pos = $from.before(depth);
    return $to.pos < $from.after(depth) ? state.tr.setSelection(NodeSelection.create(state.doc, pos)) : null;
  }
  return null;
}

/** Baut den Block für diese Überschriften; `pages` sind die Seitenzahlen in derselben Reihenfolge (soweit bekannt) */
function buildToc(schema: Schema, headings: TocHeading[], pages: (number | null | undefined)[], attrs: Record<string, unknown> | null = null): PMNode {
  const { tableOfContents, tocTitle, tocEntry } = schema.nodes;
  const entries = headings.length
    ? headings.map((h, i) => tocEntry.create({ level: h.level, index: h.index, page: pages[i] ?? null, label: h.label }, schema.text(h.text)))
    : [tocEntry.create({ level: 0, index: 0, page: null, label: null }, schema.text(TOC_EMPTY))];
  return tableOfContents.create(attrs, [tocTitle.create(null, schema.text(TOC_TITLE)), ...entries]);
}

interface Entry {
  text: string;
  level: number;
  index: number;
  page: number | null;
  label: string | null;
}

/** Die Einträge (Text, Ebene) eines vorhandenen Blocks */
function entriesOf(toc: PMNode): Entry[] {
  const out: Entry[] = [];
  toc.forEach((child) => {
    if (child.type.name === "tocEntry")
      out.push({ text: child.textContent, level: child.attrs.level as number, index: child.attrs.index as number, page: (child.attrs.page as number | null) ?? null, label: (child.attrs.label as string | null) ?? null });
  });
  return out;
}

const key = new PluginKey("tableOfContents");

/** Meta einer Transaktion, die das Verzeichnis neu aufbauen lässt (z. B. nach geänderter Nummerierung der Überschriften) */
const REFRESH = "tableOfContentsRefresh";

/** Die Einstellungen des Verzeichnisses im Dokument (ohne Verzeichnis: die Vorgaben) */
export const currentToc = (state: EditorState): TocOptions => tocOptions(findToc(state.doc)?.node.attrs);

/** Trägt die Seitenzahlen der Überschriften (in Lesereihenfolge, ab 1) in die Einträge ein. Ändert nichts, wenn sie stimmen. */
export function syncTocPages(view: EditorView, pages: number[]): void {
  const found = findToc(view.state.doc);
  if (!found) return;
  const tr = view.state.tr;
  let changed = false;
  found.node.forEach((child, offset) => {
    if (child.type.name !== "tocEntry") return;
    const level = child.attrs.level as number;
    const page = level === 0 ? null : (pages[child.attrs.index as number] ?? null);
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
      /** Baut die Einträge neu auf (nach einer geänderten Nummerierung der Überschriften) */
      refreshTableOfContents: () => ReturnType;
      /** Ändert Ebenen, Seitenzahlen oder Füllzeichen; das Verzeichnis bleibt markiert */
      setTocOptions: (options: Partial<TocOptions>) => ReturnType;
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
    return { level: { default: 1 }, page: { default: null }, index: { default: 0 }, label: { default: null } };
  },
  parseHTML: () => [],
  renderHTML: ({ HTMLAttributes }) => ["p", mergeAttributes(HTMLAttributes, { class: "toc-entry" }), 0],
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("p");
      dom.className = "toc-entry";
      const label = document.createElement("span");
      label.className = "toc-label";
      label.contentEditable = "false";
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
      dom.append(label, contentDOM, fill);

      const show = (n: PMNode) => {
        const level = n.attrs.level as number;
        dom.dataset.level = String(level);
        dom.dataset.index = String(n.attrs.index);
        dom.style.setProperty("--toc-level", String(Math.max(1, level)));
        dom.title = level === 0 ? "" : "Strg+Klick: zur Überschrift";
        const page = n.attrs.page as number | null;
        num.textContent = page === null ? "" : String(page);
        const text = n.attrs.label as string | null;
        label.textContent = text ?? "";
        label.hidden = !text;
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

export const TableOfContents = Node.create<{ getStyles: () => DocStyles }>({
  name: "tableOfContents",
  addOptions() {
    // Woher die Nummern der Überschriften kommen: aus den Formatvorlagen des Dokuments
    return { getStyles: () => DEFAULT_STYLES };
  },
  group: "block",
  content: "tocTitle tocEntry+",
  atom: true,
  selectable: true,
  isolating: true,
  draggable: false,
  addAttributes() {
    // "Seitenumbruch davor" (aus einer Word-Datei, in der der Titel des Verzeichnisses auf einer neuen Seite beginnt)
    return {
      pageBreakBefore: { default: false, rendered: false },
      levels: { default: DEFAULT_TOC.levels, renderHTML: (a) => ({ "data-levels": String(a.levels) }) },
      numbers: { default: DEFAULT_TOC.numbers, renderHTML: (a) => ({ "data-numbers": String(a.numbers !== false) }) },
      leader: { default: DEFAULT_TOC.leader, renderHTML: (a) => ({ "data-leader": String(a.leader) }) },
    };
  },
  parseHTML: () => [{ tag: "div.toc" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { class: "toc", contenteditable: "false" }), 0],

  addCommands() {
    return {
      insertTableOfContents:
        () =>
        ({ state, tr, dispatch }) => {
          if (hasToc(state)) return false;
          const node = buildToc(state.schema, headingsIn(state.doc, this.options.getStyles(), DEFAULT_TOC.levels), []);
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
      refreshTableOfContents:
        () =>
        ({ tr, dispatch }) => {
          dispatch?.(tr.setMeta(REFRESH, true).setMeta("addToHistory", false));
          return true;
        },
      setTocOptions:
        (change) =>
        ({ state, tr, dispatch }) => {
          const found = findToc(state.doc);
          if (!found) return false;
          const attrs = { ...found.node.attrs, ...tocOptions({ ...found.node.attrs, ...change }) };
          const headings = headingsIn(state.doc, this.options.getStyles(), attrs.levels);
          // Seitenzahlen, die schon bekannt sind, bleiben; die übrigen trägt die Umbruchrechnung nach
          const known = new Map(entriesOf(found.node).map((e) => [e.index, e.page]));
          const next = buildToc(state.schema, headings, headings.map((h) => known.get(h.index)), attrs);
          tr.replaceWith(found.pos, found.pos + found.node.nodeSize, next);
          tr.setSelection(NodeSelection.create(tr.doc, found.pos));
          dispatch?.(tr);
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
    const options = this.options;
    return [
      new Plugin({
        key,
        // Hält die Einträge aktuell, wenn sich Überschriften ändern
        appendTransaction(transactions, _old, state) {
          // Ein Klick oder die Pfeiltasten setzen keine Schreibmarke hinein, sondern markieren das Verzeichnis. Nur auf eine
          // Auswahl hin, nicht beim Öffnen eines Dokuments, das mit dem Verzeichnis beginnt.
          if (transactions.some((t) => t.selectionSet) && !transactions.some((t) => t.docChanged)) {
            const whole = selectWholeToc(state);
            if (whole) return whole;
          }
          if (!transactions.some((t) => t.docChanged || t.getMeta(REFRESH)) || transactions.every((t) => t.getMeta(key))) return null;
          const found = findToc(state.doc);
          if (!found) return null;
          const headings = headingsIn(state.doc, options.getStyles(), tocOptions(found.node.attrs).levels);
          const current = entriesOf(found.node);
          const same = headings.length
            ? headings.length === current.length &&
              headings.every((h, i) => h.text === current[i].text && h.level === current[i].level && h.label === current[i].label && h.index === current[i].index)
            : current.length === 1 && current[0].level === 0;
          if (same) return null;
          // Seitenzahlen bleiben, solange es dieselbe Zahl an Einträgen ist; die Umbruchrechnung gleicht sie danach ab
          const pages = current.map((c) => c.page);
          const next = buildToc(state.schema, headings, headings.length === current.length ? pages : [], found.node.attrs);
          const rebuilt = state.tr.replaceWith(found.pos, found.pos + found.node.nodeSize, next);
          // War das Verzeichnis markiert, bleibt es das (sonst verschwände sein Reiter beim Aktualisieren)
          if (state.selection instanceof NodeSelection && state.selection.from === found.pos) rebuilt.setSelection(NodeSelection.create(rebuilt.doc, found.pos));
          return rebuilt.setMeta("addToHistory", false).setMeta(key, true);
        },
        props: {
          // Tippen bei markiertem Verzeichnis würde es durch den einen Buchstaben ersetzen: es bleibt stehen (Entf löscht es)
          handleTextInput: (view) => isTocSelected(view.state),
          // Strg+Klick (in Word ebenso) springt zur Überschrift
          handleClick(view, _pos, event) {
            const entry = (event.target as HTMLElement | null)?.closest<HTMLElement>(".toc-entry");
            if (!entry || !(event.ctrlKey || event.metaKey)) return false;
            const heading = collectHeadings(view.state.doc, options.getStyles())[Number(entry.dataset.index)];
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
