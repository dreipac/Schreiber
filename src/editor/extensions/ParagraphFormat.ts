import { Extension, type ChainedCommands } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { MAX_INDENT_TWIPS, MAX_LINE_SPACING, MAX_SPACE_TWIPS, MIN_LINE_SPACING, SHORT, isNamedStyle, namedStyleVars, styleIdOf } from "../styles";

/**
 * Eigene Absatzwerte einzelner Absätze und Überschriften, die von der Formatvorlage abweichen (in Word "direkte
 * Absatzformatierung"): Abstand vor und nach, Zeilenabstand und Einzüge, in den Einheiten der Formatvorlagen (styles.ts).
 * `null` heißt: es gilt die Vorlage. Sie entstehen beim Öffnen einer Word-Datei; eine Formatvorlage anzuklicken nimmt
 * sie wieder weg.
 */
export const PARA_KEYS = ["spaceBefore", "spaceAfter", "lineSpacing", "indentLeft", "indentRight", "firstLine"] as const;

export type ParaKey = (typeof PARA_KEYS)[number];
export type ParaFormat = Partial<Record<ParaKey, number>>;

const LIMITS: Record<ParaKey, [number, number]> = {
  spaceBefore: [0, MAX_SPACE_TWIPS],
  spaceAfter: [0, MAX_SPACE_TWIPS],
  lineSpacing: [MIN_LINE_SPACING, MAX_LINE_SPACING],
  indentLeft: [-MAX_INDENT_TWIPS, MAX_INDENT_TWIPS],
  indentRight: [-MAX_INDENT_TWIPS, MAX_INDENT_TWIPS],
  firstLine: [-MAX_INDENT_TWIPS, MAX_INDENT_TWIPS],
};

/** Ein gültiger Wert (ganze Zahl in den Grenzen) oder null */
export function cleanPara(key: ParaKey, value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const [min, max] = LIMITS[key];
  return Math.round(Math.min(max, Math.max(min, value)));
}

/** Die eigenen Werte eines Absatzes */
export function paraFormatOf(attrs: Record<string, unknown> | undefined | null): ParaFormat {
  const out: ParaFormat = {};
  for (const key of PARA_KEYS) {
    const value = cleanPara(key, attrs?.[key]);
    if (value !== null) out[key] = value;
  }
  return out;
}

const pt = (twips: number) => `${twips / 20}pt`;

const CSS: Record<ParaKey, (v: number) => string> = {
  spaceBefore: (v) => `padding-top: ${pt(v)}`,
  spaceAfter: (v) => `padding-bottom: ${pt(v)}`,
  lineSpacing: (v) => `--lm: ${v / 240}`,
  indentLeft: (v) => `margin-left: ${pt(v)}`,
  indentRight: (v) => `margin-right: ${pt(v)}`,
  firstLine: (v) => `text-indent: ${pt(v)}`,
};

const dataName = (key: ParaKey) => `data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/** Nimmt die eigenen Absatzwerte der markierten Absätze weg (es gilt wieder die Formatvorlage) */
export function resetParaFormat(chain: ChainedCommands): ChainedCommands {
  return chain.resetAttributes("paragraph", [...PARA_KEYS]).resetAttributes("heading", [...PARA_KEYS]);
}

/** Ob der Absatz eine der Vorlagen der Galerie (Titel, Zitat, ...) trägt: sein Abstand zu den Nachbarn stimmt nicht mit Standard überein */
const isStyled = (node: PMNode | null) => !!node && node.type.name === "paragraph" && isNamedStyle(node.attrs.paraStyle);

/** Der Absatz, mit dem ein Block endet (bei Listen der letzte des letzten Eintrags) */
function lastParagraph(node: PMNode): PMNode {
  let n = node;
  while (!n.isTextblock && n.lastChild) n = n.lastChild;
  return n;
}

const isList = (node: PMNode) => node.type.name === "bulletList" || node.type.name === "orderedList";

/** Abstand, den ein Block nach sich hat, als CSS-Wert (dieselben Werte wie in editor.css) */
function afterOf(node: PMNode): string {
  const name = node.type.name;
  if (name === "paragraph" || name === "heading") {
    const own = paraFormatOf(node.attrs).spaceAfter;
    return own !== undefined ? pt(own) : `var(--st-${SHORT[styleIdOf(name, node.attrs.level, node.attrs.paraStyle)]}-after)`;
  }
  if (isList(node)) {
    const own = paraFormatOf(lastParagraph(node).attrs).spaceAfter;
    return own !== undefined ? pt(own) : "var(--st-p-after)";
  }
  if (name === "image") return "var(--st-p-after)";
  if (name === "tableOfContents") return "5pt";
  return "0pt";
}

/**
 * Zwischen zwei Blöcken gilt der größere Abstand, nicht die Summe. Für die Vorlagen rechnet das editor.css; hat einer der
 * beiden Absätze eigene Werte, muss es hier gerechnet werden.
 */
function build(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];
  let previous: PMNode | null = null;
  doc.forEach((node, offset) => {
    if (previous && (node.type.name === "paragraph" || node.type.name === "heading")) {
      const own = paraFormatOf(node.attrs).spaceBefore;
      const ownAfter = paraFormatOf(lastParagraph(previous).attrs).spaceAfter;
      if (own !== undefined || ownAfter !== undefined || isStyled(node) || isStyled(previous)) {
        const before = own !== undefined ? pt(own) : `var(--st-${SHORT[styleIdOf(node.type.name, node.attrs.level, node.attrs.paraStyle)]}-before)`;
        decorations.push(Decoration.node(offset, offset + node.nodeSize, { style: `padding-top: max(0pt, calc(${before} - ${afterOf(previous)}))` }));
      }
    }
    // Hat der letzte Absatz einer Liste einen eigenen Abstand, ersetzt er den der Liste
    if (isList(node) && paraFormatOf(lastParagraph(node).attrs).spaceAfter !== undefined) {
      decorations.push(Decoration.node(offset, offset + node.nodeSize, { style: "padding-bottom: 0" }));
    }
    previous = node;
  });
  return DecorationSet.create(doc, decorations);
}

const key = new PluginKey<DecorationSet>("paragraphFormat");

export const ParagraphFormat = Extension.create({
  name: "paragraphFormat",

  addGlobalAttributes() {
    return [
      {
        // Die Vorlage eines Absatzes aus der Galerie (Kein Leerraum, Titel, Untertitel, Zitat, Intensives Zitat, Beschriftung);
        // ohne gilt Standard. Überschriften haben ihre Ebene.
        types: ["paragraph"],
        attributes: {
          paraStyle: {
            default: null,
            // Wer in einem Titel Enter drückt, schreibt danach in Standard
            keepOnSplit: false,
            parseHTML: (el: HTMLElement) => {
              const raw = el.getAttribute("data-para-style");
              return isNamedStyle(raw) ? raw : null;
            },
            renderHTML: (attrs: Record<string, unknown>) => (isNamedStyle(attrs.paraStyle) ? { "data-para-style": attrs.paraStyle, style: namedStyleVars(attrs.paraStyle) } : {}),
          },
        },
      },
      {
        types: ["paragraph", "heading"],
        attributes: Object.fromEntries(
          PARA_KEYS.map((name) => [
            name,
            {
              default: null,
              parseHTML: (el: HTMLElement) => {
                const raw = el.getAttribute(dataName(name));
                return raw === null ? null : cleanPara(name, Number(raw));
              },
              renderHTML: (attrs: Record<string, unknown>) => {
                const value = cleanPara(name, attrs[name]);
                return value === null ? {} : { [dataName(name)]: String(value), style: CSS[name](value) };
              },
            },
          ]),
        ),
      },
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: (_, state) => build(state.doc),
          apply: (tr, old) => (tr.docChanged ? build(tr.doc) : old),
        },
        props: {
          decorations: (state) => key.getState(state),
        },
      }),
    ];
  },
});
