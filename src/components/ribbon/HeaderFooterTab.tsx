import { useRef } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { ArrowDownToLine, ArrowUpToLine, Files, Hash, ImagePlus, Trash2, X } from "lucide-react";
import { ImageError, loadImageFile } from "../../editor/extensions/Images";
import { fitLogo } from "../../editor/extensions/InlineImage";
import type { HeaderFooterPart, Zone } from "../../editor/headerFooter";
import { Checkbox } from "../ui/Checkbox";
import { NumberField } from "./NumberField";
import { RibbonBigButton, RibbonGroup, RibbonRow, RibbonTextButton } from "./RibbonParts";

/** px bei 96 dpi in einem Zentimeter */
const PX_PER_CM = 96 / 2.54;
const MAX_LOGO_HEIGHT = 2 * PX_PER_CM;

/** Was die Menüband-Reiter mit Kopf- und Fußzeile tun können */
export interface HeaderFooterActions {
  /** Welcher Teil gerade bearbeitet wird */
  editing: { part: HeaderFooterPart; zone: Zone; page: number } | null;
  hasHeader: boolean;
  hasFooter: boolean;
  /** "Erste Seite anders" ist eingeschaltet */
  differentFirst: boolean;
  toggleFirst: () => void;
  /** Teil zum Bearbeiten öffnen (auf Seite 1) */
  edit: (part: HeaderFooterPart, zone?: Zone) => void;
  /** Bearbeiten beenden, zurück zum Text */
  close: () => void;
  /** Teil leeren und entfernen */
  remove: (part: HeaderFooterPart) => void;
  /** Setzt eine Seitenzahl wie in Word (Position, Aussehen); ersetzt den Inhalt des Teils */
  applyPreset: (id: string) => void;
}

/** Reiter "Kopf- und Fußzeile": erscheint, solange eine von beiden bearbeitet wird */
export function HeaderFooterTab({ actions, hfEditor, contentWidth, onError }: { actions: HeaderFooterActions; hfEditor: Editor | null; contentWidth: number; onError: (message: string) => void }) {
  const part = actions.editing?.part;
  const insert = (type: "pageNumber" | "pageCount") => hfEditor?.chain().focus().insertContent({ type }).run();
  const fileInput = useRef<HTMLInputElement>(null);
  const image = useEditorState({
    editor: hfEditor,
    selector: ({ editor }) => {
      const selection = editor?.state.selection;
      return selection instanceof NodeSelection && selection.node.type.name === "inlineImage" ? (selection.node.attrs as { width: number; height: number }) : null;
    },
  });

  const pickImage = async (file: File | undefined) => {
    if (!file || !hfEditor) return;
    try {
      const loaded = await loadImageFile(file);
      // Ein Logo: klein genug, dass die Kopfzeile den Text nicht weit verschiebt; größer lässt es sich danach stellen
      const size = fitLogo(loaded.width, loaded.height, contentWidth / 3, MAX_LOGO_HEIGHT);
      hfEditor.chain().focus().insertContent({ type: "inlineImage", attrs: { src: loaded.src, alt: loaded.alt, ...size } }).run();
    } catch (e) {
      onError(e instanceof ImageError ? e.message : "Das Bild konnte nicht eingefügt werden.");
    }
  };

  const setWidth = (text: string) => {
    const cm = parseFloat(text.replace(",", "."));
    if (!hfEditor || !image || !(cm > 0)) return;
    const width = Math.min(contentWidth, Math.max(8, cm * PX_PER_CM));
    const at = hfEditor.state.selection.from;
    hfEditor.commands.updateAttributes("inlineImage", { width: Math.round(width * 100) / 100, height: Math.round(((image.height * width) / image.width) * 100) / 100 });
    hfEditor.commands.setNodeSelection(at);
  };

  return (
    <>
      <RibbonGroup label="Einfügen">
        <RibbonRow>
          <RibbonTextButton icon={Hash} label="Seitenzahl" onClick={() => insert("pageNumber")} />
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={Files} label="Seitenanzahl" onClick={() => insert("pageCount")} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Logo">
        <div className="rb-row rb-row-big">
          <RibbonBigButton icon={ImagePlus} label="Bild" disabled={!hfEditor} onClick={() => fileInput.current?.click()} />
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

      {image && (
        <RibbonGroup label="Bild">
          <RibbonRow>
            <span className="rb-field-label">Breite (cm)</span>
            <NumberField label="Breite des Bildes in Zentimetern" value={(image.width / PX_PER_CM).toFixed(2).replace(".", ",")} onCommit={setWidth} />
          </RibbonRow>
          <RibbonRow>
            <RibbonTextButton icon={Trash2} label="Entfernen" onClick={() => hfEditor?.chain().focus().deleteSelection().run()} />
          </RibbonRow>
        </RibbonGroup>
      )}

      <RibbonGroup label="Navigation">
        <RibbonRow>
          <RibbonTextButton icon={ArrowUpToLine} label="Zur Kopfzeile" disabled={part === "header"} onClick={() => actions.edit("header")} />
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={ArrowDownToLine} label="Zur Fußzeile" disabled={part === "footer"} onClick={() => actions.edit("footer")} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Optionen">
        <RibbonRow>
          <Checkbox label="Erste Seite anders" title="Die erste Seite (Titelblatt) hat eigene Kopf- und Fußzeile" checked={actions.differentFirst} onChange={actions.toggleFirst} />
        </RibbonRow>
        <RibbonRow>
          <Checkbox
            label={
              <>
                Gerade und ungerade <span className="rb-badge">Bald</span>
              </>
            }
            title="Folgt in einer späteren Phase"
            checked={false}
            disabled
            onChange={() => undefined}
          />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Schließen">
        <div className="rb-row rb-row-big">
          <RibbonBigButton icon={X} label="Schließen" shortcut="Esc" onClick={actions.close} />
        </div>
      </RibbonGroup>
    </>
  );
}
