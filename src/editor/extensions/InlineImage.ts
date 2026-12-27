import { Node } from "@tiptap/core";

/**
 * Ein Bild in der Zeile, für Kopf- und Fußzeile (meist ein Logo). Im Text stehen Bilder in einem eigenen Absatz
 * (Images.ts). Das Schema des Textes kennt diesen Knoten nur, um Kopf- und Fußzeile darzustellen.
 */
export const InlineImage = Node.create<{ pasteable: boolean }>({
  name: "inlineImage",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { pasteable: false };
  },

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      width: { default: null, parseHTML: (el) => Number(el.getAttribute("width")) || (el as HTMLImageElement).naturalWidth || 100 },
      height: { default: null, parseHTML: (el) => Number(el.getAttribute("height")) || (el as HTMLImageElement).naturalHeight || 100 },
    };
  },

  parseHTML() {
    // Nur eingebettete Bilder: Eine Adresse aus dem Netz ließe sich nicht speichern
    return this.options.pasteable ? [{ tag: 'img[src^="data:image/"]' }] : [];
  },

  renderHTML({ node }) {
    const { src, alt, width, height } = node.attrs;
    return ["img", { src, alt, width, height, class: "hf-img", style: `width: ${width}px; height: ${height}px` }];
  },
});

/** Größe eines Logos beim Einfügen: höchstens so hoch und so breit, das Seitenverhältnis bleibt */
export function fitLogo(width: number, height: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.round(width * scale * 100) / 100, height: Math.round(height * scale * 100) / 100 };
}
