import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Pencil, RotateCcw } from "lucide-react";

interface Props {
  x: number;
  y: number;
  onEdit: () => void;
  onReset: () => void;
  /** Ob sich etwas zurücksetzen lässt */
  canReset: boolean;
  onClose: () => void;
}

/** Das Menü beim Rechtsklick auf eine Kachel: die Vorlage ändern oder auf den Stand von Word zurücksetzen */
export function StyleContextMenu({ x, y, onEdit, onReset, canReset, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const close = () => closeRef.current();
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, []);

  return createPortal(
    <div
      ref={panel}
      className="rb-pop rb-ctx"
      role="menu"
      style={{ left: Math.min(x, window.innerWidth - 232), top: Math.min(y, window.innerHeight - 100) }}
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="rb-menu">
        <button
          type="button"
          role="menuitem"
          className="rb-menu-item"
          onClick={() => {
            onClose();
            onEdit();
          }}
        >
          <Pencil size={14} /> <span>Ändern …</span>
        </button>
        <button
          type="button"
          role="menuitem"
          className="rb-menu-item"
          disabled={!canReset}
          onClick={() => {
            onClose();
            onReset();
          }}
        >
          <RotateCcw size={14} /> <span>Auf Word-Standard zurücksetzen</span>
        </button>
      </div>
    </div>,
    document.body,
  );
}
