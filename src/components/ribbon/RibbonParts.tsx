import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";

/**
 * Eine Gruppe des Menübands: die Werkzeuge, darunter ihr Name; zwischen zwei Gruppen steht ein Strich. `unnamed` lässt
 * den Namen weg, wo er nur den Knopf wiederholte ("Löschen"): er steht dann nur für Screenreader da. `plain` lässt Strich und
 * Namenszeile ganz weg (Reiter "Start"); `line` setzt dort
 * trotzdem den Strich davor.
 */
export function RibbonGroup({ label, unnamed, plain, line, children }: { label: string; unnamed?: boolean; plain?: boolean; line?: boolean; children: ReactNode }) {
  return (
    <div className={`rb-group${plain ? " rb-plain" : ""}${line ? " rb-line" : ""}`} role="group" aria-label={label}>
      <div className="rb-group-body">{children}</div>
      {!plain && (
        <span className="rb-group-name" aria-hidden="true">
          {unnamed ? "\u00a0" : label}
        </span>
      )}
    </div>
  );
}

/** Zwei kleine Knöpfe übereinander, meist neben einem großen */
export function RibbonStack({ children }: { children: ReactNode }) {
  return <div className="rb-stack">{children}</div>;
}

export function RibbonRow({ children }: { children: ReactNode }) {
  return <div className="rb-row">{children}</div>;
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
      <Icon size={18} strokeWidth={1.75} />
    </button>
  );
}

/** Ein Symbol von lucide oder ein eigenes mit denselben Eigenschaften */
type RibbonIcon = LucideIcon | ((props: { size?: number; strokeWidth?: number }) => ReactNode);

interface TextButtonProps {
  icon: RibbonIcon;
  label: string;
  disabled?: boolean;
  onClick: () => void;
  /** Gedrückt, wenn die Einstellung gilt */
  active?: boolean;
  /** Erklärung beim Darüberfahren */
  title?: string;
}

/** Kleiner Knopf mit Symbol und Beschriftung nebeneinander, für Befehle in zwei Zeilen übereinander */
export function RibbonTextButton({ icon: Icon, label, disabled, active, title, onClick }: TextButtonProps) {
  return (
    <button type="button" className={`rb-btn rb-wide${active ? " active" : ""}`} title={title} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      <Icon size={16} strokeWidth={1.75} />
      <span>{label}</span>
    </button>
  );
}

interface BigButtonProps {
  icon: RibbonIcon;
  label: string;
  /** Gedrückt, wenn die Einstellung gilt */
  active?: boolean;
  shortcut?: string;
  /** Erklärung beim Darüberfahren statt der Beschriftung */
  title?: string;
  disabled?: boolean;
  onClick: () => void;
}

/** Großer Knopf mit Beschriftung unter dem Symbol, für Befehle wie Öffnen und Speichern */
export function RibbonBigButton({ icon: Icon, label, active, shortcut, title = label, disabled, onClick }: BigButtonProps) {
  return (
    <button
      type="button"
      className={`rb-big${active ? " active" : ""}`}
      aria-pressed={active}
      title={shortcut ? `${title} (${shortcut})` : title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon size={22} strokeWidth={1.6} />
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

/** Eine schwebende Fläche unter einem Knopf: schließt bei Klick daneben, Esc und wenn sich das Fenster ändert */
export function useDropdown() {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return setPos(null);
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

  /** Die Fläche selbst; bis ihre Lage gemessen ist, bleibt sie unsichtbar */
  const render = (content: ReactNode, className = "") =>
    open &&
    createPortal(
      <div
        ref={panel}
        className={`rb-pop ${className}`.trim()}
        style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}
        // Die Auswahl im Text bleibt; nur Eingabefelder dürfen den Fokus bekommen
        onMouseDown={(e) => {
          if (!(e.target as Element).closest("input, label")) e.preventDefault();
        }}
      >
        {content}
      </div>,
      document.body,
    );

  return { open, trigger, toggle: () => setOpen((o) => !o), close, render };
}

/** Großer Knopf, der eine schwebende Fläche öffnet (z. B. die Auswahl der Tabellengröße) */
export function RibbonBigDropdown({ icon: Icon, label, disabled, children }: DropdownProps) {
  const { open, trigger, toggle, close, render } = useDropdown();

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
        onClick={toggle}
      >
        <Icon size={22} strokeWidth={1.6} />
        <span>{label}</span>
      </button>
      {open && render(children(close))}
    </>
  );
}

/** Kleiner Knopf mit Symbol und Beschriftung, der eine schwebende Fläche öffnet */
export function RibbonTextDropdown({ icon: Icon, label, disabled, children }: DropdownProps) {
  const { open, trigger, toggle, close, render } = useDropdown();

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`rb-btn rb-wide${open ? " active" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
      >
        <Icon size={16} strokeWidth={1.75} />
        <span>{label}</span>
      </button>
      {open && render(children(close))}
    </>
  );
}
