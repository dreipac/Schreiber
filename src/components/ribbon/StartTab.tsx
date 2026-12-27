import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Underline,
  Undo2,
} from "lucide-react";
import { DOC_FONTS, findFont, fontCss, stepSize } from "../../editor/fonts";
import type { DocStyles } from "../../editor/styles";
import { Select } from "../ui/Select";
import { RibbonButton, RibbonGroup, RibbonRow } from "./RibbonParts";
import { SizeBox } from "./SizeBox";
import { StyleGallery } from "./StyleGallery";
import { useRibbonState, type Align } from "./useRibbonState";

const FONT_OPTIONS = DOC_FONTS.map((f) => ({ value: f.name, label: f.name }));

const ALIGNMENTS: { id: Align; label: string; shortcut: string; icon: typeof AlignLeft }[] = [
  { id: "left", label: "Linksbündig", shortcut: "Strg+Umschalt+L", icon: AlignLeft },
  { id: "center", label: "Zentriert", shortcut: "Strg+Umschalt+E", icon: AlignCenter },
  { id: "right", label: "Rechtsbündig", shortcut: "Strg+Umschalt+R", icon: AlignRight },
  { id: "justify", label: "Blocksatz", shortcut: "Strg+Umschalt+J", icon: AlignJustify },
];

/** Die Gruppen des Reiters "Start": Verlauf, Schriftart, Absatz, Formatvorlagen */
export function StartTab({ editor, styles, onStyles }: { editor: Editor | null; styles: DocStyles; onStyles: (styles: DocStyles) => void }) {
  const s = useRibbonState(editor);
  const run = (fn: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
    if (editor) fn(editor.chain().focus()).run();
  };
  const focusEditor = () => editor?.commands.focus();

  const setAlign = (a: Align) => run((c) => (a === "left" ? c.unsetTextAlign() : c.setTextAlign(a)));

  return (
    <>
      <RibbonGroup label="Verlauf">
        <RibbonRow>
          <RibbonButton icon={Undo2} label="Rückgängig" shortcut="Strg+Z" disabled={!s.canUndo} onClick={() => run((c) => c.undo())} />
          <RibbonButton icon={Redo2} label="Wiederholen" shortcut="Strg+Y" disabled={!s.canRedo} onClick={() => run((c) => c.redo())} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Schriftart">
        <RibbonRow>
          <Select
            size="sm"
            className="rb-font"
            ariaLabel="Schriftart"
            value={s.family}
            options={FONT_OPTIONS}
            menuWidth={200}
            optionStyle={(name) => ({ fontFamily: fontCss(findFont(name) ?? DOC_FONTS[0]), fontSize: "1rem" })}
            returnFocus={false}
            onChange={(name) => run((c) => c.setDocFont(name))}
          />
          <SizeBox value={s.size} onCommit={(pt) => run((c) => c.setDocFontSize(pt))} onDone={focusEditor} />
          <button
            type="button"
            className="rb-btn rb-aa"
            aria-label="Schrift vergrößern"
            title="Schrift vergrößern (Strg+Umschalt+>)"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run((c) => c.setDocFontSize(stepSize(s.size, 1)))}
          >
            <span className="rb-aa-big">A</span>
            <span className="rb-aa-arrow">▲</span>
          </button>
          <button
            type="button"
            className="rb-btn rb-aa"
            aria-label="Schrift verkleinern"
            title="Schrift verkleinern (Strg+Umschalt+<)"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run((c) => c.setDocFontSize(stepSize(s.size, -1)))}
          >
            <span className="rb-aa-small">A</span>
            <span className="rb-aa-arrow">▼</span>
          </button>
        </RibbonRow>
        <RibbonRow>
          <RibbonButton icon={Bold} label="Fett" shortcut="Strg+B" active={s.bold} onClick={() => run((c) => c.toggleEmphasis("bold"))} />
          <RibbonButton icon={Italic} label="Kursiv" shortcut="Strg+I" active={s.italic} onClick={() => run((c) => c.toggleEmphasis("italic"))} />
          <RibbonButton icon={Underline} label="Unterstrichen" shortcut="Strg+U" active={s.underline} onClick={() => run((c) => c.toggleUnderline())} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Absatz">
        <RibbonRow>
          <RibbonButton icon={List} label="Aufzählung" shortcut="Strg+Umschalt+8" active={s.bulletList} onClick={() => run((c) => c.toggleBulletList())} />
          <RibbonButton icon={ListOrdered} label="Nummerierung" shortcut="Strg+Umschalt+7" active={s.orderedList} onClick={() => run((c) => c.toggleOrderedList())} />
          <RibbonButton icon={IndentDecrease} label="Einzug verkleinern" shortcut="Umschalt+Tab" disabled={!s.canLift} onClick={() => run((c) => c.liftListItem("listItem"))} />
          <RibbonButton icon={IndentIncrease} label="Einzug vergrößern" shortcut="Tab" disabled={!s.canSink} onClick={() => run((c) => c.sinkListItem("listItem"))} />
        </RibbonRow>
        <RibbonRow>
          {ALIGNMENTS.map((a) => (
            <RibbonButton key={a.id} icon={a.icon} label={a.label} shortcut={a.shortcut} active={s.align === a.id} onClick={() => setAlign(a.id)} />
          ))}
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Formatvorlagen">
        <StyleGallery editor={editor} current={s.style} styles={styles} onStyles={onStyles} />
      </RibbonGroup>
    </>
  );
}
