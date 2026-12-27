import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { paginate, type PageBreak, type PageGeometry } from "../pagination/layout";
import { createMeasureCache, measureBlocks } from "../pagination/measure";
import { syncTocPages } from "./TableOfContents";
import { REVEAL_PAGE } from "./PageBreak";
import { followCaret, holdHeight, revealPage } from "../scroll";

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

function toDecorations(doc: PMNode, breaks: PageBreak[]): DecorationSet {
  return DecorationSet.create(
    doc,
    breaks.map((b) => {
      // Mit der Höhe im Schlüssel baut ProseMirror den Platzhalter neu, wenn sich die Höhe ändert
      const key = `pgbrk-${b.mode}-${b.pos}-${Math.round(b.height * 100)}`;
      if (b.mode === "margin") {
        const node = doc.nodeAt(b.pos);
        return Decoration.node(b.pos, b.pos + (node?.nodeSize ?? 1), { class: "pgbrk-mt", style: `margin-top: ${b.height}px` }, { height: b.height, mode: b.mode });
      }
      const make = b.mode === "row" ? rowBreakDom : breakDom;
      return Decoration.widget(b.pos, () => make(b.height), { side: b.side, key, height: b.height, mode: b.mode, ignoreSelection: true });
    }),
  );
}

function currentBreaks(state: EditorState): { pos: number; height: number }[] {
  const deco = paginationKey.getState(state)?.deco;
  if (!deco) return [];
  return deco.find().map((d) => ({ pos: d.from, height: (d.spec as { height: number }).height }));
}

function sameBreaks(a: { pos: number; height: number }[], b: PageBreak[]): boolean {
  return a.length === b.length && a.every((x, i) => x.pos === b[i].pos && Math.abs(x.height - b[i].height) < 0.25);
}

export const Pagination = Extension.create<PaginationOptions>({
  name: "pagination",

  addOptions() {
    return {
      getGeometry: () => ({ pageHeight: 1123, gap: 24, marginTop: 96, marginBottom: 96 }),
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
      try {
        blocks = measureBlocks(view, cache);
      } finally {
        if (scaled) scaled.style.transform = zoomTransform;
        wrap.classList.remove("measuring");
      }
      const t1 = performance.now();

      const result = paginate(blocks, options.getGeometry());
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
      if (sameBreaks(currentBreaks(view.state), breaks)) return false;
      view.dispatch(view.state.tr.setMeta(paginationKey, { breaks }).setMeta("addToHistory", false));
      return true;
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
          init: () => ({ deco: DecorationSet.empty, tick: 0 }),
          apply(tr, value, oldState) {
            if (tr.getMeta(REVEAL_PAGE)) reveal = true;
            if (tr.scrolledIntoView) shrunk = tr.docChanged && tr.doc.content.size < oldState.doc.content.size;
            const meta = tr.getMeta(paginationKey) as { breaks?: PageBreak[]; refresh?: boolean } | undefined;
            if (meta?.breaks) return { ...value, deco: toDecorations(tr.doc, meta.breaks) };
            if (meta?.refresh) return { ...value, tick: value.tick + 1 };
            // Bis zur nächsten Rechnung wandern die Platzhalter mit dem Text mit
            if (tr.docChanged) return { ...value, deco: value.deco.map(tr.mapping, tr.doc) };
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
            schedule();
          };
          document.fonts?.addEventListener("loadingdone", onFonts);
          void document.fonts?.ready.then(onFonts);
          schedule();

          return {
            update(v, prev) {
              const tick = paginationKey.getState(v.state)?.tick;
              const refresh = tick !== paginationKey.getState(prev)?.tick;
              if (refresh) cache = createMeasureCache();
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
