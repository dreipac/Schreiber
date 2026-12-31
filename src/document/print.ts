/**
 * Drucken und PDF: Gedruckt wird genau das, was der Editor zeigt. Für jede Seite entsteht ein Blatt in Papiergröße, das
 * wie ein Fenster auf eine Kopie der Seitenfläche blickt (um die Höhe der Seiten davor nach oben geschoben). Die WebView
 * bricht nach jedem Blatt um und gibt Text als Text aus, nicht als Bild.
 */
import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "./files";
import { isWindows } from "../lib/platform";
import { layoutScale, twipsToPx, PAGE_GAP_PX, type PageSetup } from "../editor/page";
import "./print.css";

/** Was von der Oberfläche nicht aufs Papier gehört */
const UI_ONLY = "input[type=file], .pages-shapes-ui, .img-handle, .img-crop, .column-resize-handle, .rb-pop, .hf-ph, .fn-measure, .table-lines, .page-caret, .page-selection";
/** Zustände der Bearbeitung, die man sonst sähe */
const STATES = ["selected", "selectedCell", "ProseMirror-selectednode", "ProseMirror-selectedcell", "cropping", "open", "active", "hf-editing", "search-hit", "search-current", "sharp-lines"];
/** Was die Blätter vom Platz der Seitenfläche in der Oberfläche erben, damit die Zeilen gleich umbrechen */
const INHERITED = ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "word-spacing", "color", "text-rendering", "font-kerning", "font-variant-ligatures"];

interface Block {
  top: number;
  bottom: number;
  height: string;
}

function clean(copy: HTMLElement) {
  copy.querySelectorAll(UI_ONLY).forEach((el) => el.remove());
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
    el.classList.remove(...STATES);
    el.removeAttribute("contenteditable");
    el.removeAttribute("data-shape-selected");
    el.removeAttribute("id");
  }
  copy.querySelectorAll(".doc").forEach((doc) => doc.setAttribute("spellcheck", "false"));
}

/** Absätze und Überschriften direkt im Text, mit ihrer Lage auf der Seitenfläche */
function measure(wrap: HTMLElement): (Block | null)[] {
  const scale = layoutScale(wrap);
  const origin = wrap.getBoundingClientRect().top;
  return Array.from(wrap.querySelector(":scope > div > .doc")?.children ?? [], (el) => {
    if (!/^(P|H1|H2|H3)$/.test(el.tagName)) return null;
    const rect = el.getBoundingClientRect();
    return { top: (rect.top - origin) / scale, bottom: (rect.bottom - origin) / scale, height: getComputedStyle(el).height };
  });
}

/**
 * Leert in der Kopie, was nicht auf dieses Blatt reicht: Die Höhe bleibt, damit alles andere am Platz bleibt, aber die
 * WebView muss nicht für jede Seite den ganzen Text setzen.
 */
function prune(copy: HTMLElement, blocks: (Block | null)[], from: number, to: number) {
  const children = copy.querySelector(":scope > div > .doc")?.children;
  blocks.forEach((block, i) => {
    // Spielraum für Unterlängen und Zeichen, die über ihre Zeile ragen
    if (!block || (block.bottom > from - 100 && block.top < to + 100)) return;
    const el = children?.[i] as HTMLElement | undefined;
    if (!el) return;
    el.style.height = block.height;
    el.replaceChildren();
  });
}

/** Ein leerer Behälter für Blätter, mit dem, was sie in der Oberfläche vom Platz der Seitenfläche erben */
function sheetRoot(wrap: HTMLElement, className: string): HTMLElement {
  const root = document.createElement("div");
  root.className = className;
  root.setAttribute("aria-hidden", "true");
  const inherited = getComputedStyle(wrap.parentElement ?? wrap);
  for (const property of INHERITED) root.style.setProperty(property, inherited.getPropertyValue(property));
  return root;
}

/** Das Blatt der Seite `index` (ab 0): ein Fenster in Papiergröße auf eine Kopie der Seitenfläche */
function buildSheet(wrap: HTMLElement, setup: PageSetup, index: number, blocks: (Block | null)[]): HTMLElement {
  const width = twipsToPx(setup.width);
  const height = twipsToPx(setup.height);
  const stride = height + PAGE_GAP_PX;
  const page = document.createElement("div");
  page.className = "print-page";
  page.style.width = `${width}px`;
  // Eine Spur niedriger als das Papier: sonst rutscht durch Rundung ein leeres Blatt hinter jede Seite
  page.style.height = `${Math.floor(height) - 1}px`;
  const copy = wrap.cloneNode(true) as HTMLElement;
  copy.style.transform = `translateY(${-index * stride}px)`;
  prune(copy, blocks, index * stride, index * stride + height);
  clean(copy);
  page.append(copy);
  return page;
}

/** Seiten als Vorschau (Datei-Ansicht, Seitenübersicht): dieselben Blätter, die auch gedruckt würden */
export function pageSheets(wrap: HTMLElement, setup: PageSetup): (index: number) => HTMLElement {
  const blocks = measure(wrap);
  return (index) => {
    const root = sheetRoot(wrap, "page-preview");
    root.append(buildSheet(wrap, setup, index, blocks));
    return root;
  };
}

/** Die Blätter zum Drucken, fertig gesetzt im Dokument; nach dem Drucken mit `remove()` wieder entfernen */
export async function buildPrintPages(wrap: HTMLElement, setup: PageSetup, pages: number): Promise<HTMLElement> {
  const blocks = measure(wrap);

  // Unter Windows bleiben die Blätter stehen, solange der Druckdialog offen ist (sendToPrinter)
  document.querySelectorAll(".print-root").forEach((old) => old.remove());

  const root = sheetRoot(wrap, "print-root");
  for (let i = 0; i < pages; i++) root.append(buildSheet(wrap, setup, i, blocks));

  // WebView2 nimmt Papier und Ränder aus der Seite; unter Linux setzt sie der Druckauftrag (desktop.rs)
  if (isWindows) {
    const paper = document.createElement("style");
    paper.textContent = `@page { size: ${setup.width / 20}pt ${setup.height / 20}pt; margin: 0; }`;
    root.append(paper);
  }

  document.body.append(root);
  await document.fonts.ready;
  await Promise.all(Array.from(root.querySelectorAll("img"), (img) => img.decode().catch(() => undefined)));
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return root;
}

/** Der Druckdialog von Windows sperrt das Fenster: Wird darin wieder geklickt oder getippt, ist der Dialog zu */
function removeAfterDialog(sheets: HTMLElement) {
  const signs = ["afterprint", "pointerdown", "keydown"];
  const remove = () => {
    sheets.remove();
    signs.forEach((sign) => window.removeEventListener(sign, remove, true));
  };
  signs.forEach((sign) => window.addEventListener(sign, remove, true));
}

/**
 * Druckt die Blätter und räumt sie danach weg: über den Druckdialog, oder mit `target` direkt als PDF dorthin. Gibt
 * `false` zurück, wenn der Dialog abgebrochen wird. Im Browser gibt es nur dessen Druckdialog.
 */
export async function sendToPrinter(sheets: HTMLElement, setup: PageSetup, name: string, target: string | null): Promise<boolean> {
  let dialogOpen = false;
  try {
    if (!inTauri) {
      window.print();
      return true;
    }
    // Papiermaße in Punkt: 1 Punkt = 20 Twips
    const done = await invoke<boolean>("print_document", { width: setup.width / 20, height: setup.height / 20, name, target });
    // Unter Linux ist der Dialog jetzt fertig, unter Windows erst offen
    dialogOpen = isWindows && target === null;
    return done;
  } finally {
    if (dialogOpen) removeAfterDialog(sheets);
    else sheets.remove();
  }
}
