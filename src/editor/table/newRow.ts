import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { addRowAfter, addRowBefore, isInTable, selectedRect } from "@tiptap/pm/tables";
import { PARA_KEYS } from "../extensions/ParagraphFormat";

/**
 * Neue Zeilen wie in Word: Sie sehen aus wie die Zeile, von der aus man sie einfügt (Höhe, verbundene Spalten, Rahmen,
 * Schattierung, Ausrichtung, Absatzwerte, Schrift), nur ohne deren Inhalt.
 */

/** Was von der Schrift in die leere Zelle mitgeht; Verweise, Hoch- und Tiefstellen gehören zum Text selbst */
const CARRIED = ["textStyle", "bold", "italic", "underline", "strike", "highlight"];

/** Die Schrift, mit der man in dem Absatz zuletzt geschrieben hat */
function marksOf(paragraph: PMNode) {
  let last: PMNode | null = null;
  paragraph.forEach((child) => {
    if (child.isText) last = child;
  });
  if (!last) return paragraph.attrs.markFormat ?? null;
  const marks = (last as PMNode).marks.filter((m) => CARRIED.includes(m.type.name)).map((m) => m.toJSON());
  return marks.length ? marks : null;
}

/** Ein leerer Absatz, der so aussieht wie dieser. Lesezeichen und Seitenumbrüche bleiben beim Original. */
function emptyParagraph(source: PMNode): PMNode {
  const attrs: Record<string, unknown> = { textAlign: source.attrs.textAlign, paraStyle: source.attrs.paraStyle, markFormat: marksOf(source) };
  for (const key of PARA_KEYS) attrs[key] = source.attrs[key];
  return source.type.create(attrs);
}

/** Der Inhalt der neuen Zelle: eine leere Zeile, in einer Liste mit dem nächsten Aufzählungszeichen */
function emptyContent(cell: PMNode, after: boolean): PMNode {
  const first = cell.firstChild!;
  const paragraph = cell.type.schema.nodes.paragraph;
  if (first.type.name === "bulletList" || first.type.name === "orderedList") {
    const item = first.firstChild!;
    // Eine nummerierte Spalte zählt weiter
    const attrs = first.type.name === "orderedList" && after ? { ...first.attrs, start: (Number(first.attrs.start) || 1) + first.childCount } : first.attrs;
    return first.type.create(attrs, item.type.create(item.attrs, emptyParagraph(item.firstChild!)));
  }
  if (first.type === paragraph) return emptyParagraph(first);
  return paragraph.create({ textAlign: first.attrs.textAlign });
}

/** Ersetzt die leere Zeile, die die Tabellenbibliothek eingefügt hat, durch eine im Aussehen der Nachbarzeile */
function formatRow(tr: Transaction, rect: ReturnType<typeof selectedRect>, after: boolean): Transaction {
  const { table, map, tableStart } = rect;
  const index = after ? rect.bottom : rect.top;
  const template = after ? index - 1 : index;
  const cells: PMNode[] = [];
  for (let col = 0; col < map.width; ) {
    const at = index * map.width + col;
    // Eine Zelle, die über die Einfügestelle hinweg verbunden ist, wird nur höher
    if (index > 0 && index < map.height && map.map[at] === map.map[at - map.width]) {
      col += table.nodeAt(map.map[at])!.attrs.colspan;
      continue;
    }
    const cell = table.nodeAt(map.map[template * map.width + col])!;
    cells.push(cell.type.create({ ...cell.attrs, rowspan: 1 }, emptyContent(cell, after)));
    col += cell.attrs.colspan;
  }
  const next = tr.doc.nodeAt(tableStart - 1)!;
  let pos = tableStart;
  for (let i = 0; i < index; i++) pos += next.child(i).nodeSize;
  const row = next.child(index);
  return tr.replaceWith(pos, pos + row.nodeSize, row.type.create(table.child(template).attrs, cells));
}

export function insertRow(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, after: boolean): boolean {
  if (!isInTable(state)) return false;
  const rect = selectedRect(state);
  return (after ? addRowAfter : addRowBefore)(state, dispatch && ((tr) => dispatch(formatRow(tr, rect, after))));
}
