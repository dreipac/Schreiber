import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Eigene Schreibmarke und Auswahl in Absätzen mit Seitenwechsel.
 *
 * Der Platzhalter eines Umbruchs (siehe Pagination.ts) macht die letzte Zeile der Seite so hoch wie den Rest der Seite,
 * und die Engine zeichnet die Schreibmarke so hoch wie die Zeile. In diesen Absätzen ist die Marke der Engine deshalb
 * unsichtbar (editor.css: `:has(.pgbrk)`, gilt schon beim Klick, bevor sie das erste Mal gezeichnet würde) und wird
 * hier in Schrifthöhe gezeichnet. Mit der grauen Fläche einer Auswahl ist es dasselbe: sie wird zeilenhoch nachgezeichnet.
 */
export const PageCaret = Extension.create({
  name: "pageCaret",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        view(view) {
          const caret = document.createElement("span");
          caret.className = "page-caret";
          caret.setAttribute("aria-hidden", "true");
          let focused = view.hasFocus();
          const marks = document.createElement("div");
          marks.setAttribute("aria-hidden", "true");
          marks.className = "page-selection";

          const select = (v: EditorView) => {
            const boxes = selected(v);
            const html = boxes.map((b) => `<i style="left: ${b.left}px; top: ${b.top}px; width: ${b.width}px; height: ${b.height}px"></i>`).join("");
            if (marks.innerHTML !== html) marks.innerHTML = html;
            if (!boxes.length) marks.remove();
            else if (marks.parentElement !== v.dom.parentElement) v.dom.parentElement!.appendChild(marks);
          };
          const update = (v: EditorView) => {
            select(v);
            const box = place(v, focused);
            if (!box) {
              caret.remove();
              return;
            }
            const host = v.dom.parentElement!;
            const style = `left: ${box.left}px; top: ${box.top}px; height: ${box.height}px`;
            if (caret.parentElement !== host) host.appendChild(caret);
            if (caret.getAttribute("style")?.startsWith(style)) return;
            // An neuer Stelle beginnt das Blinken von vorn, mit sichtbarer Marke
            const restart = caret.style.animationName === "page-caret-a" ? "page-caret-b" : "page-caret-a";
            caret.setAttribute("style", `${style}; animation-name: ${restart}`);
          };
          const onFocus = () => {
            focused = true;
            update(view);
          };
          const onBlur = () => {
            focused = false;
            update(view);
          };
          view.dom.addEventListener("focus", onFocus);
          view.dom.addEventListener("blur", onBlur);
          // Beim Ziehen mit der Maus wandert die Auswahl, ehe der Editor davon erfährt
          const onSelection = () => select(view);
          view.dom.ownerDocument.addEventListener("selectionchange", onSelection);

          return {
            update,
            destroy() {
              view.dom.removeEventListener("focus", onFocus);
              view.dom.removeEventListener("blur", onBlur);
              view.dom.ownerDocument.removeEventListener("selectionchange", onSelection);
              caret.remove();
              marks.remove();
            },
          };
        },
      }),
    ];
  },
});

/** Wo die Marke steht, in den Maßen des Behälters ohne Zoom; null, wenn die der Engine genügt */
function place(view: EditorView, focused: boolean): { left: number; top: number; height: number } | null {
  const { selection } = view.state;
  const host = view.dom.parentElement;
  if (!focused || !host || !selection.empty || !selection.$head.parent.isTextblock || view.dom.hasAttribute("data-shape-selected")) return null;
  const block = view.nodeDOM(selection.$head.before());
  if (!(block instanceof HTMLElement) || !block.querySelector(".pgbrk")) return null;

  // Die Auswahl des Browsers kennt am Zeilenende die richtige Seite des Umbruchs; wo sie kein Rechteck hat, hilft ProseMirror
  const range = view.dom.ownerDocument.getSelection();
  const native = range?.rangeCount && range.isCollapsed ? range.getRangeAt(0).getClientRects()[0] : undefined;
  const rect = native && native.height > 0 ? native : view.coordsAtPos(selection.head);

  const base = host.getBoundingClientRect();
  const scale = base.width / host.offsetWidth || 1;
  // Nie höher als eine Zeile der Schrift, auch wenn das Rechteck den Platzhalter mitzählt (leere Zeile)
  const line = parseFloat(getComputedStyle(block).fontSize) * 1.25;
  return { left: (rect.left - base.left) / scale, top: (rect.top - base.top) / scale, height: Math.min((rect.bottom - rect.top) / scale, line) };
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Die grauen Flächen der Auswahl in den Absätzen mit Seitenwechsel, in den Maßen des Behälters ohne Zoom */
function selected(view: EditorView): Box[] {
  const doc = view.dom.ownerDocument;
  const native = doc.getSelection();
  const host = view.dom.parentElement;
  // Markierte Zellen und Objekte zeigt der Editor selbst (hideselection)
  if (!host || !native?.rangeCount || native.isCollapsed || view.dom.classList.contains("ProseMirror-hideselection")) return [];
  const range = native.getRangeAt(0);
  const blocks = new Set<HTMLElement>();
  for (const gap of view.dom.querySelectorAll(".pgbrk")) {
    const block = gap.closest<HTMLElement>("p, h1, h2, h3");
    if (block && range.intersectsNode(block)) blocks.add(block);
  }
  if (!blocks.size) return [];

  const base = host.getBoundingClientRect();
  const scale = base.width / host.offsetWidth || 1;
  const boxes: Box[] = [];
  for (const block of blocks) {
    const style = getComputedStyle(block);
    const box = block.getBoundingClientRect();
    const start = box.left + (parseFloat(style.paddingLeft) || 0) * scale;
    const end = box.right - (parseFloat(style.paddingRight) || 0) * scale;
    const height = (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.25) * scale;
    // Reicht die Auswahl von oben herein oder unten hinaus, füllt sie die Zeile bis zum Rand, wie die der Engine
    const whole = doc.createRange();
    whole.selectNodeContents(block);
    const before = range.compareBoundaryPoints(Range.START_TO_START, whole) < 0;
    const after = range.compareBoundaryPoints(Range.END_TO_END, whole) > 0;

    const lines: { left: number; right: number; middle: number }[] = [];
    for (const rect of textRects(block, range)) {
      const middle = rect.top + rect.height / 2;
      const line = lines[lines.length - 1];
      if (line && Math.abs(middle - line.middle) < height / 2) {
        line.left = Math.min(line.left, rect.left);
        line.right = Math.max(line.right, rect.right);
      } else lines.push({ left: rect.left, right: rect.right, middle });
    }
    if (!lines.length && before && after) lines.push({ left: start, right: end, middle: box.top + height / 2 });

    // Auch den Absatzabstand darüber füllt die Engine aus dem folgenden Absatz heraus, hier also ebenfalls nachzeichnen
    const above = before && block.previousElementSibling instanceof HTMLElement ? block.previousElementSibling : null;
    const joint = above ? above.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(above).paddingBottom) || 0) * scale : Infinity;

    lines.forEach((line, i) => {
      const bottom = line.middle + height / 2;
      const top = i === 0 && joint < bottom - height && bottom - joint < 4 * height ? joint : bottom - height;
      const left = i > 0 || before ? Math.min(start, line.left) : line.left;
      const right = i < lines.length - 1 || after ? Math.max(end, line.right) : line.right;
      boxes.push({ left: (left - base.left) / scale, top: (top - base.top) / scale, width: (right - left) / scale, height: (bottom - top) / scale });
    });
  }
  return boxes;
}

/** Die Rechtecke der markierten Zeichen eines Absatzes, von oben nach unten (ohne den Platzhalter, er hat keinen Text) */
function textRects(block: HTMLElement, range: Range): DOMRect[] {
  const doc = block.ownerDocument;
  const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const rects: DOMRect[] = [];
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!range.intersectsNode(node)) continue;
    const part = doc.createRange();
    part.setStart(node, node === range.startContainer ? range.startOffset : 0);
    part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
    rects.push(...Array.from(part.getClientRects()).filter((r) => r.width > 0));
  }
  return rects.sort((a, b) => a.top - b.top);
}
