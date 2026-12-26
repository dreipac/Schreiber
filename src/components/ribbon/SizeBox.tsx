import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { FONT_SIZES, MAX_SIZE_PT, MIN_SIZE_PT, clampSize } from "../../editor/fonts";

interface SizeBoxProps {
  /** Aktuelle Größe in Punkt */
  value: number;
  /** Wird mit der gewählten Größe aufgerufen (Enter, Auswahl aus der Liste) */
  onCommit: (pt: number) => void;
  /** Gibt den Fokus an den Editor zurück */
  onDone: () => void;
}

const format = (pt: number) => String(pt).replace(".", ",");

/** Liest eine Zahl mit Komma oder Punkt; `null`, wenn es keine gültige Größe ist */
function parse(text: string): number | null {
  const n = parseFloat(text.trim().replace(",", "."));
  return Number.isFinite(n) && n >= MIN_SIZE_PT && n <= MAX_SIZE_PT ? clampSize(n) : null;
}

/** Eingabefeld für die Schriftgröße mit Liste, wie in Word: tippen und Enter, oder aus der Liste wählen */
export function SizeBox({ value, onCommit, onDone }: SizeBoxProps) {
  const [text, setText] = useState(format(value));
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  // Solange nicht getippt wird, zeigt das Feld die Größe an der Schreibmarke
  useEffect(() => {
    if (!editing) setText(format(value));
  }, [value, editing]);

  const commit = (raw: string) => {
    const n = parse(raw);
    if (n !== null) onCommit(n);
    else setText(format(value));
    setEditing(false);
    setOpen(false);
    onDone();
  };

  useLayoutEffect(() => {
    if (!open || !field.current) return setPos(null);
    const r = field.current.getBoundingClientRect();
    setPos({ left: r.left, top: r.bottom + 6 });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !field.current?.contains(t)) setOpen(false);
    };
    const close = () => setOpen(false);
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  // Die aktuelle Größe in der Liste sichtbar machen
  useEffect(() => {
    if (pos) menu.current?.querySelector<HTMLElement>(".selected")?.scrollIntoView({ block: "nearest" });
  }, [pos]);

  return (
    <div className="rb-size" ref={field}>
      <input
        ref={input}
        className="rb-size-input"
        aria-label="Schriftgröße"
        title="Schriftgröße"
        inputMode="decimal"
        value={text}
        onFocus={(e) => {
          setEditing(true);
          e.currentTarget.select();
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          // Ohne Enter wird die Eingabe verworfen
          setEditing(false);
          setText(format(value));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(text);
          } else if (e.key === "Escape") {
            e.preventDefault();
            setText(format(value));
            setEditing(false);
            setOpen(false);
            onDone();
          } else if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      />
      <button
        type="button"
        className="rb-size-arrow"
        aria-label="Schriftgrößen anzeigen"
        aria-haspopup="listbox"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        <ChevronDown size={13} />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={menu}
            className="sel-menu rb-size-menu"
            role="listbox"
            aria-label="Schriftgröße"
            style={{ left: pos.left, top: pos.top }}
            onMouseDown={(e) => e.preventDefault()}
          >
            {FONT_SIZES.map((s) => (
              <div
                key={s}
                role="option"
                aria-selected={s === value}
                className={`sel-option${s === value ? " selected" : ""}`}
                onClick={() => commit(String(s))}
              >
                <span className="sel-label">{format(s)}</span>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
