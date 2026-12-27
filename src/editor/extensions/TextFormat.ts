import { Extension } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { cleanColor, colorCss, pastedColor } from "../colors";
import { MAX_SIZE_PT, MIN_SIZE_PT, clampSize, findFont, fontCss, spaceShrinkEm } from "../fonts";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textFormat: {
      /** Setzt die Schrift (ein Name aus DOC_FONTS) für die Auswahl oder die Schreibstelle */
      setDocFont: (name: string) => ReturnType;
      /** Setzt die Schriftgröße in Punkt */
      setDocFontSize: (pt: number) => ReturnType;
      /** Setzt die Textfarbe (Hex ohne "#" oder "auto"); null: wieder die Farbe der Formatvorlage */
      setDocColor: (color: string | null) => ReturnType;
      /** Schaltet fett bzw. kursiv um; berücksichtigt, was die Formatvorlage des Absatzes schon vorgibt */
      toggleEmphasis: (kind: Emphasis) => ReturnType;
    };
  }
}

export type Emphasis = "bold" | "italic";

const MARK: Record<Emphasis, string> = { bold: "bold", italic: "italic" };
const OFF: Record<Emphasis, string> = { bold: "boldOff", italic: "italicOff" };

/**
 * Fett oder kursiv an der Schreibmarke: ob die Formatvorlage des Absatzes es schon vorgibt (`styleHas`, z. B. eine fette
 * Überschrift), ob der Text es ausdrücklich hat (`mark`) oder ausdrücklich abgeschaltet (`off`), und was daraus folgt (`on`).
 * Fett abschalten in einer fetten Überschrift geht nur über eine ausdrückliche Auszeichnung (`boldOff` bzw. `italicOff` in
 * der Textformatierung), weil die Auszeichnung fett selbst nur "an" kennt.
 */
export function emphasisState(editor: Editor, kind: Emphasis): { styleHas: boolean; mark: boolean; off: boolean; on: boolean } {
  const { state, view } = editor;
  const sel = state.selection;
  const mark = editor.isActive(MARK[kind]);
  // Bei einer Auswahl zählt der erste Text darin (wie in Word), nicht das Zeichen davor
  let marks = sel.empty ? (state.storedMarks ?? sel.$from.marks()) : sel.$from.marks();
  if (!sel.empty) {
    let found = false;
    state.doc.nodesBetween(sel.from, sel.to, (node) => {
      if (!found && node.isText) {
        marks = node.marks;
        found = true;
      }
      return !found;
    });
  }
  const textStyle = marks.find((m) => m.type.name === "textStyle");
  const off = textStyle?.attrs[OFF[kind]] === true;
  const el = sel.$from.depth > 0 ? view.nodeDOM(sel.$from.before(sel.$from.depth)) : null;
  const cs = el instanceof HTMLElement ? getComputedStyle(el) : null;
  const styleHas = cs ? (kind === "bold" ? parseInt(cs.fontWeight, 10) >= 600 : cs.fontStyle === "italic") : false;
  return { styleHas, mark, off, on: off ? false : mark || styleHas };
}

/**
 * Schriftart, Schriftgröße und Textfarbe als Eigenschaften der Textformatierung (`textStyle`).
 *
 * Gespeichert werden Word-Namen, Punkt und Hex-Farbe: `{ fontFamily: "Arial", fontSize: 12, color: "C00000" }`. Das Dokument kennt nur die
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
          color: {
            default: null,
            parseHTML: (el) => {
              const own = (el as HTMLElement).dataset.color;
              return own ? cleanColor(own) : pastedColor((el as HTMLElement).style.color);
            },
            renderHTML: (attrs) => {
              const color = cleanColor(attrs.color);
              // Unterstrichen nimmt wie in Word die Farbe des Textes, auch wenn die Formatvorlage unterstreicht
              return color ? { "data-color": color, style: `color: ${colorCss(color)}; text-decoration-line: inherit` } : {};
            },
          },
          boldOff: {
            default: false,
            parseHTML: (el) => (el as HTMLElement).dataset.boldOff === "true",
            renderHTML: (attrs) => (attrs.boldOff ? { "data-bold-off": "true", style: "font-weight: 400" } : {}),
          },
          italicOff: {
            default: false,
            parseHTML: (el) => (el as HTMLElement).dataset.italicOff === "true",
            renderHTML: (attrs) => (attrs.italicOff ? { "data-italic-off": "true", style: "font-style: normal" } : {}),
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
          // Immer ausdrücklich, auch Calibri: die Formatvorlage des Absatzes kann eine andere Schrift haben
          return chain().setMark("textStyle", { fontFamily: font.name }).run();
        },
      toggleEmphasis:
        (kind) =>
        ({ editor, chain }) => {
          const st = emphasisState(editor, kind);
          const c = chain();
          if (st.on) {
            c.unsetMark(MARK[kind]);
            // Gibt die Vorlage es vor, wird es ausdrücklich abgeschaltet
            if (st.styleHas) c.setMark("textStyle", { [OFF[kind]]: true });
          } else {
            if (st.off) c.setMark("textStyle", { [OFF[kind]]: false });
            if (!st.styleHas) c.setMark(MARK[kind]);
          }
          return c.removeEmptyTextStyle().run();
        },
      setDocFontSize:
        (pt) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: clampSize(pt) }).run(),
      setDocColor:
        (color) =>
        ({ chain }) =>
          chain().setMark("textStyle", { color: cleanColor(color) }).removeEmptyTextStyle().run(),
    };
  },
});
