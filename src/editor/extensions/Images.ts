import type { Editor } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { NodeSelection, Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { CROP_HANDLES, NO_CROP, cleanCrop, croppedSize, dragCrop, type Crop, type CropHandle } from "../crop";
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
      /** Zeigt beim markierten Bild die Griffe zum Zuschneiden */
      startCrop: () => ReturnType;
      /** Beendet das Zuschneiden; apply = false verwirft die Änderung */
      endCrop: (apply: boolean) => ReturnType;
      /** Zeigt wieder das ganze Bild */
      resetCrop: () => ReturnType;
    };
  }
}

export interface DocImageOptions {
  /** Breite des Textes in px, damit ein Bild nicht breiter gezogen werden kann */
  getMaxWidth: () => number;
  /** Meldet, wenn ein Bild nicht eingefügt werden konnte */
  onError: (message: string) => void;
}

/** Stelle des Bildes, das gerade zugeschnitten wird */
export const cropKey = new PluginKey<number | null>("imageCrop");

export const croppingPos = (state: EditorState): number | null => cropKey.getState(state) ?? null;

interface CropStorage {
  /** Der Zuschnitt, wie er beim Ziehen gerade steht; ins Dokument kommt er erst beim Beenden */
  pending: Crop | null;
}

export const DocImage = Image.extend<DocImageOptions, CropStorage>({
  inline: false,
  group: "block",
  atom: true,
  draggable: true,

  addOptions() {
    return { ...this.parent?.(), allowBase64: true, getMaxWidth: () => 600, onError: () => undefined };
  },

  addStorage() {
    return { pending: null };
  },

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      width: { default: null },
      height: { default: null },
      naturalWidth: { default: null },
      naturalHeight: { default: null },
      crop: {
        default: null,
        parseHTML: (el) => {
          try {
            return cleanCrop(JSON.parse(el.getAttribute("data-crop") ?? "null"));
          } catch {
            return null;
          }
        },
      },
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
      startCrop:
        () =>
        ({ state, dispatch }) => {
          const sel = state.selection as { node?: { type: { name: string } }; from: number };
          if (sel.node?.type.name !== "image") return false;
          this.storage.pending = null;
          dispatch?.(state.tr.setMeta(cropKey, sel.from));
          return true;
        },
      endCrop:
        (apply: boolean) =>
        ({ state, tr, dispatch }) => {
          const pos = croppingPos(state);
          if (pos === null) return false;
          const node = state.doc.nodeAt(pos);
          const pending = this.storage.pending;
          if (dispatch) {
            tr.setMeta(cropKey, -1);
            if (apply && pending && node) {
              const size = croppedSize(node.attrs.width, node.attrs.height, cleanCrop(node.attrs.crop), pending);
              const fitted = fitToWidth(size.width, size.height, this.options.getMaxWidth());
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, crop: cleanCrop(pending), width: round(fitted.width), height: round(fitted.height) });
              tr.setSelection(NodeSelection.create(tr.doc, pos));
            }
            this.storage.pending = null;
          }
          return true;
        },
      resetCrop:
        () =>
        ({ state, tr, dispatch }) => {
          const sel = state.selection as { node?: { type: { name: string }; attrs: Record<string, number> }; from: number };
          if (sel.node?.type.name !== "image" || !cleanCrop(sel.node.attrs.crop)) return false;
          const { width, height, crop } = sel.node.attrs;
          const size = croppedSize(width, height, cleanCrop(crop), NO_CROP);
          const fitted = fitToWidth(size.width, size.height, this.options.getMaxWidth());
          dispatch?.(tr.setNodeMarkup(sel.from, undefined, { ...sel.node.attrs, crop: null, width: round(fitted.width), height: round(fitted.height) }).setSelection(NodeSelection.create(tr.doc, sel.from)));
          return true;
        },
    };
  },

  renderHTML({ node }) {
    const { src, alt, width, height, naturalWidth, naturalHeight } = node.attrs;
    const crop = cleanCrop(node.attrs.crop);
    const img = { src, alt, width, height, naturalwidth: naturalWidth, naturalheight: naturalHeight, ...(crop ? { "data-crop": JSON.stringify(crop) } : {}) };
    return ["div", { class: "img-block", "data-align": node.attrs.textAlign ?? "left" }, ["span", { class: "img-box" }, ["img", img]]];
  },

  parseHTML() {
    return [{ tag: "img[src]" }];
  },

  addNodeView() {
    const options = this.options;
    const storage = this.storage;
    return ({ node: initial, editor, getPos, decorations }) => {
      let node = initial;
      const dom = document.createElement("div");
      dom.className = "img-block";
      const box = document.createElement("span");
      box.className = "img-box";
      // Der Ausschnitt: so groß wie das Bild auf der Seite, das ganze Bild liegt darin verschoben
      const frame = document.createElement("span");
      frame.className = "img-frame";
      const img = document.createElement("img");
      img.draggable = false;
      frame.append(img);
      const handle = document.createElement("i");
      handle.className = "img-handle";
      handle.title = "Größe ändern";
      box.append(frame, handle);
      dom.append(box);

      /** Zeigt das Bild in dieser Größe (beim Ziehen am Griff noch nicht die aus dem Dokument) */
      const layout = (width: number, height: number) => {
        const crop = cleanCrop(node.attrs.crop) ?? NO_CROP;
        const fullWidth = width / (1 - crop.l - crop.r);
        const fullHeight = height / (1 - crop.t - crop.b);
        frame.style.width = `${width}px`;
        frame.style.height = `${height}px`;
        img.style.width = `${fullWidth}px`;
        img.style.height = `${fullHeight}px`;
        img.style.left = `${-crop.l * fullWidth}px`;
        img.style.top = `${-crop.t * fullHeight}px`;
      };

      const apply = () => {
        const { src, alt, width, height, textAlign } = node.attrs;
        if (img.getAttribute("src") !== (src ?? "")) img.src = src ?? "";
        img.alt = alt ?? "";
        layout(width, height);
        dom.dataset.align = textAlign ?? "left";
      };
      apply();

      // ---- Zuschneiden

      let cropUi: HTMLElement | null = null;
      let stopCrop: (() => void) | null = null;

      const startCropUi = () => {
        const { src, width, height } = node.attrs as { src: string; width: number; height: number };
        const before = cleanCrop(node.attrs.crop) ?? NO_CROP;
        const fullWidth = width / (1 - before.l - before.r);
        const fullHeight = height / (1 - before.t - before.b);
        let crop = before;

        const root = document.createElement("span");
        root.className = "img-crop";
        root.style.left = `${-before.l * fullWidth}px`;
        root.style.top = `${-before.t * fullHeight}px`;
        root.style.width = `${fullWidth}px`;
        root.style.height = `${fullHeight}px`;
        // Das ganze Bild blass, der Ausschnitt darüber in voller Stärke
        const ghost = document.createElement("img");
        ghost.className = "img-crop-ghost";
        ghost.src = src;
        const view = document.createElement("span");
        view.className = "img-crop-view";
        const bright = document.createElement("img");
        bright.src = src;
        view.append(bright);
        const rect = document.createElement("span");
        rect.className = "img-crop-rect";
        for (const image of [ghost, bright]) {
          image.draggable = false;
          image.style.width = `${fullWidth}px`;
          image.style.height = `${fullHeight}px`;
        }

        const paint = () => {
          const left = crop.l * fullWidth;
          const top = crop.t * fullHeight;
          for (const el of [view, rect]) {
            el.style.left = `${left}px`;
            el.style.top = `${top}px`;
            el.style.width = `${(1 - crop.l - crop.r) * fullWidth}px`;
            el.style.height = `${(1 - crop.t - crop.b) * fullHeight}px`;
          }
          bright.style.left = `${-left}px`;
          bright.style.top = `${-top}px`;
        };
        paint();

        for (const name of CROP_HANDLES) {
          const grip = document.createElement("i");
          grip.className = `crop-handle ${name}`;
          grip.addEventListener("mousedown", (event) => drag(event, name));
          rect.append(grip);
        }

        const drag = (event: MouseEvent, name: CropHandle) => {
          event.preventDefault();
          event.stopPropagation();
          const scale = layoutScale(dom) || 1;
          const from = crop;
          const move = (e: MouseEvent) => {
            crop = dragCrop(from, name, (e.clientX - event.clientX) / scale, (e.clientY - event.clientY) / scale, fullWidth, fullHeight);
            storage.pending = crop;
            paint();
          };
          const up = () => {
            window.removeEventListener("mousemove", move);
            window.removeEventListener("mouseup", up);
          };
          window.addEventListener("mousemove", move);
          window.addEventListener("mouseup", up);
        };

        root.append(ghost, view, rect);
        box.append(root);
        box.classList.add("cropping");
        cropUi = root;

        // Ein Klick außerhalb übernimmt den Zuschnitt (nicht der Knopf "Zuschneiden": er tut das selbst)
        const outside = (e: MouseEvent) => {
          const target = e.target as Element;
          if (!root.contains(target) && !target.closest("[data-crop-keep]")) editor.commands.endCrop(true);
        };
        // Eingabe übernimmt den Zuschnitt, Esc verwirft ihn (wie in Word); vor allen Tasten des Textes
        const key = (e: KeyboardEvent) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          editor.commands.endCrop(e.key === "Enter");
        };
        window.addEventListener("mousedown", outside, true);
        window.addEventListener("keydown", key, true);
        stopCrop = () => {
          window.removeEventListener("mousedown", outside, true);
          window.removeEventListener("keydown", key, true);
        };
      };

      const endCropUi = () => {
        stopCrop?.();
        stopCrop = null;
        cropUi?.remove();
        cropUi = null;
        box.classList.remove("cropping");
      };

      const sync = (decos: readonly { spec: { crop?: boolean } }[]) => {
        const cropping = decos.some((d) => d.spec.crop);
        if (cropping && !cropUi) startCropUi();
        else if (!cropping && cropUi) endCropUi();
      };
      sync(decorations);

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
          layout(current, current * ratio);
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
        update(updated, decos) {
          if (updated.type !== node.type) return false;
          node = updated;
          apply();
          sync(decos);
          return true;
        },
        selectNode: () => box.classList.add("selected"),
        deselectNode: () => box.classList.remove("selected"),
        // Die Maus gehört den Griffen, nicht dem Editor
        stopEvent: (e: Event) => e.target === handle || (cropUi?.contains(e.target as Node) ?? false),
        ignoreMutation: () => true,
        destroy: endCropUi,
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
      new Plugin<number | null>({
        key: cropKey,
        state: {
          init: () => null,
          apply(tr, value, _old, state) {
            const meta = tr.getMeta(cropKey) as number | undefined;
            if (meta !== undefined) return meta < 0 ? null : meta;
            if (value === null) return null;
            const pos = tr.mapping.map(value);
            return state.doc.nodeAt(pos)?.type.name === "image" ? pos : null;
          },
        },
        props: {
          decorations(state) {
            const pos = croppingPos(state);
            const node = pos === null ? null : state.doc.nodeAt(pos);
            return pos === null || !node ? null : DecorationSet.create(state.doc, [Decoration.node(pos, pos + node.nodeSize, {}, { crop: true })]);
          },
        },
      }),
      new Plugin({
        props: {
          handlePaste: (_view, event) => take(Array.from(event.clipboardData?.files ?? [])),
          handleDrop: (_view, event) => take(Array.from(event.dataTransfer?.files ?? [])),
        },
      }),
    ];
  },
});
