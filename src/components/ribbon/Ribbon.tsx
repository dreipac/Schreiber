import { useState } from "react";
import type { Editor } from "@tiptap/react";
import type { PageSetup } from "../../editor/page";
import { LayoutTab } from "./LayoutTab";
import { StartTab } from "./StartTab";
import "./Ribbon.css";

type TabId = "start" | "layout";

const TABS: { id: TabId; label: string }[] = [
  { id: "start", label: "Start" },
  { id: "layout", label: "Layout" },
];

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

  return (
    <div className="ribbon">
      <div className="rb-tabs" role="tablist" aria-label="Menüband">
        <button type="button" role="tab" aria-selected={false} className="rb-tab" aria-haspopup="dialog" onClick={onOpenFile}>
          Datei
        </button>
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
        {tab === "start" ? (
          <StartTab editor={editor} />
        ) : (
          <LayoutTab setup={setup} onSetup={onSetup} />
        )}
      </div>
    </div>
  );
}
