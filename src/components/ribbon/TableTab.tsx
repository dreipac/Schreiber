import type { Editor } from "@tiptap/react";
import { BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, TableCellsMerge, TableCellsSplit, Trash2 } from "lucide-react";
import { CELL_COLORS } from "../../editor/extensions/Tables";
import { RibbonButton, RibbonGroup, RibbonRow, RibbonTextButton } from "./RibbonParts";

/** Die Farbe der Zelle an der Schreibmarke (die der ersten markierten Zelle) */
function currentFill(editor: Editor | null): string | null {
  if (!editor) return null;
  const attrs = editor.getAttributes("tableCell");
  return (attrs.background as string | null | undefined) ?? null;
}

/** Reiter "Tabelle": erscheint, solange die Schreibmarke in einer Tabelle steht */
export function TableTab({ editor }: { editor: Editor | null }) {
  const run = (fn: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
    if (editor) fn(editor.chain().focus()).run();
  };
  const can = (fn: (chain: ReturnType<Editor["can"]>) => boolean) => (editor ? fn(editor.can()) : false);
  const fill = currentFill(editor);

  return (
    <>
      <RibbonGroup label="Zeilen und Spalten">
        <RibbonRow>
          <RibbonButton icon={BetweenHorizontalStart} label="Zeile oberhalb einfügen" onClick={() => run((c) => c.addRowBefore())} />
          <RibbonButton icon={BetweenHorizontalEnd} label="Zeile unterhalb einfügen" onClick={() => run((c) => c.addRowAfter())} />
          <RibbonButton icon={BetweenVerticalStart} label="Spalte links einfügen" onClick={() => run((c) => c.addColumnBefore())} />
          <RibbonButton icon={BetweenVerticalEnd} label="Spalte rechts einfügen" onClick={() => run((c) => c.addColumnAfter())} />
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={Trash2} label="Zeile löschen" disabled={!can((c) => c.deleteRow())} onClick={() => run((c) => c.deleteRow())} />
          <RibbonTextButton icon={Trash2} label="Spalte löschen" disabled={!can((c) => c.deleteColumn())} onClick={() => run((c) => c.deleteColumn())} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Zellen">
        <RibbonRow>
          <RibbonTextButton icon={TableCellsMerge} label="Verbinden" disabled={!can((c) => c.mergeCells())} onClick={() => run((c) => c.mergeCells())} />
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={TableCellsSplit} label="Teilen" disabled={!can((c) => c.splitCell())} onClick={() => run((c) => c.splitCell())} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Zellenfarbe">
        <span className="rb-field-label">Zellenfarbe</span>
        <RibbonRow>
          {CELL_COLORS.map((c) => (
            <button
              key={c.id ?? "none"}
              type="button"
              className={`rb-swatch${c.id === null ? " none" : ""}${fill === c.id ? " on" : ""}`}
              style={c.id ? { backgroundColor: `#${c.id}` } : undefined}
              title={c.label}
              aria-label={c.label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run((chain) => chain.setCellAttribute("background", c.id))}
            />
          ))}
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Tabelle">
        <RibbonRow>
          <RibbonTextButton icon={Trash2} label="Tabelle löschen" onClick={() => run((c) => c.deleteTable())} />
        </RibbonRow>
      </RibbonGroup>
    </>
  );
}
