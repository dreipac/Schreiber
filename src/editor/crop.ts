/**
 * Zuschneiden wie in Word: Das Bild bleibt ganz erhalten, gezeigt wird nur ein Ausschnitt. Die Werte sagen, welcher Anteil
 * (0 bis unter 1) der Breite bzw. Höhe an jeder Kante wegfällt, so wie a:srcRect in der Word-Datei.
 */
export interface Crop {
  l: number;
  t: number;
  r: number;
  b: number;
}

export const NO_CROP: Crop = { l: 0, t: 0, r: 0, b: 0 };

const part = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(v, 0.99) : 0);
const exact = (v: number) => Math.round(v * 100000) / 100000;

/** Der gültige Zuschnitt aus einem gespeicherten Wert; null, wenn nichts abgeschnitten ist */
export function cleanCrop(value: unknown): Crop | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<Crop>;
  const crop = { l: exact(part(v.l)), t: exact(part(v.t)), r: exact(part(v.r)), b: exact(part(v.b)) };
  if (crop.l + crop.r >= 0.999 || crop.t + crop.b >= 0.999) return null;
  return crop.l || crop.t || crop.r || crop.b ? crop : null;
}

export type CropHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const CROP_HANDLES: CropHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/**
 * Verschiebt die Kanten eines Griffs um dx/dy (px). fullWidth/fullHeight: Größe des ganzen Bildes. Es bleibt immer
 * mindestens min px stehen, und über den Rand des Bildes hinaus geht es nicht.
 */
export function dragCrop(crop: Crop, handle: CropHandle, dx: number, dy: number, fullWidth: number, fullHeight: number, min = 12): Crop {
  const next = { ...crop };
  const clamp = (v: number, other: number, full: number) => Math.min(Math.max(0, v), Math.max(0, 1 - other - min / full));
  if (handle.includes("w")) next.l = clamp(crop.l + dx / fullWidth, crop.r, fullWidth);
  if (handle.includes("e")) next.r = clamp(crop.r - dx / fullWidth, crop.l, fullWidth);
  if (handle.includes("n")) next.t = clamp(crop.t + dy / fullHeight, crop.b, fullHeight);
  if (handle.includes("s")) next.b = clamp(crop.b - dy / fullHeight, crop.t, fullHeight);
  return next;
}

/** Größe des Ausschnitts nach neuem Zuschnitt: das ganze Bild behält seinen Maßstab */
export function croppedSize(width: number, height: number, before: Crop | null, after: Crop): { width: number; height: number } {
  const b = before ?? NO_CROP;
  return { width: (width / (1 - b.l - b.r)) * (1 - after.l - after.r), height: (height / (1 - b.t - b.b)) * (1 - after.t - after.b) };
}
