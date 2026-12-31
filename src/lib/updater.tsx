import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { inTauri } from "../document/files";

/** Die Seite mit den Installern, für Pakete der Distribution und wenn die Suche nicht geht */
export const RELEASES_URL = "https://github.com/dreipac/Schreiber/releases/latest";

/** Beim Start erst nach kurzer Zeit nachsehen, danach in großen Abständen */
const FIRST_CHECK_MS = 10_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** Pro Rechner gemerkt: eine Darstellungs- und Netzwahl, kein Inhalt */
const AUTO_KEY = "autoUpdate";

/** Ob Schreiber von selbst nach Updates sucht. Standard: an, bis jemand es in den Optionen ausschaltet. */
export function readAutoUpdate(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== "off";
  } catch {
    return true;
  }
}

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "current" }
  | { kind: "available"; version: string; notes: string | null }
  /** `percent` ist null, solange der Server die Größe nicht nennt */
  | { kind: "downloading"; version: string; percent: number | null }
  /** `installing`: Der Fehler kam beim Einspielen, nicht beim Suchen */
  | { kind: "error"; message: string; installing?: boolean };

interface UpdaterValue {
  /** Die Version, die gerade läuft; null im Browser ohne App */
  version: string | null;
  state: UpdateState;
  /** Ob sich Schreiber selbst aktualisieren kann (Setup, AppImage) oder der Paketmanager es tut (deb, rpm, pacman) */
  canInstall: boolean;
  auto: boolean;
  setAuto: (on: boolean) => void;
  /** `manual`: auch „aktuell“ und Fehler melden; im Hintergrund bleibt es still */
  check: (manual?: boolean) => Promise<void>;
  install: () => Promise<void>;
  /** Der Hinweis auf diese Version wurde mit „Später“ weggeklickt */
  dismissed: boolean;
  dismiss: () => void;
  /** Wird vor dem Einspielen gefragt (ungespeicherte Änderungen); bei false bleibt alles, wie es ist */
  setGuard: (guard: () => Promise<boolean>) => void;
}

const UpdaterContext = createContext<UpdaterValue | null>(null);

const describe = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Sucht im Hintergrund nach Updates und spielt sie nach Bestätigung ein. */
export function UpdaterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UpdateState>({ kind: "idle" });
  const [version, setVersion] = useState<string | null>(null);
  const [canInstall, setCanInstall] = useState(false);
  const [auto, setAutoState] = useState(readAutoUpdate);
  const update = useRef<Update | null>(null);
  const running = useRef(false);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const guard = useRef<() => Promise<boolean>>(async () => true);

  useEffect(() => {
    if (!inTauri) return;
    void getVersion().then(setVersion, () => undefined);
    void invoke<boolean>("can_self_update").then(setCanInstall, () => undefined);
  }, []);

  const doCheck = useCallback(async (manual = false) => {
    if (!inTauri || running.current) return;
    running.current = true;
    if (manual) setState({ kind: "checking" });
    try {
      const found = await check();
      update.current = found;
      if (found) setState({ kind: "available", version: found.version, notes: found.body?.trim() || null });
      else if (manual) setState({ kind: "current" });
    } catch (e) {
      // Offline oder Server nicht erreichbar ist im Hintergrund kein Grund zu stören
      console.warn("Update-Suche fehlgeschlagen:", e);
      if (manual) setState({ kind: "error", message: `Keine Verbindung zum Update-Server. Schreiber funktioniert weiter; die neue Version gibt es auch auf der Download-Seite. (${describe(e)})` });
    } finally {
      running.current = false;
    }
  }, []);

  const install = useCallback(async () => {
    const found = update.current;
    if (!found || running.current) return;
    running.current = true;
    let total = 0;
    let received = 0;
    try {
      // Schreiber startet nach dem Einspielen neu: erst fragen, was mit ungespeicherten Änderungen geschieht
      if (!(await guard.current())) return;
      setState({ kind: "downloading", version: found.version, percent: null });
      await found.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        else if (event.event === "Progress") {
          received += event.data.chunkLength;
          if (total > 0) setState({ kind: "downloading", version: found.version, percent: Math.min(100, Math.round((received / total) * 100)) });
        }
      });
      // Unter Windows beendet der Installer Schreiber meist selbst; sonst von Hand neu starten
      await relaunch();
    } catch (e) {
      setState({ kind: "error", message: `Das Update konnte nicht installiert werden. ${describe(e)}`, installing: true });
    } finally {
      running.current = false;
    }
  }, []);

  const setAuto = useCallback((on: boolean) => {
    setAutoState(on);
    try {
      localStorage.setItem(AUTO_KEY, on ? "on" : "off");
    } catch {
      /* Die Wahl gilt dann nur bis zum Schließen */
    }
  }, []);

  const dismissed = state.kind === "available" && state.version === dismissedVersion;
  const dismiss = useCallback(() => {
    if (state.kind === "available") setDismissedVersion(state.version);
    else setState({ kind: "idle" });
  }, [state]);
  const setGuard = useCallback((next: () => Promise<boolean>) => {
    guard.current = next;
  }, []);

  useEffect(() => {
    // Im Entwicklungsmodus gibt es nichts zu aktualisieren; ausgeschaltet bleibt Schreiber still
    if (!inTauri || import.meta.env.DEV || !auto) return;
    const first = window.setTimeout(() => void doCheck(false), FIRST_CHECK_MS);
    const interval = window.setInterval(() => void doCheck(false), CHECK_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [doCheck, auto]);

  const value = useMemo<UpdaterValue>(() => ({ version, state, canInstall, auto, setAuto, check: doCheck, install, dismissed, dismiss, setGuard }), [version, state, canInstall, auto, setAuto, doCheck, install, dismissed, dismiss, setGuard]);
  return <UpdaterContext.Provider value={value}>{children}</UpdaterContext.Provider>;
}

const NONE: UpdaterValue = { version: null, state: { kind: "idle" }, canInstall: false, auto: false, setAuto: () => undefined, check: async () => undefined, install: async () => undefined, dismissed: false, dismiss: () => undefined, setGuard: () => undefined };

/** Der Zustand der Update-Suche; ohne UpdaterProvider (Tests) gibt es nichts zu aktualisieren */
export const useUpdater = (): UpdaterValue => useContext(UpdaterContext) ?? NONE;
