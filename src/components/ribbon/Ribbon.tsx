import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { PageSetup } from "../../editor/page";
import { HeaderFooterTab, type HeaderFooterActions } from "./HeaderFooterTab";
import { ImageTab } from "./ImageTab";
import { InsertTab } from "./InsertTab";
import { LayoutTab } from "./LayoutTab";
import { StartTab } from "./StartTab";
import { TableTab } from "./TableTab";
import "./Ribbon.css";

type TabId = "start" | "insert" | "layout" | "table" | "image" | "headerfooter";

const TABS: { id: TabId; label: string }[] = [
  { id: "start", label: "Start" },
  { id: "insert", label: "Einfügen" },
  { id: "layout", label: "Layout" },
];

const TABLE_TAB = { id: "table" as const, label: "Tabelle" };
const IMAGE_TAB = { id: "image" as const, label: "Bild" };
const HF_TAB = { id: "headerfooter" as const, label: "Kopf- und Fußzeile" };

interface RibbonProps {
  editor: Editor | null;
  setup: PageSetup;
  onSetup: (setup: PageSetup) => void;
  /** "Datei" öffnet die Datei-Ansicht, die sich über das Menüband legt */
  onOpenFile: () => void;
  /** Meldet einen Fehler (z. B. ein Bild, das sich nicht einfügen lässt) */
  onError: (message: string) => void;
  /** Kopf- und Fußzeile: Bearbeiten und Seitenzahlen */
  headerFooter: HeaderFooterActions;
  /** Der Editor von Kopf- und Fußzeile, solange eine von beiden bearbeitet wird */
  hfEditor: Editor | null;
}

/** Das Menüband: Reiter oben, darunter die Gruppen des gewählten Reiters */
export function Ribbon({ editor, setup, onSetup, onOpenFile, onError, headerFooter, hfEditor }: RibbonProps) {
  const [tab, setTab] = useState<TabId>("start");
  // Der Reiter "Tabelle" gehört zur Tabelle und ist nur da, solange die Schreibmarke in einer steht
  const inTable = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("table") ?? false }) ?? false;
  const imageSelected = useEditorState({ editor, selector: ({ editor }) => editor?.isActive("image") ?? false }) ?? false;
  // Beim Bearbeiten von Kopf- oder Fußzeile gibt es nur Start und den Reiter dafür; der Text ist dann gesperrt
  const editingHf = headerFooter.editing !== null;
  const gone = !editingHf && ((tab === "table" && !inTable) || (tab === "image" && !imageSelected) || tab === "headerfooter");
  const shown: TabId = editingHf ? (tab === "start" ? "start" : "headerfooter") : gone ? "start" : tab;
  const tabs = editingHf ? [TABS[0], HF_TAB] : [...TABS, ...(inTable ? [TABLE_TAB] : []), ...(imageSelected ? [IMAGE_TAB] : [])];
  // Wer Kopf- oder Fußzeile öffnet, landet im passenden Reiter
  useEffect(() => {
    if (editingHf) setTab("headerfooter");
  }, [editingHf]);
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
          <InsertTab editor={editor} setup={setup} onError={onError} hf={headerFooter} />
        ) : shown === "headerfooter" ? (
          <HeaderFooterTab actions={headerFooter} hfEditor={hfEditor} />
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
