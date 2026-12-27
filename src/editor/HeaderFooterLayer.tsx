import { useEffect, useMemo, useRef } from "react";
import { EditorContent, type Editor, type JSONContent } from "@tiptap/react";
import { DOMSerializer } from "@tiptap/pm/model";
import { paragraphMarkStyle } from "./extensions/ParagraphMark";
import { HEADER_DISTANCE_TWIPS, PART_LABELS, ZONES, ZONE_LABELS, pairOfPage, zoneHasContent, type HeaderFooter, type HeaderFooterPart, type Zone } from "./headerFooter";
import { PAGE_GAP_PX, layoutScale, twipsToPx, type PageSetup } from "./page";

interface Props {
  /** Der Editor des Textes; sein Schema stellt den Inhalt dar */
  editor: Editor | null;
  /** Der Editor der Kopf- und Fußzeile, während einer bearbeitet wird */
  hfEditor: Editor | null;
  /** Das Papier mit den eingestellten Rändern (ohne die Verschiebung durch eine hohe Kopfzeile) */
  setup: PageSetup;
  headerFooter: HeaderFooter;
  pages: number;
  editing: { part: HeaderFooterPart; zone: Zone; page: number } | null;
  /** Ein Klick auf einen Platzhalter des Teils, der gerade bearbeitet wird */
  onEditZone: (part: HeaderFooterPart, zone: Zone, page: number) => void;
  /** Wie hoch Kopf- und Fußzeile sind (px), damit der Text darunter bzw. darüber Platz lässt */
  onHeights: (heights: { header: number; footer: number }) => void;
}

/**
 * Stellt den Inhalt einer Kopf- oder Fußzeile als HTML für eine Seite dar: Absätze und Felder, die Felder mit den Zahlen
 * dieser Seite. Die Absätze bekommen dieselbe Grundschrift wie im Editor (Absatzmarke, siehe ParagraphMark.ts).
 */
function renderPart(editor: Editor, json: JSONContent, page: number, pages: number): string {
  try {
    const node = editor.schema.nodeFromJSON(json);
    const serializer = DOMSerializer.fromSchema(editor.schema);
    const box = document.createElement("div");
    node.forEach((child) => {
      const el = serializer.serializeNode(child) as HTMLElement;
      const style = paragraphMarkStyle(child);
      if (style) el.setAttribute("style", [el.getAttribute("style"), style].filter(Boolean).join("; "));
      box.appendChild(el);
    });
    return box.innerHTML.split("{{page}}").join(String(page + 1)).split("{{pages}}").join(String(pages));
  } catch {
    return "";
  }
}

/**
 * Kopf- und Fußzeile auf jeder Seite. Sie liegen in einer eigenen Schicht über dem Text und den Randzonen, damit sie auch
 * im Seitenrand sichtbar sind. Wird eine bearbeitet, steht an ihrer Stelle auf der gewählten Seite der Editor.
 */
export function HeaderFooterLayer({ editor, hfEditor, setup, headerFooter, pages, editing, onEditZone, onHeights }: Props) {
  const pageH = twipsToPx(setup.height);
  const stride = pageH + PAGE_GAP_PX;
  const distance = twipsToPx(HEADER_DISTANCE_TWIPS);
  const left = twipsToPx(setup.marginLeft);
  const width = twipsToPx(setup.width - setup.marginLeft - setup.marginRight);
  const root = useRef<HTMLDivElement>(null);

  const html = useMemo(() => {
    const empty = () => ({ left: [] as string[], center: [] as string[], right: [] as string[] });
    const out: Record<HeaderFooterPart, Record<Zone, string[]>> = { header: empty(), footer: empty() };
    if (!editor) return out;
    for (const part of ["header", "footer"] as const) {
      for (const zone of ZONES) {
        for (let i = 0; i < pages; i++) {
          const json = pairOfPage(headerFooter, i)[part]?.[zone];
          out[part][zone].push(json ? renderPart(editor, json, i, pages) : "");
        }
      }
    }
    return out;
  }, [editor, headerFooter, pages]);

  // Beim Öffnen steht die Schreibmarke am Ende des Teils; der Editor ist erst nach dem Zeichnen im Dokument
  const editKey = editing ? `${editing.part}-${editing.page}` : null;
  useEffect(() => {
    if (!hfEditor || !editKey) return;
    const frame = requestAnimationFrame(() => hfEditor.commands.focus("end"));
    return () => cancelAnimationFrame(frame);
  }, [hfEditor, editKey]);

  // Höhe von Kopf- und Fußzeile melden: die größere der ersten und der zweiten Seite (alle weiteren sind wie die zweite)
  useEffect(() => {
    const measure = () => {
      const h = (part: HeaderFooterPart) => {
        const shown = [0, 1, ...(editing?.part === part ? [editing.page] : [])].map((page) => {
          const present = pairOfPage(headerFooter, page)[part] || (editing?.part === part && editing.page === page);
          const el = root.current?.querySelector<HTMLElement>(`[data-part="${part}"][data-page="${page}"]`);
          return present && el ? el.getBoundingClientRect().height / layoutScale(el) : 0;
        });
        return Math.max(...shown);
      };
      onHeights({ header: h("header"), footer: h("footer") });
    };
    measure();
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    el.querySelectorAll("[data-part]").forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [headerFooter, editing, pages, html, onHeights]);

  const renderOne = (part: HeaderFooterPart, page: number) => {
    const open = editing?.part === part && editing.page === page;
    const style = { left, width, ...(part === "header" ? { top: distance } : { bottom: distance }) };
    return (
      <div key={part} className={`hf-part ${part}${open ? " open" : ""}`} data-part={part} data-page={page} style={style}>
        {ZONES.map((zone) => {
          if (open && editing.zone === zone && hfEditor) {
            return (
              <div key={zone} className={`hf-zone ${zone} active`} data-zone={zone}>
                <EditorContent editor={hfEditor} />
              </div>
            );
          }
          const filled = zoneHasContent(pairOfPage(headerFooter, page)[part]?.[zone]);
          const inner = filled ? `<div class="doc hf-text">${html[part][zone][page] ?? ""}</div>` : "";
          if (!open) return <div key={zone} className={`hf-zone ${zone}`} data-zone={zone} dangerouslySetInnerHTML={{ __html: inner }} />;
          // Beim Bearbeiten zeigt jeder leere Platzhalter einen Hinweis, der nicht gedruckt wird; ein Klick öffnet ihn
          return (
            <div key={zone} className={`hf-zone ${zone}${filled ? "" : " empty"}`} data-zone={zone} onClick={() => onEditZone(part, zone, page)}>
              {filled ? <div dangerouslySetInnerHTML={{ __html: inner }} /> : <span className="hf-ph">{`${PART_LABELS[part]} ${ZONE_LABELS[zone]}`}</span>}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div ref={root} className="pages-hf">
      {Array.from({ length: pages }, (_, i) => (
        <div key={i} className="hf-page" style={{ top: i * stride, height: pageH }}>
          {renderOne("header", i)}
          {renderOne("footer", i)}
        </div>
      ))}
    </div>
  );
}
