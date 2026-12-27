import type { Editor } from "@tiptap/react";
import { ArrowDownToLine, ArrowUpToLine, Files, Hash, X } from "lucide-react";
import type { HeaderFooterPart, Zone } from "../../editor/headerFooter";
import { Checkbox } from "../ui/Checkbox";
import { RibbonBigButton, RibbonGroup, RibbonRow, RibbonTextButton } from "./RibbonParts";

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
export function HeaderFooterTab({ actions, hfEditor }: { actions: HeaderFooterActions; hfEditor: Editor | null }) {
  const part = actions.editing?.part;
  const insert = (type: "pageNumber" | "pageCount") => hfEditor?.chain().focus().insertContent({ type }).run();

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
