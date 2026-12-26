import { Extension } from "@tiptap/core";
import { DEFAULT_FONT, MAX_SIZE_PT, MIN_SIZE_PT, clampSize, findFont, fontCss, spaceShrinkEm } from "../fonts";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textFormat: {
      /** Setzt die Schrift (ein Name aus DOC_FONTS) für die Auswahl oder die Schreibstelle */
      setDocFont: (name: string) => ReturnType;
      /** Setzt die Schriftgröße in Punkt */
      setDocFontSize: (pt: number) => ReturnType;
    };
  }
}

/**
 * Schriftart und Schriftgröße als Eigenschaften der Textformatierung (`textStyle`).
 *
 * Gespeichert werden Word-Namen und Punkt: `{ fontFamily: "Arial", fontSize: 12 }`. Das Dokument kennt nur die
 * Schriften aus fonts.ts. Beim Anzeigen kommt die Zeilenhöhe der Schrift dazu (`--lhf`), damit Zeilen wie in Word
 * umbrechen (siehe editor.css).
 */
export const TextFormat = Extension.create({
  name: "textFormat",

  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el) => findFont((el as HTMLElement).style.fontFamily)?.name ?? null,
            renderHTML: (attrs) => {
              const font = findFont(attrs.fontFamily);
              return font ? { style: `font-family: ${fontCss(font)}; --lhf: ${font.lineFactor}; --shrink: ${spaceShrinkEm(font)}` } : {};
            },
          },
          fontSize: {
            default: null,
            parseHTML: (el) => {
              const raw = (el as HTMLElement).style.fontSize;
              const value = parseFloat(raw);
              if (!Number.isFinite(value)) return null;
              const pt = raw.endsWith("px") ? value * 0.75 : raw.endsWith("pt") ? value : NaN;
              return Number.isFinite(pt) && pt >= MIN_SIZE_PT && pt <= MAX_SIZE_PT ? clampSize(pt) : null;
            },
            renderHTML: (attrs) => (typeof attrs.fontSize === "number" ? { style: `font-size: ${attrs.fontSize}pt` } : {}),
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setDocFont:
        (name) =>
        ({ chain }) => {
          const font = findFont(name);
          if (!font) return false;
          // Die Standardschrift braucht keine Auszeichnung; sie gilt ohnehin
          return chain().setMark("textStyle", { fontFamily: font.name === DEFAULT_FONT ? null : font.name }).removeEmptyTextStyle().run();
        },
      setDocFontSize:
        (pt) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: clampSize(pt) }).run(),
    };
  },
});
