import { Link } from "@tiptap/extension-link";
import { mergeAttributes } from "@tiptap/core";
import { autolinks, isSafeLink } from "../links";

/**
 * Hyperlinks wie in Word: blau und unterstrichen, ein Klick setzt die Schreibmarke, Strg+Klick folgt ihnen (siehe
 * App.tsx). Weiterschreiben hinter einem Link verlängert ihn nicht.
 */
export const DocLink = Link.extend({
  inclusive: () => false,

  renderHTML({ HTMLAttributes }) {
    const href = HTMLAttributes.href;
    if (!isSafeLink(href)) return ["a", mergeAttributes(HTMLAttributes, { href: "" }), 0];
    return ["a", mergeAttributes(HTMLAttributes, { title: `${href}\nStrg+Klick zum Öffnen` }), 0];
  },
}).configure({
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: "https",
  HTMLAttributes: { target: null, rel: null, class: null },
  // Beim Tippen fragt TipTap mit dem Wort selbst ("www.…"), das erst danach sein "https://" bekommt
  isAllowedUri: (url) => isSafeLink(url) || autolinks(url),
  shouldAutoLink: (url) => autolinks(url),
});
