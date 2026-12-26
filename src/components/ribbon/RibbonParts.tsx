import type { ReactNode } from "react";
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
