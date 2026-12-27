import { useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Hash, ImagePlus, PanelBottom, PanelTop, SeparatorHorizontal, Table, Trash2 } from "lucide-react";
import { ImageError, insertImage, loadImageFile } from "../../editor/extensions/Images";
import { insertTable } from "../../editor/extensions/Tables";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { PAGE_NUMBER_PRESETS } from "../../editor/headerFooter";
import type { HeaderFooterActions } from "./HeaderFooterTab";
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

/** Reiter "Einfügen": Tabelle, Bild, Kopf- und Fußzeile, Seitenzahl */
export function InsertTab({ editor, setup, onError, hf }: { editor: Editor | null; setup: PageSetup; onError: (message: string) => void; hf: HeaderFooterActions }) {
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
    <RibbonGroup label="Seiten">
      <div className="rb-row rb-row-big">
        <RibbonBigButton icon={SeparatorHorizontal} label="Seitenumbruch" shortcut="Strg+Eingabe" disabled={!editor || inTable} onClick={() => editor?.chain().focus().insertPageBreak().run()} />
      </div>
    </RibbonGroup>
    <RibbonGroup label="Kopf- und Fußzeile">
      <div className="rb-row rb-row-big">
        <RibbonBigButton icon={PanelTop} label="Kopfzeile" disabled={!editor && !hf.editing} onClick={() => hf.edit("header")} />
        <RibbonBigButton icon={PanelBottom} label="Fußzeile" disabled={!editor && !hf.editing} onClick={() => hf.edit("footer")} />
        <RibbonBigDropdown icon={Hash} label="Seitenzahl" disabled={!editor && !hf.editing}>
          {(close) => (
            <div className="rb-menu">
              {PAGE_NUMBER_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="rb-menu-item"
                  onClick={() => {
                    close();
                    hf.applyPreset(p.id);
                  }}
                >
                  <span>{p.label}</span>
                  <span className="rb-menu-hint">{p.sample}</span>
                </button>
              ))}
              <div className="rb-menu-sep" />
              <button type="button" className="rb-menu-item" disabled={!hf.hasHeader} onClick={() => { close(); hf.remove("header"); }}>
                <Trash2 size={14} /> <span>Kopfzeile entfernen</span>
              </button>
              <button type="button" className="rb-menu-item" disabled={!hf.hasFooter} onClick={() => { close(); hf.remove("footer"); }}>
                <Trash2 size={14} /> <span>Fußzeile entfernen</span>
              </button>
            </div>
          )}
        </RibbonBigDropdown>
      </div>
    </RibbonGroup>
    </>
  );
}
