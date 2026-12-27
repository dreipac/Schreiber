import { Node, mergeAttributes } from "@tiptap/core";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { headingLabels } from "../numbering";
import { DEFAULT_STYLES, type DocStyles } from "../styles";
import { captionListTitle, collectCaptions } from "./Captions";

/**
 * Das Inhaltsverzeichnis: ein Block aus Titel und einem Eintrag je Überschrift (Ebene 1 bis 3), jeder mit Seitenzahl und
 * Punkten davor, wie die automatische Tabelle in Word. Dieselbe Art Block ist auch das Abbildungsverzeichnis (`kind`
 * "captions"): ein Eintrag je Beschriftung ("Abbildung 1: Titelbild") statt je Überschrift.
 *
 * Der Block hält sich selbst aktuell: Ändern sich Überschriften (Text, Ebene, Reihenfolge) oder Beschriftungen, baut ein
 * Plugin die Einträge neu; die Seitenzahlen trägt die Umbruchrechnung nach (`syncTocPages`, aufgerufen aus Pagination.ts).
 * Im Dokument stehen die Einträge als Absätze, damit sie sich wie Text umbrechen und über Seiten verteilen lassen; bearbeiten
 * kann man sie nicht (der Block ist ein Atom: anklicken markiert ihn, Entf löscht ihn). Strg+Klick auf einen Eintrag springt
 * zur Überschrift bzw. Beschriftung.
 */

/** Was ein Verzeichnis sammelt: die Überschriften oder die Beschriftungen einer Bezeichnung */
export type TocKind = "headings" | "captions";

/** Ein Eintrag, wie er im Dokument steht: der Text, seine Stelle und die Nummer davor */
interface TocSource {
  index: number;
  level: number;
  text: string;
  label: string | null;
  pos: number;
}

/** Die Bezeichnung, die ein Abbildungsverzeichnis sammelt (Word: "Abbildung", "Tabelle", ...) */
export const tocCaptionLabel = (attrs: Record<string, unknown> | null | undefined): string => (typeof attrs?.label === "string" && attrs.label ? attrs.label : "Abbildung");

export const tocKind = (attrs: Record<string, unknown> | null | undefined): TocKind => (attrs?.kind === "captions" ? "captions" : "headings");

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

/** Was ein Verzeichnis mit diesen Einstellungen auflistet: Überschriften (bis zur Ebene) oder Beschriftungen einer Bezeichnung */
function sourcesFor(doc: PMNode, styles: DocStyles, attrs: Record<string, unknown> | null | undefined): TocSource[] {
  if (tocKind(attrs) === "captions") return collectCaptions(doc, tocCaptionLabel(attrs)).map((c, i) => ({ index: i, level: 1, text: c.text, label: null, pos: c.pos }));
  return headingsIn(doc, styles, tocOptions(attrs).levels);
}

/** Alle Verzeichnisse des Dokuments in Lesereihenfolge */
function findTocs(doc: PMNode): { node: PMNode; pos: number }[] {
  const found: { node: PMNode; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "tableOfContents") {
      found.push({ node, pos });
      return false;
    }
    return !node.isTextblock;
  });
  return found;
}

/** Das Verzeichnis dieser Art (bei Beschriftungen: dieser Bezeichnung); es gibt von jeder Art höchstens eins */
function findToc(doc: PMNode, kind: TocKind = "headings", label?: string): { node: PMNode; pos: number } | null {
  return findTocs(doc).find((t) => tocKind(t.node.attrs) === kind && (kind === "headings" || label === undefined || tocCaptionLabel(t.node.attrs) === label)) ?? null;
}

export const hasToc = (state: EditorState) => findToc(state.doc) !== null;

/** Ob das Dokument ein Verzeichnis für diese Bezeichnung hat ("Abbildung": das Abbildungsverzeichnis) */
export const hasCaptionList = (state: EditorState, label: string) => findToc(state.doc, "captions", label) !== null;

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

/** Der Titel eines Verzeichnisses: "Inhaltsverzeichnis" bzw. "Abbildungsverzeichnis" */
const titleOf = (attrs: Record<string, unknown> | null | undefined, own?: string) => own ?? (tocKind(attrs) === "captions" ? captionListTitle(tocCaptionLabel(attrs)) : TOC_TITLE);

/** Baut den Block für diese Einträge; `pages` sind die Seitenzahlen in derselben Reihenfolge (soweit bekannt) */
function buildToc(schema: Schema, headings: TocSource[], pages: (number | null | undefined)[], attrs: Record<string, unknown> | null = null, title?: string): PMNode {
  const { tableOfContents, tocTitle, tocEntry } = schema.nodes;
  const empty = tocKind(attrs) === "captions" ? `Es wurden keine Einträge für das ${titleOf(attrs)} gefunden.` : TOC_EMPTY;
  const entries = headings.length
    ? headings.map((h, i) => tocEntry.create({ level: h.level, index: h.index, page: pages[i] ?? null, label: h.label }, schema.text(h.text)))
    : [tocEntry.create({ level: 0, index: 0, page: null, label: null }, schema.text(empty))];
  const text = titleOf(attrs, title);
  // Der Titel darf leer sein (Abbildungsverzeichnis, dem eine Überschrift vorausgeht)
  return tableOfContents.create(attrs, [tocTitle.create(null, text ? schema.text(text) : undefined), ...entries]);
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

/** Der Titel eines vorhandenen Blocks (bei einem Neuaufbau bleibt er, wie ihn der Anwender oder die Word-Datei hat) */
function titleText(toc: PMNode): string | undefined {
  let title: string | undefined;
  toc.forEach((child) => {
    if (child.type.name === "tocTitle") title = child.textContent;
  });
  return title;
}

const key = new PluginKey("tableOfContents");

/** Meta einer Transaktion, die das Verzeichnis neu aufbauen lässt (z. B. nach geänderter Nummerierung der Überschriften) */
const REFRESH = "tableOfContentsRefresh";

/** Das markierte Verzeichnis, sonst das Inhaltsverzeichnis (für die Einstellungen im Reiter) */
function activeToc(state: EditorState): { node: PMNode; pos: number } | null {
  const { selection } = state;
  if (selection instanceof NodeSelection && selection.node.type.name === "tableOfContents") return { node: selection.node, pos: selection.from };
  return findToc(state.doc);
}

/** Die Einstellungen des Verzeichnisses im Dokument (ohne Verzeichnis: die Vorgaben) */
export const currentToc = (state: EditorState): TocOptions => tocOptions(activeToc(state)?.node.attrs);

/** Wie das markierte Verzeichnis heißt, für seinen Reiter: "Inhaltsverzeichnis", "Abbildungsverzeichnis", "Tabellenverzeichnis" */
export function currentTocName(state: EditorState): string {
  const found = activeToc(state);
  return found && tocKind(found.node.attrs) === "captions" ? captionListTitle(tocCaptionLabel(found.node.attrs)) : "Inhaltsverzeichnis";
}

/** Die Art des markierten Verzeichnisses (Reiter "Inhaltsverzeichnis": Ebenen gibt es nur bei Überschriften) */
export const currentTocKind = (state: EditorState): TocKind => tocKind(activeToc(state)?.node.attrs);

/**
 * Trägt die Seitenzahlen in die Einträge ein: `pageAt` liefert die Seite (die erste ist 1), auf der die Stelle im Dokument
 * steht. Ändert nichts, wenn sie stimmen.
 */
export function syncTocPages(view: EditorView, pageAt: (pos: number) => number | null): void {
  const tr = view.state.tr;
  let changed = false;
  for (const found of findTocs(view.state.doc)) {
    const where = new Map(
      (tocKind(found.node.attrs) === "captions" ? sourcesFor(view.state.doc, DEFAULT_STYLES, found.node.attrs) : collectHeadings(view.state.doc, DEFAULT_STYLES)).map((s) => [s.index, s.pos] as const),
    );
    found.node.forEach((child, offset) => {
      if (child.type.name !== "tocEntry") return;
      const level = child.attrs.level as number;
      const pos = where.get(child.attrs.index as number);
      const page = level === 0 || pos === undefined ? null : pageAt(pos);
      if (page !== (child.attrs.page ?? null)) {
        tr.setNodeMarkup(found.pos + 1 + offset, undefined, { ...child.attrs, page });
        changed = true;
      }
    });
  }
  if (changed) view.dispatch(tr.setMeta("addToHistory", false).setMeta(key, true));
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tableOfContents: {
      /** Fügt das Inhaltsverzeichnis hinter dem aktuellen Absatz ein (an Stelle eines leeren Absatzes); es gibt höchstens eins */
      insertTableOfContents: () => ReturnType;
      /** Fügt das Verzeichnis der Beschriftungen ("Abbildungsverzeichnis") ein; es gibt je Bezeichnung höchstens eins */
      insertCaptionList: (label?: string) => ReturnType;
      /** Entfernt das Inhaltsverzeichnis */
      removeTableOfContents: () => ReturnType;
      /** Entfernt das Verzeichnis der Beschriftungen dieser Bezeichnung */
      removeCaptionList: (label?: string) => ReturnType;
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
  renderHTML: ({ node, HTMLAttributes }) => ["p", mergeAttributes(HTMLAttributes, { class: "toc-title", ...(node.content.size === 0 ? { "data-empty": "" } : {}) }), 0],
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
      // Was das Verzeichnis sammelt: Überschriften (Inhaltsverzeichnis) oder Beschriftungen einer Bezeichnung (Abbildungsverzeichnis)
      kind: { default: "headings", renderHTML: (a) => ({ "data-kind": tocKind(a) }) },
      label: { default: "Abbildung", renderHTML: (a) => ({ "data-label": tocCaptionLabel(a) }) },
    };
  },
  parseHTML: () => [{ tag: "div.toc" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { class: "toc", contenteditable: "false" }), 0],

  addCommands() {
    /** Setzt ein Verzeichnis hinter den aktuellen Block (an Stelle eines leeren Absatzes) */
    const place = (state: EditorState, tr: Transaction, node: PMNode) => {
      const { $from } = state.selection;
      let from = $from.pos;
      let to = $from.pos;
      if ($from.depth >= 1) {
        const top = $from.node(1);
        // Ein leerer Absatz wird zum Verzeichnis; sonst steht es dahinter
        from = top.type.name === "paragraph" && top.content.size === 0 ? $from.before(1) : $from.after(1);
        to = $from.after(1);
      }
      return tr.replaceWith(from, to, node).scrollIntoView();
    };
    return {
      insertTableOfContents:
        () =>
        ({ state, tr, dispatch }) => {
          if (hasToc(state)) return false;
          const node = buildToc(state.schema, headingsIn(state.doc, this.options.getStyles(), DEFAULT_TOC.levels), []);
          dispatch?.(place(state, tr, node));
          return true;
        },
      insertCaptionList:
        (label = "Abbildung") =>
        ({ state, tr, dispatch }) => {
          if (hasCaptionList(state, label)) return false;
          const attrs = { kind: "captions", label, levels: 1 };
          const node = buildToc(state.schema, sourcesFor(state.doc, this.options.getStyles(), attrs), [], attrs);
          dispatch?.(place(state, tr, node));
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
          const found = activeToc(state);
          if (!found) return false;
          const attrs = { ...found.node.attrs, ...tocOptions({ ...found.node.attrs, ...change }) };
          const headings = sourcesFor(state.doc, this.options.getStyles(), attrs);
          // Seitenzahlen, die schon bekannt sind, bleiben; die übrigen trägt die Umbruchrechnung nach
          const known = new Map(entriesOf(found.node).map((e) => [e.index, e.page]));
          const next = buildToc(state.schema, headings, headings.map((h) => known.get(h.index)), attrs, titleText(found.node));
          tr.replaceWith(found.pos, found.pos + found.node.nodeSize, next);
          tr.setSelection(NodeSelection.create(tr.doc, found.pos));
          dispatch?.(tr);
          return true;
        },
      removeTableOfContents:
        () =>
        ({ state, tr, dispatch }) => {
          // Ist ein Verzeichnis markiert, ist es dieses (auch ein Abbildungsverzeichnis); sonst das Inhaltsverzeichnis
          const found = activeToc(state);
          if (!found) return false;
          dispatch?.(tr.delete(found.pos, found.pos + found.node.nodeSize));
          return true;
        },
      removeCaptionList:
        (label = "Abbildung") =>
        ({ state, tr, dispatch }) => {
          const found = findToc(state.doc, "captions", label);
          if (!found) return false;
          dispatch?.(tr.delete(found.pos, found.pos + found.node.nodeSize));
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [tocPlugin(this.options)];
  },
});

/** Hält die Einträge aktuell, wenn sich Überschriften oder Beschriftungen ändern, und führt Strg+Klick auf einen Eintrag aus */
export function tocPlugin(options: { getStyles: () => DocStyles }): Plugin {
  return (
      new Plugin({
        key,
        appendTransaction(transactions, _old, state) {
          // Ein Klick oder die Pfeiltasten setzen keine Schreibmarke hinein, sondern markieren das Verzeichnis. Nur auf eine
          // Auswahl hin, nicht beim Öffnen eines Dokuments, das mit dem Verzeichnis beginnt.
          if (transactions.some((t) => t.selectionSet) && !transactions.some((t) => t.docChanged)) {
            const whole = selectWholeToc(state);
            if (whole) return whole;
          }
          if (!transactions.some((t) => t.docChanged || t.getMeta(REFRESH)) || transactions.every((t) => t.getMeta(key))) return null;
          let rebuilt: Transaction | null = null;
          // Von hinten nach vorn, damit die Stellen der übrigen Verzeichnisse beim Ersetzen gültig bleiben
          for (const found of findTocs(state.doc).reverse()) {
            const headings = sourcesFor(state.doc, options.getStyles(), found.node.attrs);
            const current = entriesOf(found.node);
            const same = headings.length
              ? headings.length === current.length &&
                headings.every((h, i) => h.text === current[i].text && h.level === current[i].level && h.label === current[i].label && h.index === current[i].index)
              : current.length === 1 && current[0].level === 0;
            if (same) continue;
            // Seitenzahlen bleiben, solange es dieselbe Zahl an Einträgen ist; die Umbruchrechnung gleicht sie danach ab
            const pages = current.map((c) => c.page);
            const next = buildToc(state.schema, headings, headings.length === current.length ? pages : [], found.node.attrs, titleText(found.node));
            rebuilt ??= state.tr;
            rebuilt.replaceWith(found.pos, found.pos + found.node.nodeSize, next);
            // War das Verzeichnis markiert, bleibt es das (sonst verschwände sein Reiter beim Aktualisieren)
            if (state.selection instanceof NodeSelection && state.selection.from === found.pos) rebuilt.setSelection(NodeSelection.create(rebuilt.doc, found.pos));
          }
          return rebuilt ? rebuilt.setMeta("addToHistory", false).setMeta(key, true) : null;
        },
        props: {
          // Tippen bei markiertem Verzeichnis würde es durch den einen Buchstaben ersetzen: es bleibt stehen (Entf löscht es)
          handleTextInput: (view) => isTocSelected(view.state),
          // Strg+Klick (in Word ebenso) springt zur Überschrift bzw. Beschriftung
          handleClick(view, _pos, event) {
            const entry = (event.target as HTMLElement | null)?.closest<HTMLElement>(".toc-entry");
            if (!entry || !(event.ctrlKey || event.metaKey)) return false;
            const block = entry.closest<HTMLElement>(".toc");
            const attrs = { kind: block?.dataset.kind, label: block?.dataset.label };
            const index = Number(entry.dataset.index);
            const target = sourcesFor(view.state.doc, options.getStyles(), attrs).find((s) => s.index === index) ?? collectHeadings(view.state.doc, options.getStyles())[index];
            if (!target) return false;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, target.pos + 1)).scrollIntoView());
            view.focus();
            return true;
          },
        },
      })
  );
}
