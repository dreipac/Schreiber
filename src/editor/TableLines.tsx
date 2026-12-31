import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { layoutScale } from "./page";
import { tableShapes, type CellLines, type LineStyle, type Shape } from "./tableGeometry";

const SVG = "http://www.w3.org/2000/svg";

function border(style: CSSStyleDeclaration, side: "Top" | "Left" | "Right" | "Bottom"): LineStyle | null {
  const width = parseFloat(style[`border${side}Width`]);
  const kind = style[`border${side}Style`];
  return width > 0 && kind !== "none" && kind !== "hidden" ? { width, style: kind, color: style[`border${side}Color`] } : null;
}

/** Liest Lage und Rahmen aller Zellen; die Maße sind Layout-px ab der oberen linken Ecke der Seitenfläche */
function readCells(wrap: HTMLElement, doc: Element): CellLines[] {
  const tds = doc.querySelectorAll<HTMLTableCellElement>("td");
  if (!tds.length) return [];
  const origin = wrap.getBoundingClientRect();
  const scale = layoutScale(wrap);
  const cells: CellLines[] = [];
  for (const td of tds) {
    const style = getComputedStyle(td, "::before");
    // Die Leerzeile eines Seitenumbruchs hat keine Rahmen
    if (style.content === "none") continue;
    const box = td.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    cells.push({
      left: (box.left - origin.left) / scale,
      top: (box.top - origin.top) / scale,
      right: (box.right - origin.left) / scale,
      bottom: (box.bottom - origin.top) / scale,
      borderTop: border(style, "Top"),
      borderLeft: border(style, "Left"),
      borderRight: td.classList.contains("tc-right") ? border(style, "Right") : null,
      // Unten: am Ende der Tabelle und vor einem Seitenwechsel (editor.css)
      borderBottom: border(style, "Bottom"),
    });
  }
  return cells;
}

function element(shape: Shape): SVGElement {
  const el = document.createElementNS(SVG, shape.kind === "rect" ? "rect" : "line");
  const attrs =
    shape.kind === "rect"
      ? { x: shape.x, y: shape.y, width: shape.width, height: shape.height, fill: shape.color }
      : { x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2, stroke: shape.color, "stroke-width": shape.width, "stroke-dasharray": shape.dash };
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

/** Die scharfen Tabellenlinien über dem Text (siehe tableGeometry.ts). `wrap` ist die Seitenfläche, `zoom` ihre Streckung. */
export function TableLines({ wrap, zoom }: { wrap: RefObject<HTMLDivElement | null>; zoom: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const draw = useRef(() => {});

  draw.current = () => {
    const root = wrap.current;
    const doc = root?.querySelector(":scope > div > .doc");
    if (!root || !doc || !svg.current) return;
    // Bildpunkte je Layout-px: Zoom der Seite mal Größe der Oberfläche und des Bildschirms
    const scale = layoutScale(root) * (window.devicePixelRatio || 1);
    svg.current.replaceChildren(...tableShapes(readCells(root, doc), scale).map(element));
  };

  useEffect(() => {
    const root = wrap.current;
    if (!root) return;
    let frame = 0;
    // Höchstens einmal je Bild, und noch vor dem Zeichnen: die Linien hinken beim Tippen nicht nach
    const schedule = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        draw.current();
      });
    };
    const changes = new MutationObserver((records) => {
      if (records.some((r) => !svg.current?.contains(r.target))) schedule();
    });
    changes.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
    // "Gitternetz" aus und ein steht am body
    changes.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    const sizes = new ResizeObserver(schedule);
    sizes.observe(root);
    // Nachgeladene Bilder und Schriften verschieben Zeilen
    root.addEventListener("load", schedule, true);
    document.fonts.addEventListener("loadingdone", schedule);
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      changes.disconnect();
      sizes.disconnect();
      root.removeEventListener("load", schedule, true);
      document.fonts.removeEventListener("loadingdone", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [wrap]);

  // Ein anderer Zoom ändert die Breite in Bildpunkten
  useLayoutEffect(() => draw.current(), [zoom]);

  return <svg ref={svg} className="table-lines" aria-hidden="true" shapeRendering="crispEdges" />;
}
