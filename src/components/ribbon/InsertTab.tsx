import { useRef } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Hash, ImagePlus, Link2, PanelBottom, PanelTop, SeparatorHorizontal, Shapes, Table, Trash2 } from "lucide-react";
import { ImageError, insertImage, loadImageFile } from "../../editor/extensions/Images";
import { startDrawing } from "../../editor/extensions/Shapes";
import { insertTable } from "../../editor/extensions/Tables";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { PAGE_NUMBER_PRESETS } from "../../editor/headerFooter";
import type { HeaderFooterActions } from "./HeaderFooterTab";
import { RibbonBigButton, RibbonBigDropdown, RibbonGroup, RibbonStack, RibbonTextButton } from "./RibbonParts";
import { ShapeGallery } from "./ShapeGallery";
import { SizePicker } from "./SizePicker";

/** Reiter "Einfügen": Seitenumbruch, Tabelle, Bild, Formen, Link, Kopf- und Fußzeile, Seitenzahl */
export function InsertTab({ editor, setup, onError, hf, onLink }: { editor: Editor | null; setup: PageSetup; onError: (message: string) => void; hf: HeaderFooterActions; onLink: () => void }) {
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
    <RibbonGroup label="Seiten">
      <div className="rb-row rb-row-big">
        <RibbonBigButton icon={SeparatorHorizontal} label="Seitenumbruch" shortcut="Strg+Eingabe" disabled={!editor || inTable} onClick={() => editor?.chain().focus().insertPageBreak().run()} />
      </div>
    </RibbonGroup>
    <RibbonGroup label="Tabellen">
      <div className="rb-row rb-row-big">
        {/* Tabellen lassen sich nicht ineinander schachteln (wie in den Zellen von Word-Dateien, die wir schreiben) */}
        <RibbonBigDropdown icon={Table} label="Tabelle" disabled={!editor || inTable}>
          {(close) => (
            <SizePicker
              cols={8}
              rows={6}
              idle="Tabelle einfügen"
              label={(cols, rows) => `${cols} × ${rows} Tabelle`}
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
        <RibbonBigDropdown icon={Shapes} label="Formen" disabled={!editor}>
          {(close) => (
            <ShapeGallery
              onPick={(kind) => {
                close();
                if (!editor) return;
                // Esc bricht das Aufziehen ab: dafür braucht der Text die Tastatur
                startDrawing(editor.view, kind);
                editor.view.focus();
              }}
            />
          )}
        </RibbonBigDropdown>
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
    <RibbonGroup label="Verknüpfungen">
      <div className="rb-row rb-row-big">
        <RibbonBigButton icon={Link2} label="Link" shortcut="Strg+K" disabled={!editor} onClick={onLink} />
      </div>
    </RibbonGroup>
    <RibbonGroup label="Kopf- und Fußzeile">
      <div className="rb-row rb-row-big">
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
        <RibbonStack>
          <RibbonTextButton icon={PanelTop} label="Kopfzeile" disabled={!editor && !hf.editing} onClick={() => hf.edit("header")} />
          <RibbonTextButton icon={PanelBottom} label="Fußzeile" disabled={!editor && !hf.editing} onClick={() => hf.edit("footer")} />
        </RibbonStack>
      </div>
    </RibbonGroup>
    </>
  );
}
