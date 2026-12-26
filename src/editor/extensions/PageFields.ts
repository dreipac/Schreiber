import { Node } from "@tiptap/core";

/**
 * Felder für Kopf- und Fußzeile: die Nummer der Seite und die Zahl aller Seiten. In der Datei sind es Felder (in Word
 * PAGE und NUMPAGES), im Editor zeigt jede Seite ihre eigene Zahl (siehe HeaderFooterLayer.tsx).
 */
function field(name: "pageNumber" | "pageCount", kind: "page" | "pages", label: string, display?: () => string) {
  return Node.create({
    name,
    group: "inline",
    inline: true,
    atom: true,
    selectable: true,

    parseHTML() {
      return [{ tag: `span[data-field="${kind}"]` }];
    },

    // Beim Bearbeiten zeigt das Feld die Zahl der Seite, die man gerade bearbeitet
    addNodeView: display
      ? () => () => {
          const dom = document.createElement("span");
          dom.className = "hf-field";
          dom.dataset.field = kind;
          dom.title = label;
          dom.contentEditable = "false";
          dom.textContent = display();
          return { dom };
        }
      : undefined,

    renderHTML() {
      // Der Platzhalter {{page}} bzw. {{pages}} wird beim Anzeigen durch die Zahl ersetzt; im Bearbeiten steht eine Beispielzahl
      return ["span", { class: "hf-field", "data-field": kind, title: label, contenteditable: "false" }, kind === "page" ? "{{page}}" : "{{pages}}"];
    },
  });
}

export const PageNumber = field("pageNumber", "page", "Seitenzahl");
export const PageCount = field("pageCount", "pages", "Seitenanzahl");

/** Die Felder für den Editor von Kopf- und Fußzeile: sie zeigen die Zahlen, die `display` liefert */
export const editablePageFields = (display: { page: () => string; pages: () => string }) => [
  field("pageNumber", "page", "Seitenzahl", display.page),
  field("pageCount", "pages", "Seitenanzahl", display.pages),
];
