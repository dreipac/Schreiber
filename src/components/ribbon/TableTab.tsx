import { useEditorState, type Editor } from "@tiptap/react";
import { TableCellsMerge, TableCellsSplit, Trash2 } from "lucide-react";
import { CELL_COLORS } from "../../editor/extensions/Tables";
import { canSplitCell, cellAtSelection } from "../../editor/table/TableTools";
import { RibbonBigButton, RibbonBigDropdown, RibbonGroup, RibbonRow, RibbonTextButton, useDropdown } from "./RibbonParts";
import { SizePicker } from "./SizePicker";
import { ColumnLeftIcon, ColumnRightIcon, RowAboveIcon, RowBelowIcon } from "./TableIcons";

/** Die Farbe der Zelle an der Schreibmarke (die der ersten markierten Zelle) */
function currentFill(editor: Editor | null): string | null {
  if (!editor) return null;
  const attrs = editor.getAttributes("tableCell");
  return (attrs.background as string | null | undefined) ?? null;
}

/** "Zellen teilen": wie in Word wählt man, in wie viele Spalten und Zeilen */
function SplitButton({ editor, disabled }: { editor: Editor | null; disabled: boolean }) {
  const { open, trigger, toggle, close, render } = useDropdown();
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`rb-btn rb-wide${open ? " active" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        disabled={disabled}
        title="Die Zelle an der Schreibmarke in mehrere Zellen teilen"
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
      >
        <TableCellsSplit size={16} strokeWidth={1.75} />
        <span>Teilen</span>
      </button>
      {open &&
        render(
          <SizePicker
            cols={6}
            rows={4}
            idle="Zelle teilen"
            label={(cols, rows) => `${cols} ${cols === 1 ? "Spalte" : "Spalten"} × ${rows} ${rows === 1 ? "Zeile" : "Zeilen"}`}
            disabled={(cols, rows) => !editor || cols * rows < 2 || !canSplitCell(editor.state, cols)}
            onPick={(rows, cols) => {
              close();
              editor?.chain().focus().splitTableCell(cols, rows).run();
            }}
          />,
        )}
    </>
  );
}

/** Reiter "Tabelle": erscheint, solange die Schreibmarke in einer Tabelle steht */
export function TableTab({ editor }: { editor: Editor | null }) {
  // Der Reiter zeigt Zustände der Auswahl; er muss bei jeder Änderung neu rechnen
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      merge: editor?.can().mergeCells() ?? false,
      split: editor ? !!cellAtSelection(editor.state) : false,
      fill: currentFill(editor),
    }),
  }) ?? { merge: false, split: false, fill: null };
  const run = (fn: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
    if (editor) fn(editor.chain().focus()).run();
  };

  return (
    <>
      <RibbonGroup label="Einfügen">
        <div className="rb-row rb-row-big">
          <RibbonBigButton icon={RowAboveIcon} label="Zeile oben" disabled={!editor} onClick={() => run((c) => c.addRowBefore())} />
          <RibbonBigButton icon={RowBelowIcon} label="Zeile unten" disabled={!editor} onClick={() => run((c) => c.addRowAfter())} />
          <RibbonBigButton icon={ColumnLeftIcon} label="Spalte links" disabled={!editor} onClick={() => run((c) => c.addColumnBefore())} />
          <RibbonBigButton icon={ColumnRightIcon} label="Spalte rechts" disabled={!editor} onClick={() => run((c) => c.addColumnAfter())} />
        </div>
      </RibbonGroup>

      <RibbonGroup label="Löschen">
        <div className="rb-row rb-row-big">
          <RibbonBigDropdown icon={Trash2} label="Löschen" disabled={!editor}>
            {(close) => (
              <div className="rb-menu">
                {(
                  [
                    ["Zeile löschen", (c: ReturnType<Editor["chain"]>) => c.deleteRow()],
                    ["Spalte löschen", (c: ReturnType<Editor["chain"]>) => c.deleteColumn()],
                    ["Ganze Tabelle löschen", (c: ReturnType<Editor["chain"]>) => c.deleteTable()],
                  ] as const
                ).map(([label, action]) => (
                  <button
                    key={label}
                    type="button"
                    className="rb-menu-item"
                    onClick={() => {
                      close();
                      run(action);
                    }}
                  >
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </RibbonBigDropdown>
        </div>
      </RibbonGroup>

      <RibbonGroup label="Zellen">
        <RibbonRow>
          <RibbonTextButton icon={TableCellsMerge} label="Verbinden" disabled={!state.merge} onClick={() => run((c) => c.mergeCells())} />
        </RibbonRow>
        <RibbonRow>
          <SplitButton editor={editor} disabled={!state.split} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Zellenfarbe">
        <span className="rb-field-label">Zellenfarbe</span>
        <RibbonRow>
          {CELL_COLORS.map((c) => (
            <button
              key={c.id ?? "none"}
              type="button"
              className={`rb-swatch${c.id === null ? " none" : ""}${state.fill === c.id ? " on" : ""}`}
              style={c.id ? { backgroundColor: `#${c.id}` } : undefined}
              title={c.label}
              aria-label={c.label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run((chain) => chain.setCellAttribute("background", c.id))}
            />
          ))}
        </RibbonRow>
      </RibbonGroup>
    </>
  );
}
