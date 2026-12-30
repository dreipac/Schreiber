import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildPreviewPage } from "../../document/print";
import { twipsToPx, type PageSetup } from "../../editor/page";

interface PagePreviewProps {
  setup: PageSetup;
  pages: number;
  /** Ändert sich, wenn ein anderes Dokument offen ist: Dann wird das Blatt neu gemacht */
  revision: string;
}

/** Eine Seite des offenen Dokuments als Blatt, so groß wie der Platz es zulässt, mit Blättern durch die Seiten */
export function PagePreview({ setup, pages, revision }: PagePreviewProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [chosen, setChosen] = useState(0);
  const index = Math.min(chosen, pages - 1);
  const width = twipsToPx(setup.width);
  const height = twipsToPx(setup.height);
  const scale = Math.max(0, Math.min(1, area.width / width, area.height / height));

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([entry]) => setArea({ width: entry.contentRect.width, height: entry.contentRect.height }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    const wrap = document.querySelector<HTMLElement>(".workspace .pages-wrap");
    if (!host || !wrap) return;
    host.replaceChildren(buildPreviewPage(wrap, setup, index));
    return () => host.replaceChildren();
  }, [setup, index, pages, revision]);

  return (
    <>
      <div className="bs-preview" ref={areaRef}>
        <div className="bs-paper" style={{ width: width * scale, height: height * scale }}>
          <div ref={hostRef} style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
        </div>
      </div>
      <div className="bs-pager">
        <button type="button" className="icon-btn" aria-label="Vorige Seite" disabled={index === 0} onClick={() => setChosen(index - 1)}>
          <ChevronLeft size={17} />
        </button>
        <span aria-live="polite">{`Seite ${index + 1} von ${pages}`}</span>
        <button type="button" className="icon-btn" aria-label="Nächste Seite" disabled={index >= pages - 1} onClick={() => setChosen(index + 1)}>
          <ChevronRight size={17} />
        </button>
      </div>
    </>
  );
}
