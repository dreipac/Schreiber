import { useState } from "react";
import type { Editor } from "@tiptap/react";
import type { PageSetup } from "../../editor/page";
import { FileTab, type FileActions } from "./FileTab";
import { LayoutTab } from "./LayoutTab";
import { StartTab } from "./StartTab";
import "./Ribbon.css";

type TabId = "file" | "start" | "layout";

const TABS: { id: TabId; label: string }[] = [
  { id: "file", label: "Datei" },
  { id: "start", label: "Start" },
  { id: "layout", label: "Layout" },
];

interface RibbonProps {
  editor: Editor | null;
  setup: PageSetup;
  onSetup: (setup: PageSetup) => void;
  file: FileActions;
}

/** Das Menüband: Reiter oben, darunter die Gruppen des gewählten Reiters */
export function Ribbon({ editor, setup, onSetup, file }: RibbonProps) {
  const [tab, setTab] = useState<TabId>("start");

  return (
    <div className="ribbon">
      <div className="rb-tabs" role="tablist" aria-label="Menüband">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`rb-tab${tab === t.id ? " active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="rb-body" role="tabpanel">
        {tab === "file" ? (
          <FileTab actions={file} />
        ) : tab === "start" ? (
          <StartTab editor={editor} />
        ) : (
          <LayoutTab setup={setup} onSetup={onSetup} />
        )}
      </div>
    </div>
  );
}
