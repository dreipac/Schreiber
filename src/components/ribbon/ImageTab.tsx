import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { Maximize2, RotateCcw } from "lucide-react";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { RibbonGroup, RibbonRow, RibbonTextButton } from "./RibbonParts";

const PX_PER_CM = 96 / 2.54;

interface ImageInfo {
  width: number;
  height: number;
  naturalWidth: number | null;
  alt: string;
}

/** Das markierte Bild, oder null */
function selectedImage(editor: Editor | null): ImageInfo | null {
  if (!editor || !editor.isActive("image")) return null;
  const a = editor.getAttributes("image");
  return { width: a.width, height: a.height, naturalWidth: a.naturalWidth ?? null, alt: a.alt ?? "" };
}

const cm = (px: number) => (Math.round((px / PX_PER_CM) * 100) / 100).toString().replace(".", ",");

/** Eingabefeld mit Zahl; übernimmt den Wert beim Verlassen oder mit Enter */
function NumberField({ value, label, onCommit }: { value: string; label: string; onCommit: (text: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      className="rb-input"
      aria-label={label}
      value={text}
      inputMode="decimal"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onCommit(text)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onCommit(text);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/** Reiter "Bild": erscheint, solange ein Bild markiert ist */
export function ImageTab({ editor, setup }: { editor: Editor | null; setup: PageSetup }) {
  const info = useEditorState({ editor, selector: ({ editor }) => selectedImage(editor) });
  const contentWidth = twipsToPx(setup.width - setup.marginLeft - setup.marginRight);
  if (!editor || !info) return null;

  const setWidthPx = (px: number) => editor.chain().focus().setImageWidth(px).run();

  return (
    <>
      <RibbonGroup label="Größe">
        <RibbonRow>
          <span className="rb-field-label">Breite</span>
          <NumberField
            label="Breite in Zentimetern"
            value={cm(info.width)}
            onCommit={(t) => {
              const v = parseFloat(t.replace(",", "."));
              if (Number.isFinite(v) && v > 0) setWidthPx(v * PX_PER_CM);
            }}
          />
          <span className="rb-static">cm</span>
        </RibbonRow>
        <RibbonRow>
          <span className="rb-field-label">Höhe</span>
          <span className="rb-static rb-readout">{cm(info.height)} cm</span>
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Anpassen">
        <RibbonRow>
          <RibbonTextButton icon={RotateCcw} label="Originalgröße" disabled={!info.naturalWidth} onClick={() => info.naturalWidth && setWidthPx(info.naturalWidth)} />
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={Maximize2} label="Auf Textbreite" onClick={() => setWidthPx(contentWidth)} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Alternativtext">
        <span className="rb-field-label">Alternativtext</span>
        <RibbonRow>
          <input
            className="rb-input rb-alt"
            aria-label="Alternativtext"
            placeholder="Beschreibung für Screenreader"
            defaultValue={info.alt}
            key={info.alt}
            onBlur={(e) => {
              if (e.target.value !== info.alt) editor.chain().updateAttributes("image", { alt: e.target.value }).run();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
          />
        </RibbonRow>
      </RibbonGroup>
    </>
  );
}
