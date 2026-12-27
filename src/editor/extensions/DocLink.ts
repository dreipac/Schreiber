import { Link } from "@tiptap/extension-link";
import { mergeAttributes } from "@tiptap/core";
import { autolinks, isBookmarkLink, isDocLink } from "../links";

/**
 * Hyperlinks wie in Word: blau und unterstrichen, ein Klick setzt die Schreibmarke, Strg+Klick folgt ihnen (siehe
 * App.tsx; ein Verweis auf eine Stelle im Dokument, "#Name", springt dorthin, siehe Bookmarks.ts). Weiterschreiben hinter
 * einem Link verlängert ihn nicht.
 */
export const DocLink = Link.extend({
  inclusive: () => false,

  renderHTML({ HTMLAttributes }) {
    const href = HTMLAttributes.href;
    if (!isDocLink(href)) return ["a", mergeAttributes(HTMLAttributes, { href: "" }), 0];
    return ["a", mergeAttributes(HTMLAttributes, { title: isBookmarkLink(href) ? "Strg+Klick: zur Textstelle" : `${href}\nStrg+Klick zum Öffnen` }), 0];
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: "https",
  HTMLAttributes: { target: null, rel: null, class: null },
  // Beim Tippen fragt TipTap mit dem Wort selbst ("www.…"), das erst danach sein "https://" bekommt
  isAllowedUri: (url) => isDocLink(url) || autolinks(url),
  shouldAutoLink: (url) => autolinks(url),
});
