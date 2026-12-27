import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { AlignCenter, AlignLeft, AlignRight, Captions, Copy, Crop, Image as ImageIcon, Maximize2, RotateCcw, Scan, Scissors, Trash2 } from "lucide-react";
import { ContextMenu } from "../components/ContextMenu";
import type { CaptionTarget } from "../components/caption/CaptionDialog";
import { cleanCrop } from "./crop";
import { ImageError, fitToWidth, loadImageFile } from "./extensions/Images";

interface ImageMenuProps {
  editor: Editor | null;
  wrap: RefObject<HTMLDivElement | null>;
  /** Breite des Textes in px */
  maxWidth: number;
  onError?: (message: string) => void;
  /** "Beschriftung einfügen": öffnet den Dialog; die Beschriftung kommt hinter das Bild */
  onCaption: (target: CaptionTarget) => void;
}

/** Rechtsklick auf ein Bild: Ausschneiden, Kopieren, Zuschneiden, Größe, Ausrichtung */
export function ImageMenu({ editor, wrap, maxWidth, onError, onCaption }: ImageMenuProps) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setMenu(null), []);

  useEffect(() => {
    const root = wrap.current;
    if (!editor || !root) return;
    const onContext = (e: MouseEvent) => {
      const block = (e.target as Element).closest?.(".doc .img-block");
      if (!block || !editor.isEditable) return;
      let pos: number | null = null;
      editor.state.doc.descendants((node, at) => {
        if (node.type.name === "image" && editor.view.nodeDOM(at) === block) pos = at;
        return pos === null;
      });
      if (pos === null) return;
      e.preventDefault();
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
      editor.view.focus();
      setMenu({ x: e.clientX, y: e.clientY });
    };
    root.addEventListener("contextmenu", onContext);
    return () => root.removeEventListener("contextmenu", onContext);
  }, [editor, wrap]);

  /** Ein anderes Bild an dieselbe Stelle: die Breite bleibt, die Höhe folgt dem neuen Bild */
  const replace = async (chosen: File | undefined) => {
    if (!chosen || !editor || !editor.isActive("image")) return;
    try {
      const image = await loadImageFile(chosen);
      const width = editor.getAttributes("image").width || fitToWidth(image.width, image.height, maxWidth).width;
      editor
        .chain()
        .focus()
        .updateAttributes("image", { src: image.src, alt: image.alt, width, height: Math.round(((image.height * width) / image.width) * 100) / 100, naturalWidth: image.width, naturalHeight: image.height, crop: null })
        .run();
    } catch (e) {
      onError?.(e instanceof ImageError ? e.message : "Das Bild konnte nicht eingefügt werden.");
    }
  };

  const attrs = menu && editor?.isActive("image") ? editor.getAttributes("image") : null;
  const crop = attrs ? cleanCrop(attrs.crop) : null;
  const align: string = attrs?.textAlign ?? "left";

  const item = (label: string, Icon: typeof Copy, action: () => void, options: { disabled?: boolean; on?: boolean; hint?: string } = {}) => (
    <button
      type="button"
      role="menuitem"
      className={`rb-menu-item${options.on ? " on" : ""}`}
      disabled={options.disabled}
      onClick={() => {
        close();
        action();
      }}
    >
      <Icon size={14} /> <span>{label}</span>
      {options.hint && <span className="rb-menu-hint">{options.hint}</span>}
    </button>
  );

  return (
    <>
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/bmp,image/webp,image/svg+xml"
        hidden
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          void replace(chosen);
        }}
      />
      {editor && menu && attrs && (
        <ContextMenu x={menu.x} y={menu.y} onClose={close}>
          {item("Ausschneiden", Scissors, () => document.execCommand("cut"), { hint: "Strg+X" })}
          {item("Kopieren", Copy, () => document.execCommand("copy"), { hint: "Strg+C" })}
          <div className="rb-menu-sep" />
          {item("Beschriftung einfügen …", Captions, () => onCaption({ pos: editor.state.selection.to, align: align === "center" || align === "right" ? align : "left" }))}
          <div className="rb-menu-sep" />
          {item("Zuschneiden", Crop, () => editor.chain().focus().startCrop().run())}
          {crop && item("Zuschnitt zurücksetzen", Scan, () => editor.chain().focus().resetCrop().run())}
          {item("Bild ändern …", ImageIcon, () => file.current?.click())}
          {item("Originalgröße", RotateCcw, () => editor.chain().focus().setImageWidth(attrs.naturalWidth * (crop ? 1 - crop.l - crop.r : 1)).run(), { disabled: !attrs.naturalWidth })}
          {item("Auf Textbreite", Maximize2, () => editor.chain().focus().setImageWidth(maxWidth).run())}
          <div className="rb-menu-sep" />
          {item("Links", AlignLeft, () => editor.chain().focus().setTextAlign("left").run(), { on: align === "left" })}
          {item("Zentriert", AlignCenter, () => editor.chain().focus().setTextAlign("center").run(), { on: align === "center" })}
          {item("Rechts", AlignRight, () => editor.chain().focus().setTextAlign("right").run(), { on: align === "right" })}
          <div className="rb-menu-sep" />
          {item("Löschen", Trash2, () => editor.chain().focus().deleteSelection().run(), { hint: "Entf" })}
        </ContextMenu>
      )}
    </>
  );
}
