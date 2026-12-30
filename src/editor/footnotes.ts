import { DOMSerializer, type Node as PMNode, type Schema } from "@tiptap/pm/model";
import { paragraphMarkStyle } from "./extensions/ParagraphMark";

/**
 * Wie eine Fuß- oder Endnote dasteht: ihre Absätze, vorn die hochgestellte Nummer. Dieselbe Darstellung dient zum Messen
 * (Seitenumbruch), zum Anzeigen und damit auch zum Drucken.
 */
export function renderNote(schema: Schema, footnote: PMNode, label: string): HTMLElement {
  const box = document.createElement("div");
  box.className = footnote.attrs.end ? "doc fn-text fn-end" : "doc fn-text";
  box.setAttribute("spellcheck", "false");
  const serializer = DOMSerializer.fromSchema(schema);
  try {
    const doc = schema.nodeFromJSON({ type: "doc", content: footnote.attrs.content ?? [{ type: "paragraph" }] });
    doc.forEach((child) => {
      const el = serializer.serializeNode(child) as HTMLElement;
      const style = paragraphMarkStyle(child);
      if (style) el.setAttribute("style", [el.getAttribute("style"), style].filter(Boolean).join("; "));
      // Ein leerer Absatz ist sonst 0 px hoch
      if (!el.childNodes.length) el.appendChild(document.createElement("br"));
      box.appendChild(el);
    });
  } catch {
    box.appendChild(document.createElement("p"));
  }
  const first = box.querySelector("p") ?? box;
  first.insertBefore(noteNumber(label), first.firstChild);
  return box;
}

export function noteNumber(label: string): HTMLElement {
  const span = document.createElement("span");
  span.className = "fn-num";
  span.contentEditable = "false";
  span.textContent = label;
  return span;
}

/** Die Unterkanten der Zeilen einer Fußnote ab ihrer Oberkante; `el` muss im Dokument stehen und ungezoomt sein */
function noteLines(el: HTMLElement): number[] {
  const rects: { top: number; bottom: number }[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    // Hochgestelltes macht die Zeile nicht höher und zählt nicht als eigene
    acceptNode: (n) => (n.parentElement?.closest("sup, sub, .fn-num") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) if (r.height > 0) rects.push({ top: r.top, bottom: r.bottom });
  }
  rects.sort((a, b) => a.top - b.top);
  const lines: { top: number; bottom: number }[] = [];
  for (const r of rects) {
    const last = lines[lines.length - 1];
    if (last && Math.min(last.bottom, r.bottom) - r.top > Math.min(last.bottom - last.top, r.bottom - r.top) / 2) last.bottom = Math.max(last.bottom, r.bottom);
    else lines.push({ ...r });
  }
  const box = el.getBoundingClientRect();
  // Zwischen zwei Zeilen liegt die Grenze in der Mitte ihres Zwischenraums
  const bounds = lines.slice(1).map((line, i) => (lines[i].bottom + line.top) / 2 - box.top);
  return [...bounds, box.height];
}

/** Gemessene Fußnoten; neu bei anderer Seite, anderen Formatvorlagen oder Schriften */
export type NoteCache = WeakMap<PMNode, { label: string; lines: number[] }>;

/**
 * Misst Fußnoten in einem unsichtbaren Behälter auf der Seitenfläche, damit für sie dieselben Vorlagen und dieselbe Breite
 * gelten. `done` räumt ihn wieder weg.
 */
export function noteMeasurer(wrap: HTMLElement, schema: Schema, cache: NoteCache) {
  let host: HTMLElement | null = null;
  const mount = () => {
    if (!host) {
      host = document.createElement("div");
      host.className = "fn-measure";
      wrap.appendChild(host);
    }
    return host;
  };
  return {
    lines(node: PMNode, label: string): number[] {
      let known = cache.get(node);
      if (known?.label !== label) {
        const el = mount().appendChild(renderNote(schema, node, label));
        known = { label, lines: noteLines(el) };
        el.remove();
        cache.set(node, known);
      }
      return known.lines;
    },
    /** Höhe des Trennstrichs: eine Zeile der Vorlage Standard mit einfachem Abstand, wie in Word */
    separator(): number {
      const el = document.createElement("div");
      el.className = "doc fn-sep-measure";
      el.innerHTML = "<p><br></p>";
      mount().appendChild(el);
      const height = el.getBoundingClientRect().height;
      el.remove();
      return height;
    },
    done() {
      host?.remove();
      host = null;
    },
  };
}
