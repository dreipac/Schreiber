import type { CSSProperties } from "react";
import type { NoteSettings } from "./notes";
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
  /** Zählweisen der Fuß- und Endnoten; fehlt: wie Word ohne Angabe (notes.ts) */
  notes?: NoteSettings;
  /** Abstand der Standardtabstopps in Twips (Word: `w:defaultTabStop`); fehlt: 720, wie Word ohne Angabe */
  defaultTab?: number;
}

/** DIN A4 hochkant, wie Word es schreibt */
export const A4 = { width: 11906, height: 16838 } as const;

export type PaperId = "a4" | "a5" | "a3" | "letter" | "legal";

/** Die Papierformate, hochkant, in Twips wie Word sie schreibt */
export const PAPERS: { id: PaperId; label: string; size: string; width: number; height: number }[] = [
  { id: "a4", label: "A4", size: "21 × 29,7 cm", ...A4 },
  { id: "a5", label: "A5", size: "14,8 × 21 cm", width: 8391, height: 11906 },
  { id: "a3", label: "A3", size: "29,7 × 42 cm", width: 16838, height: 23811 },
  { id: "letter", label: "Letter", size: "21,6 × 27,9 cm", width: 12240, height: 15840 },
  { id: "legal", label: "Legal", size: "21,6 × 35,6 cm", width: 12240, height: 20160 },
];

export const isLandscape = (setup: PageSetup) => setup.width > setup.height;

/** Welches Format hat das Papier, hochkant oder quer? Kleine Rundungen anderer Programme zählen nicht; `null`, wenn keines */
export function paperOf(setup: PageSetup): PaperId | null {
  const short = Math.min(setup.width, setup.height);
  const long = Math.max(setup.width, setup.height);
  return PAPERS.find((p) => Math.abs(p.width - short) <= 20 && Math.abs(p.height - long) <= 20)?.id ?? null;
}

/** So viel Platz bleibt zwischen zwei Rändern mindestens: 2,54 cm */
const MIN_TEXT = 1440;

/** Zu breite Ränder (kleineres Papier, falsche Eingabe) werden im Verhältnis gekleinert, damit Text Platz hat */
export function fitMargins(setup: PageSetup): PageSetup {
  const pair = (a: number, b: number, size: number): [number, number] => {
    const room = Math.max(0, size - MIN_TEXT);
    const low = [Math.max(0, a), Math.max(0, b)] as [number, number];
    if (low[0] + low[1] <= room) return low;
    const scale = room / (low[0] + low[1]);
    return [Math.floor(low[0] * scale), Math.floor(low[1] * scale)];
  };
  const [marginLeft, marginRight] = pair(setup.marginLeft, setup.marginRight, setup.width);
  const [marginTop, marginBottom] = pair(setup.marginTop, setup.marginBottom, setup.height);
  return { ...setup, marginTop, marginRight, marginBottom, marginLeft };
}

/** Anderes Papier oder andere Ausrichtung; die Ränder bleiben, soweit sie noch passen */
export function withPaper(setup: PageSetup, paper: PaperId | null, landscape: boolean): PageSetup {
  const found = PAPERS.find((p) => p.id === paper);
  const short = found?.width ?? Math.min(setup.width, setup.height);
  const long = found?.height ?? Math.max(setup.width, setup.height);
  return fitMargins({ ...setup, width: landscape ? long : short, height: landscape ? short : long });
}

export const CM_TO_TWIPS = 1440 / 2.54;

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

/** Die Voreinstellung für die Ränder; das Papier bleibt, wie es ist */
export function pageSetupFromPreset(preset: MarginPreset, paper: { width: number; height: number } = A4): PageSetup {
  return fitMargins({ width: paper.width, height: paper.height, marginTop: preset.top, marginRight: preset.right, marginBottom: preset.bottom, marginLeft: preset.left });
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

/**
 * Oben liegt das Lineal über der Fläche (38 px). Die Schreibmarke soll beim Blättern nicht darunter verschwinden: Abstände, mit
 * denen ProseMirror sie ins Bild rückt (`scrollThreshold`, `scrollMargin`).
 */
export const CARET_SCROLL = {
  scrollThreshold: { top: 44, right: 0, bottom: 0, left: 0 },
  scrollMargin: { top: 56, right: 5, bottom: 5, left: 5 },
};

/** Zoom der Ansicht: 50 % bis 200 %. Er skaliert nur die Darstellung; Umbrüche und Maße des Dokuments bleiben dieselben. */
/** Der Zoom, mit dem Schreiber startet */
export const DEFAULT_ZOOM = 1.25;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;

/**
 * Um wie viel ein Element auf dem Bildschirm größer oder kleiner gezeichnet wird als sein Layout (Zoom der Ansicht). Maße
 * aus `getBoundingClientRect` und Mauskoordinaten sind in Bildschirm-px, die Maße des Dokuments in Layout-px; geteilt durch
 * diesen Wert werden sie zu Layout-px.
 */
export function layoutScale(el: Element | null | undefined): number {
  const box = el as HTMLElement | null | undefined;
  if (!box || !box.offsetWidth) return 1;
  // Nicht durch offsetWidth teilen: Es ist auf ganze px gerundet (793 statt 793,7). Der kleine Fehler wächst mit dem Abstand vom
  // Rand der Fläche und lässt bei Seite 20 und weiter hinten Tabellenlinien und Formen um eine Zeile und mehr daneben stehen.
  const style = getComputedStyle(box);
  let width = parseFloat(style.width);
  if (style.boxSizing === "content-box") width += parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
  if (!Number.isFinite(width) || width <= 0) width = box.offsetWidth;
  return box.getBoundingClientRect().width / width || 1;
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
    ...(setup.defaultTab ? { "--tab-default": `${setup.defaultTab / 20}pt` } : {}),
  } as CSSProperties;
}
