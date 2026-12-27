import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { isBookmarkName } from "../links";

/**
 * Lesezeichen wie in Word: Ein Absatz oder eine Überschrift trägt Namen (`bookmarks`), auf die Verweise im Text zeigen
 * (ein Link mit der Adresse "#Name"; in Word `w:hyperlink w:anchor` bzw. ein Querverweis). Strg+Klick auf einen solchen Link
 * springt zum Absatz. Entstehen können die Namen beim Öffnen einer Word-Datei; sie gehen beim Speichern wieder mit.
 */

/** Die gültigen Namen aus einem gespeicherten Wert; null, wenn es keine gibt */
export function cleanBookmarks(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const names = [...new Set(value.filter(isBookmarkName))];
  return names.length ? names : null;
}

/** Die Stelle (vor dem Absatz) des Lesezeichens mit diesem Namen */
export function findBookmark(doc: PMNode, name: string): number | null {
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.isTextblock) {
      if (cleanBookmarks(node.attrs.bookmarks)?.includes(name)) found = pos;
      return false;
    }
    return true;
  });
  return found;
}

/** Setzt die Schreibmarke an den Anfang des Absatzes mit diesem Lesezeichen; false, wenn es keins mit dem Namen gibt */
export function goToBookmark(view: EditorView, name: string): boolean {
  const pos = findBookmark(view.state.doc, name);
  if (pos === null) return false;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1)).scrollIntoView());
  view.focus();
  return true;
}

export const Bookmarks = Extension.create({
  name: "bookmarks",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          bookmarks: {
            default: null,
            // Beim Teilen eines Absatzes (Enter) bleibt das Lesezeichen beim ersten Teil
            keepOnSplit: false,
            parseHTML: (el) => cleanBookmarks((el.getAttribute("data-bookmarks") ?? "").split(" ").filter(Boolean)),
            renderHTML: (attrs) => {
              const names = cleanBookmarks(attrs.bookmarks);
              return names ? { "data-bookmarks": names.join(" ") } : {};
            },
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          // Strg+Klick (in Word ebenso) auf einen Verweis im Dokument springt zum Lesezeichen
          handleClick(view, _pos, event) {
            const link = (event.target as HTMLElement | null)?.closest?.("a[href^='#']");
            if (!link || !(event.ctrlKey || event.metaKey)) return false;
            return goToBookmark(view, (link.getAttribute("href") ?? "").slice(1));
          },
        },
      }),
    ];
  },
});
