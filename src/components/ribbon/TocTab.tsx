import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Check, RefreshCw, Trash2 } from "lucide-react";
import { currentToc, currentTocKind, DEFAULT_TOC, type TocLeader } from "../../editor/extensions/TableOfContents";
import { Checkbox } from "../ui/Checkbox";
import { Segment } from "../ui/Segment";
import { RibbonBigButton, RibbonGroup, RibbonRow } from "./RibbonParts";

const LEVELS = [
  { value: 1, label: "1" },
  { value: 2, label: "1–2" },
  { value: 3, label: "1–3" },
];

const LEADERS: { value: TocLeader; label: string }[] = [
  { value: "dot", label: "Punkte" },
  { value: "line", label: "Linie" },
  { value: "none", label: "Ohne" },
];

/** Reiter "Inhaltsverzeichnis": erscheint, solange das Verzeichnis angeklickt ist */
export function TocTab({ editor }: { editor: Editor | null }) {
  const options = useEditorState({ editor, selector: ({ editor }) => (editor ? currentToc(editor.state) : DEFAULT_TOC) }) ?? DEFAULT_TOC;
  // Ein Abbildungsverzeichnis sammelt Beschriftungen: Überschriftenebenen gibt es dort nicht
  const captions = useEditorState({ editor, selector: ({ editor }) => (editor ? currentTocKind(editor.state) === "captions" : false) }) ?? false;
  // Das Verzeichnis hält sich selbst aktuell; der Knopf bestätigt deshalb kurz, dass er etwas getan hat
  const [updated, setUpdated] = useState(false);
  useEffect(() => {
    if (!updated) return;
    const timer = setTimeout(() => setUpdated(false), 1600);
    return () => clearTimeout(timer);
  }, [updated]);
  const set = (change: Parameters<Editor["commands"]["setTocOptions"]>[0]) => editor?.chain().focus().setTocOptions(change).run();

  return (
    <>
      <RibbonGroup label="Aktualisieren">
        <div className="rb-row rb-row-big">
          <RibbonBigButton
            icon={updated ? Check : RefreshCw}
            label={updated ? "Aktualisiert" : "Aktualisieren"}
            disabled={!editor}
            onClick={() => {
              editor?.chain().focus().refreshTableOfContents().refreshPagination().run();
              setUpdated(true);
            }}
          />
        </div>
      </RibbonGroup>

      {!captions && (
        <RibbonGroup label="Ebenen">
          <span className="rb-field-label">Überschriften</span>
          <div className="rb-row" onMouseDown={(e) => e.preventDefault()}>
            <Segment ariaLabel="Überschriftenebenen" options={LEVELS} value={options.levels} onChange={(levels) => set({ levels })} />
          </div>
        </RibbonGroup>
      )}

      <RibbonGroup label="Seitenzahlen">
        <RibbonRow>
          <Checkbox label="Seitenzahlen" checked={options.numbers} onChange={(numbers) => set({ numbers })} />
        </RibbonRow>
        <div className="rb-row" onMouseDown={(e) => e.preventDefault()}>
          <Segment ariaLabel="Füllzeichen" label="Füllzeichen" options={LEADERS} value={options.leader} disabled={!options.numbers} onChange={(leader) => set({ leader })} />
        </div>
      </RibbonGroup>

      <RibbonGroup label="Entfernen">
        <div className="rb-row rb-row-big">
          <RibbonBigButton icon={Trash2} label="Entfernen" disabled={!editor} onClick={() => editor?.chain().focus().removeTableOfContents().run()} />
        </div>
      </RibbonGroup>
    </>
  );
}
