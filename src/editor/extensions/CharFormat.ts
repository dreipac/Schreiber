import { Mark, mergeAttributes, type Extensions } from "@tiptap/core";
import { Strike } from "@tiptap/extension-strike";
import { cleanColor } from "../colors";

/**
 * Durchgestrichen, hoch- und tiefgestellt und die Texthervorhebung (der Textmarker), wie in Word. Hoch- und Tiefstellen
 * verkleinern den Text und rücken ihn, ohne die Zeile höher zu machen (siehe editor.css).
 */
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    charFormat: {
      toggleSuperscript: () => ReturnType;
      toggleSubscript: () => ReturnType;
      /** Hinterlegt den Text mit der Farbe (Hex ohne "#"); null: keine Hervorhebung */
      setHighlight: (color: string | null) => ReturnType;
    };
  }
}

/** Ohne die Tastenfolge Strg+Umschalt+S: Das ist "Speichern unter" */
const DocStrike = Strike.extend({ addKeyboardShortcuts: () => ({}) });

const Superscript = Mark.create({
  name: "superscript",
  excludes: "superscript subscript",

  parseHTML() {
    return [{ tag: "sup" }, { style: "vertical-align=super" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sup", HTMLAttributes, 0];
  },
  addCommands() {
    return { toggleSuperscript: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addKeyboardShortcuts() {
    // Wie im deutschen Word: Strg und Plus
    return { "Mod-+": () => this.editor.commands.toggleSuperscript() };
  },
});

const Subscript = Mark.create({
  name: "subscript",
  excludes: "superscript subscript",

  parseHTML() {
    return [{ tag: "sub" }, { style: "vertical-align=sub" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sub", HTMLAttributes, 0];
  },
  addCommands() {
    return { toggleSubscript: () => ({ commands }) => commands.toggleMark(this.name) };
  },
  addKeyboardShortcuts() {
    // Wie im deutschen Word: Strg und #
    return { "Mod-#": () => this.editor.commands.toggleSubscript() };
  },
});

const Highlight = Mark.create({
  name: "highlight",

  addAttributes() {
    return {
      color: {
        default: "FFFF00",
        parseHTML: (el) => cleanColor((el as HTMLElement).dataset.highlight) ?? "FFFF00",
        renderHTML: (attrs) => {
          const color = cleanColor(attrs.color);
          return color ? { "data-highlight": color, style: `background-color: #${color}` } : {};
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: "mark" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["mark", mergeAttributes(HTMLAttributes), 0];
  },
  addCommands() {
    return {
      setHighlight:
        (color) =>
        ({ commands }) => {
          const clean = cleanColor(color);
          return clean ? commands.setMark(this.name, { color: clean }) : commands.unsetMark(this.name);
        },
    };
  },
});

export const CHAR_MARKS: Extensions = [DocStrike, Superscript, Subscript, Highlight];
