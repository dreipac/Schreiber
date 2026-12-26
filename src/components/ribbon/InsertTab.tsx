import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Table } from "lucide-react";
import { insertTable } from "../../editor/extensions/Tables";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { RibbonBigDropdown, RibbonGroup } from "./RibbonParts";

const GRID_COLS = 8;
const GRID_ROWS = 6;

/** Auswahl der Tabellengröße: Man fährt über das Raster und klickt auf die Größe */
function TableSizePicker({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [hover, setHover] = useState<{ rows: number; cols: number }>({ rows: 0, cols: 0 });
  return (
    <div onMouseLeave={() => setHover({ rows: 0, cols: 0 })}>
      <div className="tp-grid" style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 20px)` }}>
        {Array.from({ length: GRID_ROWS * GRID_COLS }, (_, i) => {
          const row = Math.floor(i / GRID_COLS) + 1;
          const col = (i % GRID_COLS) + 1;
          return (
            <button
              key={i}
              type="button"
              className={`tp-cell${row <= hover.rows && col <= hover.cols ? " on" : ""}`}
              aria-label={`${row} Zeilen, ${col} Spalten`}
              onMouseEnter={() => setHover({ rows: row, cols: col })}
              onFocus={() => setHover({ rows: row, cols: col })}
              onClick={() => onPick(row, col)}
            />
          );
        })}
      </div>
      <div className="tp-label">{hover.rows ? `${hover.cols} × ${hover.rows} Tabelle` : "Tabelle einfügen"}</div>
    </div>
  );
}

/** Reiter "Einfügen": Tabelle (Bilder sowie Kopf- und Fußzeile folgen in den nächsten Schritten) */
export function InsertTab({ editor, setup }: { editor: Editor | null; setup: PageSetup }) {
  const inTable = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("table") ?? false }) ?? false;
  const contentWidth = twipsToPx(setup.width - setup.marginLeft - setup.marginRight);

  return (
    <RibbonGroup label="Tabellen">
      <div className="rb-row rb-row-big">
        {/* Tabellen lassen sich nicht ineinander schachteln (wie in den Zellen von Word-Dateien, die wir schreiben) */}
        <RibbonBigDropdown icon={Table} label="Tabelle" disabled={!editor || inTable}>
          {(close) => (
            <TableSizePicker
              onPick={(rows, cols) => {
                close();
                if (editor) insertTable(editor, rows, cols, contentWidth);
              }}
            />
          )}
        </RibbonBigDropdown>
      </div>
    </RibbonGroup>
  );
}
