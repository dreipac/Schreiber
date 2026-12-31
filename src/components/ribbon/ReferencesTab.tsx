import { useEditorState, type Editor } from "@tiptap/react";
import { Captions, Images, ListPlus, RefreshCw, TableOfContents as TocIcon, Trash2 } from "lucide-react";
import { CAPTION_LABELS, captionListTitle } from "../../editor/extensions/Captions";
import { hasCaptionList, hasToc } from "../../editor/extensions/TableOfContents";
import { RibbonBigDropdown, RibbonGroup, RibbonTextButton, RibbonTextDropdown } from "./RibbonParts";
import { resetParaFormat } from "../../editor/extensions/ParagraphFormat";
import type { DocStyles } from "../../editor/styles";
import { NoteGallery } from "../notes/NoteGallery";
import type { NoteNumberingSetting } from "../notes/NoteStyleParts";

/** Wie "Text hinzufügen" in Word: die Ebene des aktuellen Absatzes im Verzeichnis */
const LEVELS = [
  { level: 0, label: "Nicht im Verzeichnis anzeigen" },
  { level: 1, label: "Ebene 1" },
  { level: 2, label: "Ebene 2" },
  { level: 3, label: "Ebene 3" },
] as const;

/**
 * Reiter "Referenzen": Inhaltsverzeichnis, Fußnoten und Beschriftungen. Das Verzeichnis baut sich aus den Überschriften (Formatvorlagen Überschrift 1 bis 3) und
 * hält sich selbst aktuell, auch die Seitenzahlen.
 */
interface ReferencesTabProps {
  editor: Editor | null;
  /** Die Art der Note, an der gerade geschrieben wird */
  writing: "footnote" | "endnote" | null;
  numbering: NoteNumberingSetting;
  styles: DocStyles;
  onStyles: (styles: DocStyles) => void;
}

export function ReferencesTab({ editor, writing, numbering, styles, onStyles }: ReferencesTabProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      toc: editor ? hasToc(editor.state) : false,
      // Welche Verzeichnisse der Beschriftungen es schon gibt, je Bezeichnung (als Text, damit sich der Wert vergleichen lässt)
      lists: editor ? CAPTION_LABELS.filter((label) => hasCaptionList(editor.state, label)).join(",") : "",
      level: editor?.isActive("heading") ? (Number(editor.getAttributes("heading").level) || 0) : 0,
      canText: editor ? editor.isActive("heading") || editor.isActive("paragraph") : false,
    }),
  }) ?? { toc: false, lists: "", level: 0, canText: false };
  const lists = state.lists ? state.lists.split(",") : [];

  return (
    <>
      <RibbonGroup label="Inhaltsverzeichnis">
        <div className="rb-row">
          <RibbonBigDropdown icon={TocIcon} label="Einfügen" disabled={!editor}>
            {(close) => (
              <div className="rb-menu">
                <button
                  type="button"
                  className="rb-menu-item rb-menu-toc"
                  disabled={state.toc}
                  onClick={() => {
                    close();
                    editor?.chain().focus().insertTableOfContents().run();
                  }}
                >
                  <TocIcon size={16} />
                  <span>
                    Automatische Tabelle
                    <small>{state.toc ? "Das Dokument hat schon ein Inhaltsverzeichnis" : "Aus den Überschriften 1 bis 3, mit Seitenzahlen"}</small>
                  </span>
                </button>
                <div className="rb-menu-sep" />
                <button
                  type="button"
                  className="rb-menu-item"
                  disabled={!state.toc}
                  onClick={() => {
                    close();
                    editor?.chain().focus().removeTableOfContents().run();
                  }}
                >
                  <Trash2 size={14} /> <span>Inhaltsverzeichnis entfernen</span>
                </button>
              </div>
            )}
          </RibbonBigDropdown>
          <div className="rb-stack">
            <RibbonTextDropdown icon={ListPlus} label="Ebene festlegen" disabled={!editor || !state.canText}>
              {(close) => (
                <div className="rb-menu">
                  {LEVELS.map((l) => (
                    <button
                      key={l.level}
                      type="button"
                      className={`rb-menu-item${state.level === l.level ? " on" : ""}`}
                      onClick={() => {
                        close();
                        if (!editor) return;
                        const chain = editor.chain().focus();
                        if (l.level === 0) resetParaFormat(chain.setParagraph()).run();
                        else resetParaFormat(chain.setHeading({ level: l.level })).run();
                      }}
                    >
                      <span>{l.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </RibbonTextDropdown>
            <RibbonTextButton icon={RefreshCw} label="Aktualisieren" disabled={!editor || !state.toc} onClick={() => editor?.commands.refreshPagination()} />
          </div>
        </div>
      </RibbonGroup>

      <RibbonGroup label="Fußnoten">
        <NoteGallery editor={editor} writing={writing} styles={styles} onStyles={onStyles} numbering={numbering} />
      </RibbonGroup>

      <RibbonGroup label="Abbildungen">
        <div className="rb-row">
          <RibbonBigDropdown icon={Captions} label="Beschriftung" disabled={!editor}>
            {(close) => (
              <div className="rb-menu">
                {CAPTION_LABELS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    className="rb-menu-item rb-menu-toc"
                    onClick={() => {
                      close();
                      editor?.chain().focus().insertCaption(label).run();
                    }}
                  >
                    <Captions size={16} />
                    <span>
                      {label}
                      <small>{`Fügt „${label} 1: “ unter dem aktuellen Absatz ein; die Zahl zählt sich selbst`}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </RibbonBigDropdown>
          <div className="rb-stack">
            <RibbonTextDropdown icon={Images} label="Abbildungsverzeichnis" disabled={!editor}>
              {(close) => (
                <div className="rb-menu">
                  {CAPTION_LABELS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      className="rb-menu-item rb-menu-toc"
                      disabled={lists.includes(label)}
                      onClick={() => {
                        close();
                        editor?.chain().focus().insertCaptionList(label).run();
                      }}
                    >
                      <Images size={16} />
                      <span>
                        {captionListTitle(label)}
                        <small>{lists.includes(label) ? "Das Dokument hat es schon" : `Listet alle Beschriftungen „${label}“ mit Seitenzahlen auf`}</small>
                      </span>
                    </button>
                  ))}
                  {lists.length > 0 && <div className="rb-menu-sep" />}
                  {lists.map((label) => (
                    <button
                      key={label}
                      type="button"
                      className="rb-menu-item"
                      onClick={() => {
                        close();
                        editor?.chain().focus().removeCaptionList(label).run();
                      }}
                    >
                      <Trash2 size={14} /> <span>{captionListTitle(label)} entfernen</span>
                    </button>
                  ))}
                </div>
              )}
            </RibbonTextDropdown>
          </div>
        </div>
      </RibbonGroup>
    </>
  );
}
