import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { AlignHorizontalSpaceAround, AlignVerticalSpaceAround, Grid3x3, Rows3, SquareDashed } from "lucide-react";
import { DEFAULT_MARGINS, type CellMargins } from "../../editor/extensions/Tables";
import { gridlinesShown, setGridlines } from "../../editor/table/gridlines";
import { cellSize } from "../../editor/table/TableTools";
import { NumberField } from "./NumberField";
import { RibbonGroup, RibbonRow, useDropdown } from "./RibbonParts";
import { UnitBox } from "./UnitBox";

const PX_PER_CM = 96 / 2.54;
const TWIPS_PER_CM = 567;

const cm = (px: number) => (px / PX_PER_CM).toFixed(2).replace(".", ",");

const HORIZONTAL = [
  { id: "left", label: "links", x: 4 },
  { id: "center", label: "zentriert", x: 7 },
  { id: "right", label: "rechts", x: 10 },
] as const;
const VERTICAL = [
  { id: "top", label: "Oben", y: 5 },
  { id: "center", label: "Mitte", y: 8.5 },
  { id: "bottom", label: "Unten", y: 12 },
] as const;

/** Wie ist die Zelle an der Schreibmarke ausgerichtet? "vertikal waagrecht", z. B. "top left" */
function currentAlignment(editor: Editor): string {
  const vertical = (editor.getAttributes("tableCell").valign as string | null) ?? "top";
  const align = editor.getAttributes("paragraph").textAlign as string | null | undefined;
  return `${vertical} ${align === "center" || align === "right" ? align : "left"}`;
}

/** Die neun Ausrichtungen wie in Word: oben, Mitte, unten mal links, zentriert, rechts */
function AlignmentGrid({ editor, current }: { editor: Editor | null; current: string }) {
  return (
    <div className="rb-align" role="group" aria-label="Ausrichtung in der Zelle">
      {VERTICAL.map((v) =>
        HORIZONTAL.map((h) => {
          const label = `${v.label} ${h.label}`;
          const on = current === `${v.id} ${h.id}`;
          return (
            <button
              key={label}
              type="button"
              className={on ? "on" : ""}
              title={label}
              aria-label={label}
              aria-pressed={on}
              disabled={!editor}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().setCellAlignment(h.id, v.id).run()}
            >
              <svg width="18" height="17" viewBox="0 0 18 17" fill="none" stroke="currentColor" aria-hidden="true">
                <rect x="1.5" y="1.5" width="15" height="14" rx="2" opacity="0.45" />
                <path d={`M${h.x} ${v.y - 1}h4M${h.x + (h.id === "right" ? 1.5 : h.id === "center" ? 0.75 : 0)} ${v.y + 1}h2.5`} strokeWidth="1.3" />
              </svg>
            </button>
          );
        }),
      )}
    </div>
  );
}

const SIDES: { id: keyof CellMargins; label: string }[] = [
  { id: "top", label: "Oben" },
  { id: "bottom", label: "Unten" },
  { id: "left", label: "Links" },
  { id: "right", label: "Rechts" },
];

/** "Zellbegrenzungen": Abstand vom Zellrand zum Text, für alle Zellen der Tabelle */
function MarginsButton({ editor, margins }: { editor: Editor | null; margins: CellMargins }) {
  const { open, trigger, toggle, render } = useDropdown();
  const set = (next: CellMargins) => editor?.commands.setCellMargins(next);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`rb-btn rb-wide${open ? " active" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        disabled={!editor}
        title="Abstand vom Zellrand zum Text"
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
      >
        <SquareDashed size={16} strokeWidth={1.75} />
        <span>Abstände</span>
      </button>
      {render(
        <div className="rb-margins">
          <span className="rb-pop-title">Vom Zellrand zum Text, ganze Tabelle</span>
          <div className="rb-margin-fields">
            {SIDES.map((side) => (
              <UnitBox
                key={side.id}
                label={side.label}
                ariaLabel={`Abstand ${side.label.toLowerCase()} in cm`}
                unit="cm"
                step={0.05}
                min={0}
                max={3}
                value={Math.round((margins[side.id] / TWIPS_PER_CM) * 100) / 100}
                onCommit={(v) => set({ ...margins, [side.id]: Math.round(v * TWIPS_PER_CM) })}
              />
            ))}
          </div>
          <div className="rb-menu-sep" />
          <button type="button" className="rb-menu-item" onClick={() => set(DEFAULT_MARGINS)}>
            <span>Zurück auf den Word-Standard</span>
          </button>
        </div>,
      )}
    </>
  );
}

/** Zellgröße, Ausrichtung, Abstände und Gitternetzlinien im Reiter "Tabelle" */
export function CellLayout({ editor }: { editor: Editor | null }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor || !editor.isActive("table")) return null;
      const size = cellSize(editor.view);
      return {
        height: size ? cm(size.height) : "",
        width: size ? cm(size.width) : "",
        alignment: currentAlignment(editor),
        margins: (editor.getAttributes("table").cellMargins as CellMargins | null) ?? DEFAULT_MARGINS,
      };
    },
  });
  const [grid, setGrid] = useState(gridlinesShown);
  const apply = (text: string, command: (px: number) => void) => {
    const value = parseFloat(text.replace(",", "."));
    if (Number.isFinite(value) && value > 0) command(value * PX_PER_CM);
  };
  const distribute = (label: string, Icon: typeof Rows3, run: () => void) => (
    <button type="button" className="rb-btn" title={label} aria-label={label} disabled={!editor} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      <Icon size={16} strokeWidth={1.75} />
    </button>
  );

  return (
    <>
      <RibbonGroup label="Zellgröße">
        <RibbonRow>
          <span className="rb-field-label rb-short">Höhe</span>
          <NumberField label="Zeilenhöhe in Zentimetern" value={state?.height ?? ""} onCommit={(t) => apply(t, (px) => editor?.commands.setRowHeight(Math.round(px * 15) / 15))} />
          <span className="rb-static">cm</span>
          {distribute("Zeilen gleich hoch verteilen", AlignVerticalSpaceAround, () => editor?.chain().focus().distributeRows().run())}
        </RibbonRow>
        <RibbonRow>
          <span className="rb-field-label rb-short">Breite</span>
          <NumberField label="Spaltenbreite in Zentimetern" value={state?.width ?? ""} onCommit={(t) => apply(t, (px) => editor?.commands.setColumnWidth(px))} />
          <span className="rb-static">cm</span>
          {distribute("Spalten gleich breit verteilen", AlignHorizontalSpaceAround, () => editor?.chain().focus().distributeColumns().run())}
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Ausrichtung">
        <AlignmentGrid editor={editor} current={state?.alignment ?? ""} />
      </RibbonGroup>

      <RibbonGroup label="Abstände und Gitternetz">
        <RibbonRow>
          <MarginsButton editor={editor} margins={state?.margins ?? DEFAULT_MARGINS} />
        </RibbonRow>
        <RibbonRow>
          <button
            type="button"
            className={`rb-btn rb-wide${grid ? " active" : ""}`}
            aria-pressed={grid}
            title="Gitternetzlinien anzeigen: Zellen ohne Rahmen gestrichelt darstellen"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setGridlines(!grid);
              setGrid(!grid);
            }}
          >
            <Grid3x3 size={16} strokeWidth={1.75} />
            <span>Gitternetz</span>
          </button>
        </RibbonRow>
      </RibbonGroup>
    </>
  );
}
