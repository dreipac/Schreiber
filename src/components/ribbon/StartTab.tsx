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
  ArrowRightToLine,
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
import { AUTO_COLOR } from "../../editor/colors";
import { DEFAULT_TEXT_SIZE, textAlignOf, type Shape } from "../../editor/shapes";
import { DOC_FONTS, findFont, fontCss, stepSize } from "../../editor/fonts";
import type { DocStyles } from "../../editor/styles";
import { Select } from "../ui/Select";
import { RibbonBigButton, RibbonButton, RibbonGroup, RibbonRow } from "./RibbonParts";
import { SaveIcon } from "./SaveIcon";
import { FontColorButton } from "./FontColorButton";
import { HighlightButton } from "./HighlightButton";
import { SizeBox } from "./SizeBox";
import { StyleGallery } from "./StyleGallery";
import type { NoteNumberingSetting } from "../notes/NoteStyleParts";
import { useRibbonState, type Align } from "./useRibbonState";

const FONT_OPTIONS = DOC_FONTS.map((f) => ({ value: f.name, label: f.name }));

const ALIGNMENTS: { id: Align; label: string; shortcut: string; icon: typeof AlignLeft }[] = [
  { id: "left", label: "Linksbündig", shortcut: "Strg+Umschalt+L", icon: AlignLeft },
  { id: "center", label: "Zentriert", shortcut: "Strg+Umschalt+E", icon: AlignCenter },
  { id: "right", label: "Rechtsbündig", shortcut: "Strg+Umschalt+R", icon: AlignRight },
  { id: "justify", label: "Blocksatz", shortcut: "Strg+Umschalt+J", icon: AlignJustify },
];

/** Die markierte Form, die Text tragen kann: "Start" wirkt dann auf ihren Text statt auf den Text des Dokuments */
export interface ShapeTextTarget {
  shape: Shape;
  /** Ändert die ganze Form */
  change: (patch: Partial<Shape>) => void;
  /** Der Editor ihres Textes, solange er bearbeitet wird: dann gilt die Schrift für die Markierung darin */
  editing: Editor | null;
}

/** Die Gruppen des Reiters "Start": Speichern, Verlauf, Schriftart, Absatz, Formatvorlagen */
export function StartTab({ onTabs, onSave, editor, styles, onStyles, noteStyle, numbering, shapeText }: { onTabs: () => void; onSave: () => void; editor: Editor | null; styles: DocStyles; onStyles: (styles: DocStyles) => void; noteStyle: "footnote" | "endnote" | null; numbering: NoteNumberingSetting; shapeText?: ShapeTextTarget | null }) {
  // Worauf sich Schrift und Verlauf beziehen: beim Bearbeiten des Textes einer Form ihr eigener Editor
  const active = shapeText?.editing ?? editor;
  const state = useRibbonState(active);
  // Eine Form kennt Größe, Fett, Kursiv, Farbe (auch für einzelne Stellen) und eine Ausrichtung für alles. Der Rest ist dann aus
  const inShape = !!shapeText;
  /** Form markiert, Text nicht in Bearbeitung: die Schrift gilt für die ganze Form */
  const whole = shapeText && !shapeText.editing ? shapeText : null;
  const text = shapeText?.shape;
  const off = { underline: false, strike: false, subscript: false, superscript: false, highlight: null, bulletList: false, orderedList: false, blocks: false, canSink: false, canLift: false };
  const s = !text
    ? state
    : whole
      ? { ...state, ...off, family: styles.paragraph.fontFamily, size: text.textSize ?? DEFAULT_TEXT_SIZE, bold: !!text.textBold, italic: !!text.textItalic, color: text.textColor ?? AUTO_COLOR, align: textAlignOf(text) as Align }
      : { ...state, ...off, color: state.color ?? text.textColor ?? AUTO_COLOR, align: textAlignOf(text) as Align };
  const run = (fn: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => {
    if (active) fn(active.chain().focus()).run();
  };
  // view.focus statt commands.focus: das würde zur Schreibmarke rollen, weg von der Form
  const focusEditor = () => (whole ? editor?.view.focus() : active?.commands.focus());

  const setAlign = (a: Align) => (shapeText ? a !== "justify" && shapeText.change({ textAlign: a }) : run((c) => (a === "left" ? c.unsetTextAlign() : c.setTextAlign(a))));
  const setSize = (pt: number) => (whole ? whole.change({ textSize: pt }) : run((c) => c.setDocFontSize(pt)));

  return (
    <>
      <RibbonGroup label="Speichern" plain>
        <RibbonBigButton icon={SaveIcon} label="Speichern" shortcut="Strg+S" onClick={onSave} />
      </RibbonGroup>

      <RibbonGroup label="Verlauf" plain line>
        <RibbonRow>
          <RibbonButton icon={Undo2} label="Rückgängig" shortcut="Strg+Z" disabled={!s.canUndo} onClick={() => run((c) => c.undo())} />
        </RibbonRow>
        <RibbonRow>
          <RibbonButton icon={Redo2} label="Wiederholen" shortcut="Strg+Y" disabled={!s.canRedo} onClick={() => run((c) => c.redo())} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Schrift" plain>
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
            disabled={inShape}
            onChange={(name) => run((c) => c.setDocFont(name))}
          />
          <SizeBox value={s.size} onCommit={setSize} onDone={focusEditor} />
          <RibbonButton icon={AArrowUp} label="Schrift vergrößern" shortcut="Strg+Umschalt+>" onClick={() => setSize(stepSize(s.size, 1))} />
          <RibbonButton icon={AArrowDown} label="Schrift verkleinern" shortcut="Strg+Umschalt+<" onClick={() => setSize(stepSize(s.size, -1))} />
        </RibbonRow>
        <RibbonRow>
          <RibbonButton icon={Bold} label="Fett" shortcut="Strg+B" active={s.bold} onClick={() => (whole ? whole.change({ textBold: !s.bold || undefined }) : run((c) => c.toggleEmphasis("bold")))} />
          <RibbonButton icon={Italic} label="Kursiv" shortcut="Strg+I" active={s.italic} onClick={() => (whole ? whole.change({ textItalic: !s.italic || undefined }) : run((c) => c.toggleEmphasis("italic")))} />
          <RibbonButton icon={Underline} label="Unterstrichen" disabled={inShape} shortcut="Strg+U" active={s.underline} onClick={() => run((c) => c.toggleUnderline())} />
          <RibbonButton icon={Strikethrough} label="Durchgestrichen" disabled={inShape} active={s.strike} onClick={() => run((c) => c.toggleStrike())} />
          <RibbonButton icon={Subscript} label="Tiefgestellt" disabled={inShape} shortcut="Strg+#" active={s.subscript} onClick={() => run((c) => c.toggleSubscript())} />
          <RibbonButton icon={Superscript} label="Hochgestellt" disabled={inShape} shortcut="Strg++" active={s.superscript} onClick={() => run((c) => c.toggleSuperscript())} />
          <HighlightButton current={s.highlight} disabled={!editor || inShape} onPick={(color) => run((c) => c.setHighlight(color))} />
          <FontColorButton current={s.color} disabled={!editor} onPick={(color) => (whole ? whole.change({ textColor: color && color !== AUTO_COLOR ? color : undefined }) : run((c) => c.setDocColor(color)))} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Absatz" plain>
        <RibbonRow>
          <RibbonButton icon={List} label="Aufzählung" shortcut="Strg+Umschalt+8" active={s.bulletList} disabled={!s.blocks} onClick={() => run((c) => c.toggleBulletList())} />
          <RibbonButton icon={ListOrdered} label="Nummerierung" shortcut="Strg+Umschalt+7" active={s.orderedList} disabled={!s.blocks} onClick={() => run((c) => c.toggleOrderedList())} />
          <RibbonButton icon={IndentDecrease} label="Einzug verkleinern" shortcut="Umschalt+Tab" disabled={!s.canLift} onClick={() => run((c) => c.liftListItem("listItem"))} />
          <RibbonButton icon={IndentIncrease} label="Einzug vergrößern" shortcut="Tab" disabled={!s.canSink} onClick={() => run((c) => c.sinkListItem("listItem"))} />
        </RibbonRow>
        <RibbonRow>
          {ALIGNMENTS.map((a) => (
            <RibbonButton key={a.id} icon={a.icon} label={a.label} shortcut={a.shortcut} active={s.align === a.id} disabled={inShape && a.id === "justify"} onClick={() => setAlign(a.id)} />
          ))}
          <RibbonButton icon={ArrowRightToLine} label="Tabstopps festlegen …" disabled={inShape || !active?.commands.changeTabStops} onClick={onTabs} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Formatvorlagen" plain>
        <StyleGallery editor={inShape ? null : editor} current={noteStyle ?? s.style} styles={styles} onStyles={onStyles} numbering={numbering} />
      </RibbonGroup>
    </>
  );
}
