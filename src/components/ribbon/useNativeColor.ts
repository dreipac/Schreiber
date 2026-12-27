import { useEffect, useRef } from "react";

/**
 * Der Farbwähler des Systems hinter "Weitere Farben": ein unsichtbares Feld, das "change" mit der fertigen Wahl meldet
 * ("input" käme bei jeder Bewegung). Gibt das Feld (als ref) und einen Befehl zum Öffnen zurück.
 */
export function useNativeColor(onPick: (hex: string) => void) {
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const onChange = () => pick.current(el.value.slice(1).toUpperCase());
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, []);
  return { input, openPicker: () => input.current?.click() };
}
