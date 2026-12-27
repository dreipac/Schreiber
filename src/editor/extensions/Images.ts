import type { Editor } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Plugin } from "@tiptap/pm/state";
import { layoutScale } from "../page";

/**
 * Bilder wie in Word: ein Bild steht allein in einem Absatz (in Word ein Bild "mit Text in Zeile", in einem eigenen
 * Absatz), ist links, zentriert oder rechts ausgerichtet und hat eine Größe in px. Die Bilddaten stehen als Data-URL im
 * Dokument, damit die Datei ein einziges Stück bleibt.
 *
 * Wie hoch die Zeile eines Bildes ist, bestimmt der Export (einfacher Zeilenabstand, siehe docx.ts); der Editor rechnet
 * mit denselben Maßen (siehe `.img-block` in editor.css).
 */

/** Formate, die Word in einer .docx speichern kann und die wir unverändert übernehmen */
const KEEP = ["image/png", "image/jpeg", "image/gif", "image/bmp"];
/** Größte Datei, die wir annehmen (bei mehr wird die Datei zu groß, um sie sinnvoll zu speichern) */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
/** Kleinste Kantenlänge beim Ziehen am Griff, in px */
const MIN_SIZE = 16;

export class ImageError extends Error {}

export interface LoadedImage {
  src: string;
  /** Natürliche Größe in px (bei 96 dpi) */
  width: number;
  height: number;
  alt: string;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new ImageError("Die Datei konnte nicht gelesen werden."));
    reader.readAsDataURL(file);
  });
}

function decode(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new ImageError("Das ist kein Bild, das Schreiber öffnen kann."));
    img.src = src;
  });
}

/**
 * Liest eine Bilddatei. PNG, JPEG, GIF und BMP bleiben unverändert; andere Formate, die der Browser anzeigen kann (WebP,
 * SVG, ...), werden in PNG umgewandelt, weil Word sie nicht alle kennt.
 */
export async function loadImageFile(file: File): Promise<LoadedImage> {
  if (file.size > MAX_IMAGE_BYTES) throw new ImageError("Das Bild ist größer als 25 MB.");
  if (!file.type.startsWith("image/")) throw new ImageError("Das ist keine Bilddatei.");
  let src = await readAsDataUrl(file);
  const img = await decode(src);
  let width = img.naturalWidth;
  let height = img.naturalHeight;
  if (!KEEP.includes(file.type)) {
    // SVG ohne Größenangabe meldet 0
    width = width || 300;
    height = height || 150;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(img, 0, 0, width, height);
    src = canvas.toDataURL("image/png");
  }
  if (!width || !height) throw new ImageError("Das Bild hat keine Größe.");
  return { src, width, height, alt: file.name.replace(/\.[^.]+$/, "") };
}

/** Größe beim Einfügen: Originalgröße, aber nicht breiter als der Text */
export function fitToWidth(width: number, height: number, maxWidth: number): { width: number; height: number } {
  if (width <= maxWidth) return { width, height };
  return { width: maxWidth, height: (height * maxWidth) / width };
}

/** Fügt ein gelesenes Bild an der Schreibmarke ein */
export function insertImage(editor: Editor, image: LoadedImage, maxWidth: number): boolean {
  const size = fitToWidth(image.width, image.height, maxWidth);
  return editor
    .chain()
    .focus()
    .insertContent({
      type: "image",
      attrs: { src: image.src, alt: image.alt, width: round(size.width), height: round(size.height), naturalWidth: image.width, naturalHeight: image.height },
    })
    .run();
}

const round = (n: number) => Math.round(n * 100) / 100;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    docImage: {
      /** Setzt die Breite des markierten Bildes; die Höhe folgt dem Seitenverhältnis */
      setImageWidth: (width: number) => ReturnType;
    };
  }
}

export interface DocImageOptions {
  /** Breite des Textes in px, damit ein Bild nicht breiter gezogen werden kann */
  getMaxWidth: () => number;
  /** Meldet, wenn ein Bild nicht eingefügt werden konnte */
  onError: (message: string) => void;
}

export const DocImage = Image.extend<DocImageOptions>({
  inline: false,
  group: "block",
  atom: true,
  draggable: true,

  addOptions() {
    return { ...this.parent?.(), allowBase64: true, getMaxWidth: () => 600, onError: () => undefined };
  },

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      width: { default: null },
      height: { default: null },
      naturalWidth: { default: null },
      naturalHeight: { default: null },
    };
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setImageWidth:
        (width: number) =>
        ({ state, dispatch }) => {
          const sel = state.selection as { node?: { type: { name: string }; attrs: Record<string, number> }; from: number };
          if (sel.node?.type.name !== "image") return false;
          const { width: w, height: h } = sel.node.attrs;
          if (!w || !h) return false;
          const max = this.options.getMaxWidth();
          const next = Math.min(max, Math.max(MIN_SIZE, width));
          dispatch?.(state.tr.setNodeMarkup(sel.from, undefined, { ...sel.node.attrs, width: round(next), height: round((h * next) / w) }));
          return true;
        },
    };
  },

  renderHTML({ node }) {
    const { src, alt, width, height } = node.attrs;
    return ["div", { class: "img-block", "data-align": node.attrs.textAlign ?? "left" }, ["span", { class: "img-box" }, ["img", { src, alt, width, height }]]];
  },

  parseHTML() {
    return [{ tag: "img[src]" }];
  },

  addNodeView() {
    const options = this.options;
    return ({ node: initial, editor, getPos }) => {
      let node = initial;
      const dom = document.createElement("div");
      dom.className = "img-block";
      const box = document.createElement("span");
      box.className = "img-box";
      const img = document.createElement("img");
      img.draggable = false;
      const handle = document.createElement("i");
      handle.className = "img-handle";
      handle.title = "Größe ändern";
      box.append(img, handle);
      dom.append(box);

      const apply = () => {
        const { src, alt, width, height, textAlign } = node.attrs;
        img.src = src ?? "";
        img.alt = alt ?? "";
        img.style.width = `${width}px`;
        img.style.height = `${height}px`;
        dom.dataset.align = textAlign ?? "left";
      };
      apply();

      // Am Griff ziehen: Breite folgt der Maus, die Höhe dem Seitenverhältnis
      handle.addEventListener("mousedown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const startX = event.clientX;
        // Die Maus bewegt sich in Bildschirm-px, die Breite des Bildes ist in Layout-px (Zoom der Ansicht)
        const scale = layoutScale(dom) || 1;
        const { width, height } = node.attrs as { width: number; height: number };
        const ratio = height / width;
        const max = options.getMaxWidth();
        let current = width;
        const move = (e: MouseEvent) => {
          current = Math.min(max, Math.max(MIN_SIZE, width + (e.clientX - startX) / scale));
          img.style.width = `${current}px`;
          img.style.height = `${current * ratio}px`;
        };
        const up = () => {
          window.removeEventListener("mousemove", move);
          window.removeEventListener("mouseup", up);
          const pos = getPos();
          if (typeof pos === "number") {
            editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, width: round(current), height: round(current * ratio) }));
          }
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
      });

      return {
        dom,
        update(updated) {
          if (updated.type !== node.type) return false;
          node = updated;
          apply();
          return true;
        },
        selectNode: () => box.classList.add("selected"),
        deselectNode: () => box.classList.remove("selected"),
        // Die Maus gehört dem Griff, nicht dem Editor
        stopEvent: (e: Event) => e.target === handle,
        ignoreMutation: () => true,
      };
    };
  },

  addProseMirrorPlugins() {
    const { onError, getMaxWidth } = this.options;
    const editor = this.editor;
    /** Fügt die Bilddateien aus einem Einfüge- oder Ziehvorgang ein; gibt zurück, ob es welche gab */
    const take = (files: File[] | null | undefined): boolean => {
      const images = Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
      if (images.length === 0) return false;
      void (async () => {
        for (const file of images) {
          try {
            insertImage(editor, await loadImageFile(file), getMaxWidth());
          } catch (e) {
            onError(e instanceof ImageError ? e.message : "Das Bild konnte nicht eingefügt werden.");
          }
        }
      })();
      return true;
    };
    return [
      new Plugin({
        props: {
          handlePaste: (_view, event) => take(Array.from(event.clipboardData?.files ?? [])),
          handleDrop: (_view, event) => take(Array.from(event.dataTransfer?.files ?? [])),
        },
      }),
    ];
  },
});
