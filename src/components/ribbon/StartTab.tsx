import type { Editor } from "@tiptap/react";
import {
  AArrowDown,
  AArrowUp,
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
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  Undo2,
} from "lucide-react";
import { DOC_FONTS, findFont, fontCss, stepSize } from "../../editor/fonts";
import type { DocStyles } from "../../editor/styles";
import { Select } from "../ui/Select";
import { RibbonButton, RibbonGroup, RibbonRow } from "./RibbonParts";
import { FontColorButton } from "./FontColorButton";
import { HighlightButton } from "./HighlightButton";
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
export function StartTab({ editor, styles, onStyles, noteStyle }: { editor: Editor | null; styles: DocStyles; onStyles: (styles: DocStyles) => void; noteStyle: "footnote" | "endnote" | null }) {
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
        </RibbonRow>
        <RibbonRow>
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
          <RibbonButton icon={AArrowUp} label="Schrift vergrößern" shortcut="Strg+Umschalt+>" onClick={() => run((c) => c.setDocFontSize(stepSize(s.size, 1)))} />
          <RibbonButton icon={AArrowDown} label="Schrift verkleinern" shortcut="Strg+Umschalt+<" onClick={() => run((c) => c.setDocFontSize(stepSize(s.size, -1)))} />
        </RibbonRow>
        <RibbonRow>
          <RibbonButton icon={Bold} label="Fett" shortcut="Strg+B" active={s.bold} onClick={() => run((c) => c.toggleEmphasis("bold"))} />
          <RibbonButton icon={Italic} label="Kursiv" shortcut="Strg+I" active={s.italic} onClick={() => run((c) => c.toggleEmphasis("italic"))} />
          <RibbonButton icon={Underline} label="Unterstrichen" shortcut="Strg+U" active={s.underline} onClick={() => run((c) => c.toggleUnderline())} />
          <RibbonButton icon={Strikethrough} label="Durchgestrichen" active={s.strike} onClick={() => run((c) => c.toggleStrike())} />
          <RibbonButton icon={Subscript} label="Tiefgestellt" shortcut="Strg+#" active={s.subscript} onClick={() => run((c) => c.toggleSubscript())} />
          <RibbonButton icon={Superscript} label="Hochgestellt" shortcut="Strg++" active={s.superscript} onClick={() => run((c) => c.toggleSuperscript())} />
          <HighlightButton current={s.highlight} disabled={!editor} onPick={(color) => run((c) => c.setHighlight(color))} />
          <FontColorButton current={s.color} disabled={!editor} onPick={(color) => run((c) => c.setDocColor(color))} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Absatz">
        <RibbonRow>
          <RibbonButton icon={List} label="Aufzählung" shortcut="Strg+Umschalt+8" active={s.bulletList} disabled={!s.blocks} onClick={() => run((c) => c.toggleBulletList())} />
          <RibbonButton icon={ListOrdered} label="Nummerierung" shortcut="Strg+Umschalt+7" active={s.orderedList} disabled={!s.blocks} onClick={() => run((c) => c.toggleOrderedList())} />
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
        <StyleGallery editor={editor} current={noteStyle ?? s.style} styles={styles} onStyles={onStyles} />
      </RibbonGroup>
    </>
  );
}
