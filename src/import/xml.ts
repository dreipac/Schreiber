/**
 * Ein kleiner XML-Leser für die Teile einer .docx-Datei (document.xml, styles.xml, ...). Er kennt Elemente, Attribute,
 * Text, CDATA und die fünf vordefinierten Entitäten samt Zeichenverweisen; Namensräume bleiben als Präfix im Namen
 * ("w:p"), wie Word sie schreibt. Eigene Entitäten (DOCTYPE) werden nie aufgelöst, so kann eine Datei den Leser nicht
 * mit verschachtelten Entitäten aufblähen.
 */

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlChild[];
}

/** Ein Kindknoten: ein Element oder Text */
export type XmlChild = XmlElement | string;

export const isEl = (node: XmlChild | undefined): node is XmlElement => typeof node === "object" && node !== null;

/** Elemente, in denen auch reiner Leerraum Text ist; sonst entfällt der Leerraum zwischen Elementen */
const TEXT_ELEMENTS = new Set(["w:t", "w:delText", "w:instrText", "a:t", "w:delInstrText"]);

const ENTITY = /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g;

function decode(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(ENTITY, (_, e: string) => {
    if (e === "amp") return "&";
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "quot") return '"';
    if (e === "apos") return "'";
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

const ATTRIBUTE = /\s*([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;

export function parseXml(src: string): XmlElement {
  const root: XmlElement = { name: "#root", attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  const top = () => stack[stack.length - 1];
  const addText = (raw: string) => {
    const parent = top();
    if (!TEXT_ELEMENTS.has(parent.name) && raw.trim() === "") return;
    parent.children.push(decode(raw));
  };

  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) {
      addText(src.slice(i));
      break;
    }
    if (lt > i) addText(src.slice(i, lt));

    if (src.startsWith("<!--", lt)) {
      const end = src.indexOf("-->", lt + 4);
      if (end < 0) throw new Error("XML: Kommentar nicht geschlossen");
      i = end + 3;
    } else if (src.startsWith("<![CDATA[", lt)) {
      const end = src.indexOf("]]>", lt);
      if (end < 0) throw new Error("XML: CDATA nicht geschlossen");
      top().children.push(src.slice(lt + 9, end));
      i = end + 3;
    } else if (src.startsWith("<?", lt)) {
      const end = src.indexOf("?>", lt);
      if (end < 0) throw new Error("XML: Anweisung nicht geschlossen");
      i = end + 2;
    } else if (src.startsWith("<!", lt)) {
      // DOCTYPE: bis zum Ende der Deklaration überspringen (auch mit [ ... ])
      let depth = 0;
      let j = lt + 2;
      for (; j < n; j++) {
        const c = src[j];
        if (c === "[") depth++;
        else if (c === "]") depth--;
        else if (c === ">" && depth <= 0) break;
      }
      i = j + 1;
    } else if (src[lt + 1] === "/") {
      const end = src.indexOf(">", lt);
      if (end < 0) throw new Error("XML: Endtag nicht geschlossen");
      const name = src.slice(lt + 2, end).trim();
      if (stack.length < 2 || top().name !== name) throw new Error(`XML: unerwartetes Ende von <${name}>`);
      stack.pop();
      i = end + 1;
    } else {
      let j = lt + 1;
      while (j < n && !/[\s/>]/.test(src[j])) j++;
      const el: XmlElement = { name: src.slice(lt + 1, j), attrs: {}, children: [] };
      for (;;) {
        ATTRIBUTE.lastIndex = j;
        const m = ATTRIBUTE.exec(src);
        if (!m) break;
        el.attrs[m[1]] = decode(m[2] ?? m[3] ?? "");
        j = ATTRIBUTE.lastIndex;
      }
      while (j < n && /\s/.test(src[j])) j++;
      let selfClosing = false;
      if (src[j] === "/") {
        selfClosing = true;
        j++;
      }
      if (src[j] !== ">") throw new Error(`XML: Tag <${el.name}> ist fehlerhaft`);
      top().children.push(el);
      if (!selfClosing) stack.push(el);
      i = j + 1;
    }
  }
  if (stack.length !== 1) throw new Error(`XML: <${top().name}> wurde nicht geschlossen`);
  const first = root.children.find(isEl);
  if (!first) throw new Error("XML: kein Inhalt");
  return first;
}

/** Alle Kindelemente (mit diesem Namen, falls angegeben) */
export function els(node: XmlElement | undefined, name?: string): XmlElement[] {
  if (!node) return [];
  return node.children.filter((c): c is XmlElement => isEl(c) && (name === undefined || c.name === name));
}

/** Das erste Kindelement mit diesem Namen */
export function el(node: XmlElement | undefined, name: string): XmlElement | undefined {
  if (!node) return undefined;
  for (const c of node.children) if (isEl(c) && c.name === name) return c;
  return undefined;
}

/** Das erste Element mit diesem Namen irgendwo darunter (Tiefensuche) */
export function findDesc(node: XmlElement | undefined, name: string): XmlElement | undefined {
  if (!node) return undefined;
  for (const c of node.children) {
    if (!isEl(c)) continue;
    if (c.name === name) return c;
    const deeper = findDesc(c, name);
    if (deeper) return deeper;
  }
  return undefined;
}

/** Aller Text unter dem Knoten */
export function textOf(node: XmlChild | undefined): string {
  if (node === undefined) return "";
  if (!isEl(node)) return node;
  return node.children.map(textOf).join("");
}
