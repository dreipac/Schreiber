import { useEditorState, type Editor } from "@tiptap/react";
import { Crop, Maximize2, Move, RotateCcw, Scan } from "lucide-react";
import { cleanCrop } from "../../editor/crop";
import { croppingPos } from "../../editor/extensions/Images";
import { floatImage } from "../../editor/extensions/Shapes";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { NumberField } from "./NumberField";
import { RibbonGroup, RibbonRow, RibbonTextButton } from "./RibbonParts";

const PX_PER_CM = 96 / 2.54;

interface ImageInfo {
  width: number;
  height: number;
  naturalWidth: number | null;
  alt: string;
  /** Anteil der Breite, der nach dem Zuschneiden noch zu sehen ist */
  shown: number;
  cropped: boolean;
  cropping: boolean;
  /** Das Bild steht im Text, nicht in einer Tabellenzelle: nur dann lässt es sich frei verschieben */
  top: boolean;
}

/** Das markierte Bild, oder null */
function selectedImage(editor: Editor | null): ImageInfo | null {
  if (!editor || !editor.isActive("image")) return null;
  const a = editor.getAttributes("image");
  const crop = cleanCrop(a.crop);
  return { width: a.width, height: a.height, naturalWidth: a.naturalWidth ?? null, alt: a.alt ?? "", shown: crop ? 1 - crop.l - crop.r : 1, cropped: crop !== null, cropping: croppingPos(editor.state) !== null, top: editor.state.doc.resolve(editor.state.selection.from).depth === 0 };
}

const cm = (px: number) => (Math.round((px / PX_PER_CM) * 100) / 100).toString().replace(".", ",");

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

      <RibbonGroup label="Zuschneiden">
        <RibbonRow>
          {/* data-crop-keep: der Klick hier soll nicht als "daneben geklickt" gelten */}
          <span data-crop-keep="">
            <RibbonTextButton icon={Crop} label="Zuschneiden" active={info.cropping} onClick={() => (info.cropping ? editor.chain().focus().endCrop(true).run() : editor.chain().focus().startCrop().run())} />
          </span>
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={Scan} label="Zurücksetzen" disabled={!info.cropped || info.cropping} onClick={() => editor.chain().focus().resetCrop().run()} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Anpassen">
        <RibbonRow>
          <RibbonTextButton icon={RotateCcw} label="Originalgröße" disabled={!info.naturalWidth} onClick={() => info.naturalWidth && setWidthPx(info.naturalWidth * info.shown)} />
        </RibbonRow>
        <RibbonRow>
          <RibbonTextButton icon={Maximize2} label="Auf Textbreite" onClick={() => setWidthPx(contentWidth)} />
        </RibbonRow>
      </RibbonGroup>

      <RibbonGroup label="Anordnen">
        <RibbonRow>
          <RibbonTextButton
            icon={Move}
            label="Frei verschiebbar"
            disabled={!info.top || info.cropping}
            onClick={() => floatImage(editor.view, { left: twipsToPx(setup.marginLeft), width: contentWidth })}
          />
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
