import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { findMatches, type Match, type SearchOptions } from "../search";

export interface SearchState {
  query: string;
  options: SearchOptions;
  matches: Match[];
  /** Die gewählte Fundstelle; -1, wenn es keine gibt */
  current: number;
  deco: DecorationSet;
}

export const searchKey = new PluginKey<SearchState>("search");

type Meta = { query: string; options: SearchOptions; from: number } | { current: number } | { from: number };

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    search: {
      /** Sucht und wählt die erste Fundstelle ab der Schreibmarke; eine leere Suche räumt auf */
      setSearch: (query: string, options: SearchOptions) => ReturnType;
      /** Zur nächsten (1) oder vorigen (-1) Fundstelle, am Ende wieder von vorn */
      searchStep: (direction: 1 | -1) => ReturnType;
      /** Ersetzt die gewählte Fundstelle und geht zur nächsten */
      replaceMatch: (text: string) => ReturnType;
      /** Ersetzt alle Fundstellen in einem Schritt (einmal Rückgängig nimmt alle zurück) */
      replaceAllMatches: (text: string) => ReturnType;
    };
  }
}

/** Die erste Fundstelle ab `from`, sonst die erste überhaupt */
function indexFrom(matches: Match[], from: number): number {
  if (!matches.length) return -1;
  const i = matches.findIndex((m) => m.from >= from);
  return i < 0 ? 0 : i;
}

function decorate(tr: Transaction, matches: Match[], current: number): DecorationSet {
  return DecorationSet.create(
    tr.doc,
    matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === current ? "search-hit search-current" : "search-hit" })),
  );
}

const EMPTY: SearchState = { query: "", options: { matchCase: false, wholeWord: false }, matches: [], current: -1, deco: DecorationSet.empty };

export const Search = Extension.create({
  name: "search",

  addCommands() {
    return {
      setSearch:
        (query, options) =>
        ({ tr, dispatch }) => {
          dispatch?.(tr.setMeta(searchKey, { query, options, from: tr.selection.from } satisfies Meta));
          return true;
        },
      searchStep:
        (direction) =>
        ({ state, tr, dispatch }) => {
          const search = searchKey.getState(state);
          if (!search?.matches.length) return false;
          dispatch?.(tr.setMeta(searchKey, { current: (search.current + direction + search.matches.length) % search.matches.length } satisfies Meta));
          return true;
        },
      replaceMatch:
        (text) =>
        ({ state, tr, dispatch }) => {
          const search = searchKey.getState(state);
          const match = search?.matches[search.current];
          if (!match) return false;
          // Weitergesucht wird hinter dem Ersetzten, sonst fände "a" → "aa" immer dieselbe Stelle
          dispatch?.(tr.insertText(text, match.from, match.to).setMeta(searchKey, { from: match.from + text.length } satisfies Meta));
          return true;
        },
      replaceAllMatches:
        (text) =>
        ({ state, tr, dispatch }) => {
          const search = searchKey.getState(state);
          if (!search?.matches.length) return false;
          // Von hinten, damit die Stellen davor gültig bleiben
          for (let i = search.matches.length - 1; i >= 0; i--) tr.insertText(text, search.matches[i].from, search.matches[i].to);
          dispatch?.(tr);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchKey,
        state: {
          init: () => EMPTY,
          apply(tr, value) {
            const meta = tr.getMeta(searchKey) as Meta | undefined;
            const query = meta && "query" in meta ? meta.query : value.query;
            const options = meta && "query" in meta ? meta.options : value.options;
            if (!query) return value.query ? EMPTY : value;
            if (meta && "current" in meta) return { ...value, current: meta.current, deco: decorate(tr, value.matches, meta.current) };
            if (!meta && !tr.docChanged) return value;
            const matches = findMatches(tr.doc, query, options);
            const before = value.matches[value.current];
            const from = meta && "from" in meta ? meta.from : before ? tr.mapping.map(before.from) : 0;
            const current = indexFrom(matches, from);
            return { query, options, matches, current, deco: decorate(tr, matches, current) };
          },
        },
        props: {
          decorations: (state) => searchKey.getState(state)?.deco,
        },
      }),
    ];
  },
});
