import { FileDown, FilePlus, FolderOpen, Save, SaveAll } from "lucide-react";
import { RibbonBigButton, RibbonGroup } from "./RibbonParts";

export interface FileActions {
  newDocument: () => void;
  openDocument: () => void;
  save: () => void;
  saveAs: () => void;
  exportWord: () => void;
}

/** Reiter "Datei": Dokument anlegen, öffnen, speichern und als Word-Datei ausgeben */
export function FileTab({ actions }: { actions: FileActions }) {
  return (
    <>
      <RibbonGroup label="Dokument">
        <div className="rb-row rb-row-big">
          <RibbonBigButton icon={FilePlus} label="Neu" shortcut="Strg+N" onClick={actions.newDocument} />
          <RibbonBigButton icon={FolderOpen} label="Öffnen" shortcut="Strg+O" onClick={actions.openDocument} />
          <RibbonBigButton icon={Save} label="Speichern" shortcut="Strg+S" onClick={actions.save} />
          <RibbonBigButton icon={SaveAll} label="Speichern unter" shortcut="Strg+Umschalt+S" onClick={actions.saveAs} />
        </div>
      </RibbonGroup>
      <RibbonGroup label="Exportieren">
        <div className="rb-row rb-row-big">
          <RibbonBigButton icon={FileDown} label="Als Word (.docx)" onClick={actions.exportWord} />
        </div>
      </RibbonGroup>
    </>
  );
}
