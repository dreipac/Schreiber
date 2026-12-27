import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { inTauri } from "../document/files";

/**
 * Die Größe der Programmoberfläche (Menüband, Titelleiste, Gliederung, Statusleiste), unabhängig vom Zoom des Dokuments.
 * Die Stufen heißen so, wie man sie liest: 100 % ist die Standardgröße, die etwas kleiner ist als früher (110 %). `factor`
 * ist der Wert, mit dem das Fenster tatsächlich vergrößert wird.
 */
export interface ScaleStep {
  label: number;
  factor: number;
}

export const SCALE_STEPS: ScaleStep[] = [
  { label: 80, factor: 0.75 },
  { label: 90, factor: 0.82 },
  { label: 100, factor: 0.9 },
  { label: 110, factor: 1 },
  { label: 125, factor: 1.12 },
  { label: 150, factor: 1.35 },
];

export const DEFAULT_SCALE = 100;

const KEY = "appScale";

const stepOf = (label: number): ScaleStep => SCALE_STEPS.find((s) => s.label === label) ?? SCALE_STEPS.find((s) => s.label === DEFAULT_SCALE)!;

export function readAppScale(): number {
  try {
    const stored = Number(localStorage.getItem(KEY));
    return SCALE_STEPS.some((s) => s.label === stored) ? stored : DEFAULT_SCALE;
  } catch {
    return DEFAULT_SCALE;
  }
}

/**
 * Stellt die Größe des Fensters ein. In der App ist das der Zoom der WebView (wie Strg+Plus im Browser), sonst, in der
 * Entwicklungsansicht im Browser, der CSS-Zoom der Seite. Gibt zurück, ob sie wirklich gilt.
 */
export async function applyAppScale(label: number): Promise<boolean> {
  const { factor } = stepOf(label);
  try {
    if (inTauri) {
      const { getCurrentWebview } = await import("@tauri-apps/api/webview");
      await getCurrentWebview().setZoom(factor);
    } else {
      document.documentElement.style.zoom = factor === 1 ? "" : String(factor);
    }
    return true;
  } catch {
    return false;
  }
}

interface AppScaleValue {
  /** Die gewählte Stufe in Prozent (80 bis 150, Standard 100) */
  scale: number;
  setScale: (label: number) => void;
  /** Um wie viel die Oberfläche tatsächlich vergrößert ist; das Dokument gleicht es aus und bleibt so groß wie in Word */
  factor: number;
}

const AppScaleContext = createContext<AppScaleValue>({ scale: DEFAULT_SCALE, setScale: () => undefined, factor: 1 });

/** Hält die Wahl für das ganze Fenster. Sie gilt je Rechner und liegt im Browser-Speicher des Programms. */
export function AppScaleProvider({ children }: { children: ReactNode }) {
  const [scale, setScaleState] = useState(readAppScale);
  // Solange die Größe nicht gilt (noch nicht gesetzt oder nicht möglich), bleibt das Dokument unkorrigiert
  const [applied, setApplied] = useState(1);

  useEffect(() => {
    let cancelled = false;
    void applyAppScale(scale).then((ok) => {
      if (!cancelled) setApplied(ok ? stepOf(scale).factor : 1);
    });
    return () => {
      cancelled = true;
    };
  }, [scale]);

  const setScale = useCallback((label: number) => {
    setScaleState(label);
    try {
      localStorage.setItem(KEY, String(label));
    } catch {
      /* Merken ist nur Komfort */
    }
  }, []);

  const value = useMemo(() => ({ scale, setScale, factor: applied }), [scale, setScale, applied]);
  return <AppScaleContext.Provider value={value}>{children}</AppScaleContext.Provider>;
}

export const useAppScale = () => useContext(AppScaleContext);
