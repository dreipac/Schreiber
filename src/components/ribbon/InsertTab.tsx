import { useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ImagePlus, Table } from "lucide-react";
import { ImageError, insertImage, loadImageFile } from "../../editor/extensions/Images";
import { insertTable } from "../../editor/extensions/Tables";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { RibbonBigButton, RibbonBigDropdown, RibbonGroup } from "./RibbonParts";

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

/** Reiter "Einfügen": Tabelle und Bild */
export function InsertTab({ editor, setup, onError }: { editor: Editor | null; setup: PageSetup; onError: (message: string) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const inTable = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("table") ?? false }) ?? false;
  const contentWidth = twipsToPx(setup.width - setup.marginLeft - setup.marginRight);

  const pickImage = async (file: File | undefined) => {
    if (!file || !editor) return;
    try {
      insertImage(editor, await loadImageFile(file), contentWidth);
    } catch (e) {
      onError(e instanceof ImageError ? e.message : "Das Bild konnte nicht eingefügt werden.");
    }
  };

  return (
    <>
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
    <RibbonGroup label="Illustrationen">
      <div className="rb-row rb-row-big">
        <RibbonBigButton icon={ImagePlus} label="Bild" disabled={!editor} onClick={() => fileInput.current?.click()} />
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/bmp,image/webp,image/svg+xml"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            void pickImage(file);
          }}
        />
      </div>
    </RibbonGroup>
    </>
  );
}
