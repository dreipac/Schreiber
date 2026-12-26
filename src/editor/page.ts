import type { CSSProperties } from "react";
import type { PageGeometry } from "./pagination/layout";

/**
 * Seitenmodell. Wie in Word-Dateien (und später in der .docx) gerechnet wird in Twips: 1 Twip = 1/20 Punkt,
 * 1 px (96 dpi) = 15 Twips. So treffen Ränder und Papiergröße ohne Rundungsfehler dieselben Werte wie Word.
 */
export const TWIPS_PER_PX = 15;
export const twipsToPx = (twips: number) => twips / TWIPS_PER_PX;

/** Abstand zwischen zwei Seiten in der Ansicht (nur Anzeige, kein Teil des Dokuments) */
export const PAGE_GAP_PX = 24;

export interface PageSetup {
  /** Alle Maße in Twips */
  width: number;
  height: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
}

/** DIN A4 hochkant, wie Word es schreibt */
export const A4 = { width: 11906, height: 16838 } as const;

export type MarginPresetId = "normal" | "narrow" | "moderate" | "wide";

export interface MarginPreset {
  id: MarginPresetId;
  label: string;
  /** Kurzbeschreibung für das Auswahlmenü */
  hint: string;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** 1 cm = 567 Twips; Word rechnet 2,54 cm = 1 Zoll = 1440 Twips */
export const MARGIN_PRESETS: MarginPreset[] = [
  { id: "normal", label: "Normal", hint: "2,54 cm", top: 1440, right: 1440, bottom: 1440, left: 1440 },
  { id: "narrow", label: "Schmal", hint: "1,27 cm", top: 720, right: 720, bottom: 720, left: 720 },
  { id: "moderate", label: "Mäßig", hint: "2,54 / 1,91 cm", top: 1440, right: 1080, bottom: 1440, left: 1080 },
  { id: "wide", label: "Breit", hint: "2,54 / 5,08 cm", top: 1440, right: 2880, bottom: 1440, left: 2880 },
];

export function pageSetupFromPreset(preset: MarginPreset): PageSetup {
  return { ...A4, marginTop: preset.top, marginRight: preset.right, marginBottom: preset.bottom, marginLeft: preset.left };
}

export const DEFAULT_PAGE_SETUP: PageSetup = pageSetupFromPreset(MARGIN_PRESETS[0]);

/** Welche Voreinstellung entspricht den Rändern? `null`, wenn keine. */
export function marginPresetOf(setup: PageSetup): MarginPresetId | null {
  const hit = MARGIN_PRESETS.find(
    (p) => p.top === setup.marginTop && p.right === setup.marginRight && p.bottom === setup.marginBottom && p.left === setup.marginLeft,
  );
  return hit?.id ?? null;
}

/** Maße für den Umbruch-Algorithmus, in px */
export function pageGeometry(setup: PageSetup): PageGeometry {
  return {
    pageHeight: twipsToPx(setup.height),
    gap: PAGE_GAP_PX,
    marginTop: twipsToPx(setup.marginTop),
    marginBottom: twipsToPx(setup.marginBottom),
  };
}

/** Höhe der Fläche für `pages` Seiten samt Lücken */
export function stackHeight(setup: PageSetup, pages: number) {
  return pages * twipsToPx(setup.height) + (pages - 1) * PAGE_GAP_PX;
}

/** CSS-Variablen, mit denen Seite, Ränder und Seitenzahl in die Stile (editor.css) kommen */
export function pageCssVars(setup: PageSetup, pages: number): CSSProperties {
  return {
    "--page-w": `${twipsToPx(setup.width)}px`,
    "--page-h": `${twipsToPx(setup.height)}px`,
    "--page-gap": `${PAGE_GAP_PX}px`,
    "--m-top": `${twipsToPx(setup.marginTop)}px`,
    "--m-right": `${twipsToPx(setup.marginRight)}px`,
    "--m-bottom": `${twipsToPx(setup.marginBottom)}px`,
    "--m-left": `${twipsToPx(setup.marginLeft)}px`,
    "--pages": pages,
  } as CSSProperties;
}
