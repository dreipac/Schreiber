import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { PageSetup } from "../../editor/page";
import { ImageTab } from "./ImageTab";
import { InsertTab } from "./InsertTab";
import { LayoutTab } from "./LayoutTab";
import { StartTab } from "./StartTab";
import { TableTab } from "./TableTab";
import "./Ribbon.css";

type TabId = "start" | "insert" | "layout" | "table" | "image";

const TABS: { id: TabId; label: string }[] = [
  { id: "start", label: "Start" },
  { id: "insert", label: "Einfügen" },
  { id: "layout", label: "Layout" },
];

const TABLE_TAB = { id: "table" as const, label: "Tabelle" };
const IMAGE_TAB = { id: "image" as const, label: "Bild" };

interface RibbonProps {
  editor: Editor | null;
  setup: PageSetup;
  onSetup: (setup: PageSetup) => void;
  /** "Datei" öffnet die Datei-Ansicht, die sich über das Menüband legt */
  onOpenFile: () => void;
  /** Meldet einen Fehler (z. B. ein Bild, das sich nicht einfügen lässt) */
  onError: (message: string) => void;
}

/** Das Menüband: Reiter oben, darunter die Gruppen des gewählten Reiters */
export function Ribbon({ editor, setup, onSetup, onOpenFile, onError }: RibbonProps) {
  const [tab, setTab] = useState<TabId>("start");
  // Der Reiter "Tabelle" gehört zur Tabelle und ist nur da, solange die Schreibmarke in einer steht
  const inTable = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("table") ?? false }) ?? false;
  const imageSelected = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("image") ?? false }) ?? false;
  const gone = (tab === "table" && !inTable) || (tab === "image" && !imageSelected);
  const shown = gone ? "start" : tab;
  const tabs = [...TABS, ...(inTable ? [TABLE_TAB] : []), ...(imageSelected ? [IMAGE_TAB] : [])];
  useEffect(() => {
    if (gone) setTab("start");
  }, [gone]);

  return (
    <div className="ribbon">
      <div className="rb-tabs" role="tablist" aria-label="Menüband">
        <button type="button" role="tab" aria-selected={false} className="rb-tab" aria-haspopup="dialog" onClick={onOpenFile}>
          Datei
        </button>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={shown === t.id}
            className={`rb-tab${shown === t.id ? " active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="rb-body" role="tabpanel">
        {shown === "start" ? (
          <StartTab editor={editor} />
        ) : shown === "insert" ? (
          <InsertTab editor={editor} setup={setup} onError={onError} />
        ) : shown === "table" ? (
          <TableTab editor={editor} />
        ) : shown === "image" ? (
          <ImageTab editor={editor} setup={setup} />
        ) : (
          <LayoutTab setup={setup} onSetup={onSetup} />
        )}
      </div>
    </div>
  );
}
