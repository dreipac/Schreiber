import type { Editor } from "@tiptap/react";
import { PAGE_GAP_PX, twipsToPx, type PageSetup } from "./page";
import { measureBlocks } from "./pagination/measure";

/**
 * Prüfhelfer für den Entwicklungsmodus (nur dort geladen, siehe useDocumentEditor.ts). In der Konsole des Browsers:
 *
 *   __fill(24)    füllt das Dokument mit einer Überschrift und 24 Absätzen Blindtext
 *   __fillMixed(40) füllt mit Überschriften, Fett, Schrift- und Größenwechsel in der Zeile und Listen
 *   __lines()     liefert jede Zeile des Dokuments mit Seite und Text (für den Vergleich mit LibreOffice, siehe tests/compare)
 *   __compareLines()  lädt tests/compare/fixture.json, rechnet die Seiten und lädt editor-lines.json herunter
 *   __verify()    misst, wie genau die erste Zeile jeder Seite am oberen Rand sitzt (Abweichung in px je Umbruch)
 *   __overflow()  sucht Text, der in Rand oder Lücke ragt
 */
export function installDevtools(editor: Editor, getSetup: () => PageSetup) {
  const w = window as unknown as Record<string, unknown>;

  const lorem =
    "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua. At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet. ";

  w.__editor = editor;

  w.__fill = (paragraphs = 24) => {
    const html = ["<h1>Testdokument Seitenumbruch</h1>"];
    for (let i = 0; i < paragraphs; i++) html.push(`<p>${lorem.repeat(1 + (i % 3))}</p>`);
    editor.commands.setContent(html.join(""));
  };

  w.__fillMixed = (sections = 40) => {
    const l = "Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat. ";
    let html = "";
    for (let i = 0; i < sections; i++) {
      html += `<h2>Abschnitt ${i + 1}</h2>`;
      html += `<p>${l}<strong>fetter Teil mit mehr Text</strong> ${l}<span style="font-family: &quot;Courier New&quot;, monospace; --lhf: 1.1328; font-size: 16pt">großer Code</span> ${l}${l}</p>`;
      html += `<ul><li><p>${l}</p></li><li><p>Kurzer Punkt</p></li></ul>`;
    }
    editor.commands.setContent(html);
  };

  w.__lines = () => {
    const view = editor.view;
    const setup = getSetup();
    const stride = twipsToPx(setup.height) + PAGE_GAP_PX;
    const out: { page: number; text: string }[] = [];
    for (const block of measureBlocks(view)) {
      block.lines.forEach((line, i) => {
        const to = block.lines[i + 1]?.pos ?? block.end;
        const text = view.state.doc.textBetween(line.pos, to, " ", " ").replace(/\s+/g, " ").trim();
        if (text) out.push({ page: Math.floor((line.top + 1) / stride) + 1, text });
      });
    }
    return out;
  };

  w.__compareLines = async () => {
    const fixture = (await import("../../tests/compare/fixture.json")).default;
    editor.commands.setContent(fixture as never);
    // Schriften und Umbruchrechnung abwarten
    await document.fonts.ready;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const lines = (w.__lines as () => unknown)();
    const url = URL.createObjectURL(new Blob([JSON.stringify(lines)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "editor-lines.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return lines;
  };

  w.__verify = () => {
    const root = editor.view.dom;
    const rootTop = root.getBoundingClientRect().top;
    const setup = getSetup();
    const stride = twipsToPx(setup.height) + PAGE_GAP_PX;
    const marginTop = twipsToPx(setup.marginTop);
    const out: { k: number; err: number | null; height: number }[] = [];

    root.querySelectorAll<HTMLElement>(".pgbrk > i").forEach((i, k) => {
      const q = i.getBoundingClientRect();
      const wrap = i.parentElement as HTMLElement;
      const block = wrap.closest("p,h1,h2,h3") as HTMLElement;
      let n = wrap.nextSibling;
      while (n && !n.textContent) n = n.nextSibling;
      let next: number | null;
      if (n && block.contains(n)) {
        // Der Text geht im selben Absatz weiter: die Zeilenbox mit dem Platzhalter endet an dessen Unterkante
        next = q.bottom - rootTop;
      } else {
        let b: HTMLElement | null = block;
        while (b && !b.nextElementSibling) b = b.parentElement;
        const nb = b?.nextElementSibling as HTMLElement | null | undefined;
        next = nb ? nb.getBoundingClientRect().top - rootTop + (parseFloat(getComputedStyle(nb).paddingTop) || 0) : null;
      }
      out.push({ k, err: next === null ? null : Math.round((next - ((k + 1) * stride + marginTop)) * 1000) / 1000, height: Math.round(q.height * 100) / 100 });
    });
    return out;
  };

  w.__overflow = () => {
    const root = editor.view.dom;
    const rootTop = root.getBoundingClientRect().top;
    const setup = getSetup();
    const pageH = twipsToPx(setup.height);
    const stride = pageH + PAGE_GAP_PX;
    const top = twipsToPx(setup.marginTop);
    const content = pageH - top - twipsToPx(setup.marginBottom);
    const bad: { page: number; top: number; bottom: number }[] = [];
    let lines = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) {
        if (r.height <= 0) continue;
        lines++;
        const page = Math.floor((r.top - rootTop + 1) / stride);
        const lo = page * stride + top;
        if (r.top - rootTop < lo - 0.5 || r.bottom - rootTop > lo + content + 0.5) bad.push({ page, top: r.top - rootTop, bottom: r.bottom - rootTop });
      }
    }
    return { lines, violations: bad.length, first: bad.slice(0, 5) };
  };
}
