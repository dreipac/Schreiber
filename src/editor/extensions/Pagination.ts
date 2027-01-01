import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { paginate, type EndPage, type NoteBox, type PageBreak, type PageGeometry, type PageNote } from "../pagination/layout";
import { collectFootnotes } from "./Footnote";
import { DEFAULT_NOTES, noteLabels, type NoteSettings } from "../notes";
import { noteMeasurer, type NoteCache } from "../footnotes";
import { createMeasureCache, measureBlocks } from "../pagination/measure";
import { syncTocPages } from "./TableOfContents";
import { REVEAL_PAGE } from "./PageBreak";
import { followCaret, holdHeight, revealPage } from "../scroll";
import { layoutTabs } from "./TabStops";

/**
 * Seiten mit echten Umbrüchen im Editor.
 *
 * Der Editor ist ein einziger fortlaufender Text. Damit er wie Seiten aussieht, wird an jeder Stelle, an der eine neue
 * Seite beginnt, ein unsichtbarer Platzhalter in die Zeile davor gesetzt. Er ist ein leeres Inline-Element ohne Breite,
 * das oben an der Zeile ausgerichtet ist (`vertical-align: top`) und die Höhe der Zeile so weit vergrößert, dass der
 * Text danach genau am oberen Rand der nächsten Seite beginnt (Rand unten, Lücke, Rand oben liegen im Platzhalter).
 * Weil der Platzhalter in der Zeile steht und nicht zwischen Absätzen, brechen Absätze mitten im Absatz um wie in Word,
 * und Blocksatz bleibt auch in der letzten Zeile vor dem Umbruch erhalten.
 *
 * Ablauf (siehe `layout()`):
 *  1. Platzhalter auf Höhe 0 setzen (Klasse `measuring`), damit der Text in natürlichen Koordinaten liegt,
 *  2. Zeilen messen (measure.ts),
 *  3. Umbrüche berechnen (layout.ts),
 *  4. Platzhalter als Decorations setzen.
 * Weil die Messung nie vom Ergebnis der letzten Rechnung abhängt, gibt es keine Rückkopplung.
 */

export interface PaginationOptions {
  /** Maße der Seite in px; wird bei jeder Rechnung neu gelesen */
  getGeometry: () => PageGeometry;
  /** Wie Fuß- und Endnoten gezählt werden; wird bei jeder Rechnung neu gelesen */
  getNoteSettings: () => NoteSettings;
  /** Abstand der Standardtabstopps in Twips; wird bei jeder Rechnung neu gelesen */
  getDefaultTab: () => number;
  /** Wird nach jeder Rechnung mit der Seitenzahl aufgerufen */
  onLayout: (info: { pages: number }) => void;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pagination: {
      /** Rechnet die Seiten neu, z. B. nach einer Änderung der Seitenränder oder wenn Schriften nachgeladen wurden */
      refreshPagination: () => ReturnType;
    };
  }
}

interface PaginationState {
  deco: DecorationSet;
  /** Zählt hoch, wenn eine neue Rechnung verlangt wird, ohne dass sich der Text ändert */
  tick: number;
  /** Die Fußnoten am Fuß jeder Seite (FootnoteLayer.tsx) */
  notes: PageNote[][];
  /** Höhe ihres Trennstrichs in px */
  separator: number;
  /** Die Endnoten hinter dem Text, je Seite */
  endnotes: (EndPage | undefined)[];
  /** Wo der Text jeder Seite beginnt (Seitenübersicht) */
  starts: number[];
  /** Was bei jeder Fuß- und Endnote steht, nach Kennung */
  labels: Record<string, string>;
}

/** Die Nummern im Text bekommen ihre Beschriftung als Verzierung (siehe Footnote.ts) */
function labelDecorations(doc: PMNode, labels: Record<string, string>): Decoration[] {
  return collectFootnotes(doc).map(({ node, pos }) => {
    const label = labels[node.attrs.fid as string] ?? String(node.attrs.n);
    return Decoration.node(pos, pos + node.nodeSize, {}, { noteLabel: label });
  });
}

export const paginationKey = new PluginKey<PaginationState>("pagination");

/** Obergrenze für aufeinanderfolgende Neuberechnungen nach einer Änderung (reicht in der Praxis für 1 bis 2) */
const MAX_RERUNS = 4;

/** Eine leere Zeile zwischen zwei Tabellenzeilen. Aufbau und Stile: siehe `.pgbrk-row` in editor.css */
function rowBreakDom(height: number): HTMLElement {
  const tr = document.createElement("tr");
  tr.className = "pgbrk-row";
  tr.setAttribute("aria-hidden", "true");
  const td = document.createElement("td");
  td.colSpan = 1000;
  td.style.setProperty("--h", `${height}px`);
  tr.appendChild(td);
  return tr;
}

/** Der Platzhalter. Aufbau und Stile: siehe `.pgbrk` in editor.css */
function breakDom(height: number): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "pgbrk";
  wrap.setAttribute("aria-hidden", "true");
  const gap = document.createElement("i");
  gap.style.setProperty("--h", `${height}px`);
  wrap.appendChild(gap);
  return wrap;
}

/**
 * Wo der Platzhalter steht. Ein Umbruch mitten im Absatz liegt hinter einem Leerzeichen (dem Wortabstand am Zeilenende).
 * Steht der Platzhalter hinter diesem Leerzeichen, ist es kein Leerzeichen am Zeilenende mehr, das überstehen darf, sondern
 * zählt zur Zeilenbreite; die Zeile davor bricht dann ein Wort früher um und die Rechnung stimmt nicht mehr. Deshalb steht
 * der Platzhalter vor den Leerzeichen am Ende der Zeile.
 */
function anchorPos(doc: PMNode, b: PageBreak): number {
  if (b.mode !== "inline" || b.side !== -1) return b.pos;
  const start = doc.resolve(b.pos).start();
  let pos = b.pos;
  while (pos > start && doc.textBetween(pos - 1, pos) === " ") pos--;
  return pos;
}

function toDecorations(doc: PMNode, breaks: PageBreak[], labels: Record<string, string>): DecorationSet {
  return DecorationSet.create(doc, [
    ...labelDecorations(doc, labels),
    ...breaks.map((b) => {
      // Mit der Höhe im Schlüssel baut ProseMirror den Platzhalter neu, wenn sich die Höhe ändert
      const key = `pgbrk-${b.mode}-${b.pos}-${Math.round(b.height * 100)}`;
      if (b.mode === "margin") {
        const node = doc.nodeAt(b.pos);
        return Decoration.node(b.pos, b.pos + (node?.nodeSize ?? 1), { class: "pgbrk-mt", style: `margin-top: ${b.height}px` }, { height: b.height, mode: b.mode });
      }
      const make = b.mode === "row" ? rowBreakDom : breakDom;
      return Decoration.widget(b.pos, () => make(b.height), { side: b.side, key, height: b.height, mode: b.mode, ignoreSelection: true });
    }),
  ]);
}

function currentBreaks(state: EditorState): { pos: number; height: number }[] {
  const deco = paginationKey.getState(state)?.deco;
  if (!deco) return [];
  // Nur die Platzhalter; die Beschriftungen der Fußnoten haben keine Höhe
  return deco
    .find(undefined, undefined, (spec) => (spec as { height?: number }).height !== undefined)
    .map((d) => ({ pos: d.from, height: (d.spec as { height: number }).height }));
}

function sameBreaks(a: { pos: number; height: number }[], b: PageBreak[]): boolean {
  return a.length === b.length && a.every((x, i) => x.pos === b[i].pos && Math.abs(x.height - b[i].height) < 0.25);
}

export const Pagination = Extension.create<PaginationOptions>({
  name: "pagination",

  addOptions() {
    return {
      getGeometry: () => ({ pageHeight: 1123, gap: 24, marginTop: 96, marginBottom: 96 }),
      getNoteSettings: () => DEFAULT_NOTES,
      getDefaultTab: () => 720,
      onLayout: () => undefined,
    };
  },

  addCommands() {
    return {
      refreshPagination:
        () =>
        ({ tr, dispatch }) => {
          dispatch?.(tr.setMeta(paginationKey, { refresh: true }).setMeta("addToHistory", false));
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;

    /** Gemessene Zeilen unveränderter Absätze; neu bei anderer Seite, anderen Formatvorlagen oder Schriften */
    let cache = createMeasureCache();
    let noteCache: NoteCache = new WeakMap();

    /** Rechnet die Umbrüche und setzt sie. Gibt zurück, ob sich etwas geändert hat. */
    const layout = (view: EditorView): boolean => {
      // Während der Eingabe per Eingabemethode (IME) darf der Text nicht unter den Fingern umgebaut werden
      if (view.isDestroyed || view.composing) return false;
      const wrap = view.dom.closest<HTMLElement>(".pages-wrap") ?? view.dom.parentElement;
      if (!wrap) return false;

      const t0 = performance.now();
      wrap.classList.add("measuring");
      // Gemessen wird im Layout ohne Zoom: Die Umbrüche hängen nicht von der Ansicht ab
      const scaled = wrap.closest<HTMLElement>(".zoom-scale");
      const zoomTransform = scaled?.style.transform ?? "";
      if (scaled) scaled.style.transform = "none";
      let blocks;
      let separator = 0;
      let textEnd: number | undefined;
      const ends: NoteBox[] = [];
      const notes = noteMeasurer(wrap, view.state.schema, noteCache);
      const found = collectFootnotes(view.state.doc);
      const settings = options.getNoteSettings();
      const list = found.map((f) => ({ fid: f.node.attrs.fid as string, end: f.node.attrs.end === true }));
      // Gemessen wird mit den Beschriftungen der letzten Rechnung; beginnt die Zählung je Seite neu, stehen die Seiten der
      // Nummern erst nach dem Umbruch fest
      const known = paginationKey.getState(view.state)?.labels ?? {};
      const expected = { ...noteLabels(list, settings), ...(settings.foot.restartEachPage ? known : {}) };
      try {
        // Zuerst die Tabulatoren: Wo sie enden, bestimmt, wie der Text umbricht
        layoutTabs(view, options.getDefaultTab());
        blocks = measureBlocks(view, cache, (node) => notes.lines(node, expected[node.attrs.fid as string] ?? String(node.attrs.n)));
        for (const { node } of found) {
          if (node.attrs.end) ends.push({ id: node.attrs.fid as string, lines: notes.lines(node, expected[node.attrs.fid as string] ?? String(node.attrs.n)) });
        }
        if (found.length) separator = notes.separator();
        const last = view.dom.lastElementChild;
        if (ends.length && last) textEnd = last.getBoundingClientRect().bottom + parseFloat(getComputedStyle(last).marginBottom) - view.dom.getBoundingClientRect().top;
      } finally {
        notes.done();
        if (scaled) scaled.style.transform = zoomTransform;
        wrap.classList.remove("measuring");
      }
      const t1 = performance.now();

      const result = paginate(blocks, { ...options.getGeometry(), noteSeparator: separator, textEnd }, ends);
      const labels = noteLabels(list, settings, result.notePages);
      // Zum Prüfen der Geschwindigkeit im Entwicklungsmodus: window.__layoutMs
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__layoutMs = { measure: t1 - t0, paginate: performance.now() - t1 };
      options.onLayout({ pages: result.pages });

      // Die Seitenzahlen in Inhalts- und Abbildungsverzeichnis: die Seite, auf der die Überschrift bzw. Beschriftung steht (die
      // erste Seite ist 1). Maßgeblich ist der letzte Block, der vor der Stelle beginnt; eine Beschriftung in einer Tabelle
      // zählt so mit der Seite der Tabellenzeile oder, wo es keine gibt, der Tabelle.
      const starts: { start: number; page: number }[] = [];
      blocks.forEach((b, i) => {
        if (b.start !== undefined) starts.push({ start: b.start, page: result.blockPages[i] + 1 });
      });
      syncTocPages(view, (pos) => {
        let page: number | null = null;
        for (const s of starts) {
          if (s.start > pos) break;
          page = s.page;
        }
        return page;
      });

      const breaks = result.breaks.map((b) => ({ ...b, pos: anchorPos(view.state.doc, b) }));
      const before = paginationKey.getState(view.state);
      const same = sameBreaks(currentBreaks(view.state), breaks);
      const sameLabels = JSON.stringify(before?.labels ?? {}) === JSON.stringify(labels);
      if (same && sameLabels && before?.separator === separator && JSON.stringify([before.notes, before.endnotes, before.starts]) === JSON.stringify([result.notes, result.endnotes, result.starts])) return false;
      view.dispatch(view.state.tr.setMeta(paginationKey, { breaks, notes: result.notes, endnotes: result.endnotes, starts: result.starts, separator, labels }).setMeta("addToHistory", false));
      // Andere Beschriftungen sind anders breit: noch einmal rechnen
      return !same || !sameLabels;
    };

    /** Ein Seitenumbruch wurde eingefügt: nach dem Umbrechen zur neuen Seite rollen */
    let reveal = false;
    /** Die letzte Änderung hat Text entfernt und will die Schreibmarke zeigen */
    let shrunk = false;
    /** Nach dem Umbrechen der Schreibmarke weich nachrollen */
    let follow = false;

    return [
      new Plugin<PaginationState>({
        key: paginationKey,

        state: {
          init: () => ({ deco: DecorationSet.empty, tick: 0, notes: [], separator: 0, endnotes: [], starts: [0], labels: {} }),
          apply(tr, value, oldState) {
            if (tr.getMeta(REVEAL_PAGE)) reveal = true;
            if (tr.scrolledIntoView) shrunk = tr.docChanged && tr.doc.content.size < oldState.doc.content.size;
            const meta = tr.getMeta(paginationKey) as ({ breaks?: PageBreak[]; refresh?: boolean } & Partial<Omit<PaginationState, "deco" | "tick">>) | undefined;
            if (meta?.breaks) {
              const labels = meta.labels ?? {};
              return { ...value, deco: toDecorations(tr.doc, meta.breaks, labels), notes: meta.notes ?? [], endnotes: meta.endnotes ?? [], starts: meta.starts ?? [0], separator: meta.separator ?? 0, labels };
            }
            if (meta?.refresh) return { ...value, tick: value.tick + 1 };
            // Bis zur nächsten Rechnung wandern die Platzhalter mit dem Text mit. Die Beschriftungen der Fußnoten werden neu
            // angehängt: Wird in einer geschrieben, ersetzt das ihren Knoten, und die Verzierung ginge verloren
            if (tr.docChanged) {
              const moved = value.deco.map(tr.mapping, tr.doc);
              const old = moved.find(undefined, undefined, (spec) => (spec as { noteLabel?: string }).noteLabel !== undefined);
              return { ...value, deco: moved.remove(old).add(tr.doc, labelDecorations(tr.doc, value.labels)), starts: value.starts.map((pos) => tr.mapping.map(pos)) };
            }
            return value;
          },
        },

        props: {
          decorations: (state) => paginationKey.getState(state)?.deco,
          // Beim Seitenumbruch und beim Löschen rollt der Editor nicht sprunghaft mit, sondern weich, sobald die Seiten
          // stehen (siehe scroll.ts)
          handleScrollToSelection: (view) => {
            if (reveal) return true;
            if (!shrunk) return false;
            shrunk = false;
            follow = true;
            holdHeight(view);
            return true;
          },
        },

        view(view) {
          let frame = 0;
          /** Wie oft in Folge neu gerechnet wurde, weil die letzte Rechnung etwas geändert hat */
          let reruns = 0;
          const schedule = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
              frame = 0;
              // Neue Platzhalter können die Zeilenaufteilung leicht ändern (ein Platzhalter mitten in einem Wort bietet
              // dort eine Umbruchstelle an). Deshalb wird so lange neu gerechnet, bis sich nichts mehr ändert.
              if (layout(view) && reruns++ < MAX_RERUNS) return schedule();
              if (reveal || follow) {
                const scroll = reveal ? revealPage : followCaret;
                reveal = follow = false;
                // Ein Frame später stehen auch die neuen Seiten (React zeichnet sie nach dem Umbruch)
                requestAnimationFrame(() => requestAnimationFrame(() => !view.isDestroyed && scroll(view)));
              }
            });
          };

          // Neue Schriften ändern die Zeilenbreiten
          const onFonts = () => {
            cache = createMeasureCache();
            noteCache = new WeakMap();
            schedule();
          };
          document.fonts?.addEventListener("loadingdone", onFonts);
          void document.fonts?.ready.then(onFonts);
          schedule();

          return {
            update(v, prev) {
              const tick = paginationKey.getState(v.state)?.tick;
              const refresh = tick !== paginationKey.getState(prev)?.tick;
              if (refresh) {
                cache = createMeasureCache();
                noteCache = new WeakMap();
              }
              if (v.state.doc !== prev.doc || refresh) {
                reruns = 0;
                schedule();
              }
            },
            destroy() {
              cancelAnimationFrame(frame);
              document.fonts?.removeEventListener("loadingdone", onFonts);
            },
          };
        },
      }),
    ];
  },
});
