import { useEditorState, type Editor } from "@tiptap/react";
import { Crop, Maximize2, Move, RotateCcw, Scan } from "lucide-react";
import { cleanCrop } from "../../editor/crop";
import { croppingPos } from "../../editor/extensions/Images";
import { floatImage } from "../../editor/extensions/Shapes";
import { twipsToPx, type PageSetup } from "../../editor/page";
import { NumberField } from "./NumberField";
import { RibbonBigButton, RibbonGroup, RibbonRow, RibbonStack, RibbonTextButton } from "./RibbonParts";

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
      <RibbonGroup label="Zuschneiden">
        <div className="rb-row">
          {/* data-crop-keep: der Klick hier soll nicht als "daneben geklickt" gelten */}
          <span data-crop-keep="">
            <RibbonBigButton icon={Crop} label="Zuschneiden" active={info.cropping} onClick={() => (info.cropping ? editor.chain().focus().endCrop(true).run() : editor.chain().focus().startCrop().run())} />
          </span>
          <RibbonStack>
            <RibbonTextButton icon={Scan} label="Zurücksetzen" disabled={!info.cropped || info.cropping} onClick={() => editor.chain().focus().resetCrop().run()} />
          </RibbonStack>
        </div>
      </RibbonGroup>

      <RibbonGroup label="Größe">
        <div className="rb-row">
          <RibbonStack>
            <label className="unit-box">
              <span className="unit-label">Breite</span>
              <NumberField
                className="unit-input"
                label="Breite in Zentimetern"
                value={cm(info.width)}
                onCommit={(t) => {
                  const v = parseFloat(t.replace(",", "."));
                  if (Number.isFinite(v) && v > 0) setWidthPx(v * PX_PER_CM);
                }}
              />
              <span className="unit-suffix">cm</span>
            </label>
            <div className="unit-box readout" title="Die Höhe folgt der Breite">
              <span className="unit-label">Höhe</span>
              <span className="unit-input rb-readout">{cm(info.height)}</span>
              <span className="unit-suffix">cm</span>
            </div>
          </RibbonStack>
          <RibbonStack>
            <RibbonTextButton icon={RotateCcw} label="Originalgröße" disabled={!info.naturalWidth} onClick={() => info.naturalWidth && setWidthPx(info.naturalWidth * info.shown)} />
            <RibbonTextButton icon={Maximize2} label="Auf Textbreite" onClick={() => setWidthPx(contentWidth)} />
          </RibbonStack>
        </div>
      </RibbonGroup>

      <RibbonGroup label="Anordnen">
        <RibbonBigButton
          icon={Move}
          label="Frei verschieben"
          title="Frei verschiebbar machen"
          disabled={!info.top || info.cropping}
          onClick={() => floatImage(editor.view, { left: twipsToPx(setup.marginLeft), width: contentWidth })}
        />
      </RibbonGroup>

      <RibbonGroup label="Alternativtext">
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
