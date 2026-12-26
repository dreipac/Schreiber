import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { PageSetup } from "../../editor/page";
import { InsertTab } from "./InsertTab";
import { LayoutTab } from "./LayoutTab";
import { StartTab } from "./StartTab";
import { TableTab } from "./TableTab";
import "./Ribbon.css";

type TabId = "start" | "insert" | "layout" | "table";

const TABS: { id: TabId; label: string }[] = [
  { id: "start", label: "Start" },
  { id: "insert", label: "Einfügen" },
  { id: "layout", label: "Layout" },
];

const TABLE_TAB = { id: "table" as const, label: "Tabelle" };

interface RibbonProps {
  editor: Editor | null;
  setup: PageSetup;
  onSetup: (setup: PageSetup) => void;
  /** "Datei" öffnet die Datei-Ansicht, die sich über das Menüband legt */
  onOpenFile: () => void;
}

/** Das Menüband: Reiter oben, darunter die Gruppen des gewählten Reiters */
export function Ribbon({ editor, setup, onSetup, onOpenFile }: RibbonProps) {
  const [tab, setTab] = useState<TabId>("start");
  // Der Reiter "Tabelle" gehört zur Tabelle und ist nur da, solange die Schreibmarke in einer steht
  const inTable = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("table") ?? false }) ?? false;
  const shown = tab === "table" && !inTable ? "start" : tab;
  const tabs = inTable ? [...TABS, TABLE_TAB] : TABS;
  useEffect(() => {
    if (tab === "table" && !inTable) setTab("start");
  }, [tab, inTable]);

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
          <InsertTab editor={editor} setup={setup} />
        ) : shown === "table" ? (
          <TableTab editor={editor} />
        ) : (
          <LayoutTab setup={setup} onSetup={onSetup} />
        )}
      </div>
    </div>
  );
}
