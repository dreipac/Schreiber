import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";

/** Eine Gruppe des Menübands: die Werkzeuge oben, die Beschriftung darunter, wie in Word */
export function RibbonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rb-group" role="group" aria-label={label}>
      <div className="rb-group-body">{children}</div>
      <div className="rb-group-label">{label}</div>
    </div>
  );
}

export function RibbonRow({ children }: { children: ReactNode }) {
  return <div className="rb-row">{children}</div>;
}

export function RibbonDivider() {
  return <span className="rb-divider" role="separator" aria-orientation="vertical" />;
}

interface RibbonButtonProps {
  icon: LucideIcon;
  label: string;
  /** Tastenkürzel für den Tooltip, z. B. "Strg+B" */
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Symbolknopf. Mit mousedown.preventDefault behält der Editor seine Auswahl, wenn man den Knopf anklickt. */
export function RibbonButton({ icon: Icon, label, shortcut, active, disabled, onClick }: RibbonButtonProps) {
  return (
    <button
      type="button"
      className={`rb-btn${active ? " active" : ""}`}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon size={16} strokeWidth={1.9} />
    </button>
  );
}

interface TextButtonProps {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

/** Kleiner Knopf mit Symbol und Beschriftung nebeneinander, für Befehle in zwei Zeilen übereinander */
export function RibbonTextButton({ icon: Icon, label, disabled, onClick }: TextButtonProps) {
  return (
    <button type="button" className="rb-btn rb-wide" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      <Icon size={15} strokeWidth={1.8} />
      <span>{label}</span>
    </button>
  );
}

interface BigButtonProps {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}

/** Großer Knopf mit Beschriftung unter dem Symbol, für Befehle wie Öffnen und Speichern */
export function RibbonBigButton({ icon: Icon, label, shortcut, disabled, onClick }: BigButtonProps) {
  return (
    <button
      type="button"
      className="rb-big"
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon size={20} strokeWidth={1.7} />
      <span>{label}</span>
    </button>
  );
}

interface DropdownProps {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  /** Der Inhalt der schwebenden Fläche; `close` schließt sie */
  children: (close: () => void) => ReactNode;
}

/** Großer Knopf, der eine schwebende Fläche öffnet (z. B. die Auswahl der Tabellengröße) */
export function RibbonBigDropdown({ icon: Icon, label, disabled, children }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const r = trigger.current.getBoundingClientRect();
    const w = panel.current.offsetWidth;
    setPos({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), top: r.bottom + 6 });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`rb-big${open ? " open" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon size={20} strokeWidth={1.7} />
        <span>{label}</span>
      </button>
      {open &&
        createPortal(
          <div ref={panel} className="rb-pop" style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }} onMouseDown={(e) => e.preventDefault()}>
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}
