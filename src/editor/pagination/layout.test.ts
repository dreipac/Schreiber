import { describe, expect, it } from "vitest";
import { paginate, type BlockBox, type PageGeometry } from "./layout";

/**
 * Kleine Seite: 200 px hoch, je 20 px Rand oben und unten, also 160 px Text = 8 Zeilen à 20 px.
 * Zwischen zwei Seiten liegen 10 px Lücke; die nächste Seite beginnt also bei y = 210 und ihr Text bei y = 230.
 */
const G: PageGeometry = { pageHeight: 200, gap: 10, marginTop: 20, marginBottom: 20 };
const LINE = 20;

let nextPos = 1;

/** Baut einen Block mit `count` Zeilen, dessen erste Zeile bei y = `top` beginnt */
function block(top: number, count: number, extra: Partial<BlockBox> = {}): BlockBox {
  const start = nextPos;
  const lines = Array.from({ length: count }, (_, i) => ({ top: top + i * LINE, bottom: top + (i + 1) * LINE, pos: start + i * 10 }));
  nextPos = start + count * 10 + 2;
  return { end: nextPos - 1, lines, ...extra };
}

describe("paginate", () => {
  it("lässt ein Dokument, das auf eine Seite passt, auf einer Seite", () => {
    const r = paginate([block(20, 8)], G);
    expect(r.pages).toBe(1);
    expect(r.breaks).toEqual([]);
  });

  it("ein leeres Dokument hat eine Seite", () => {
    expect(paginate([], G)).toEqual({ breaks: [], pages: 1 });
  });

  it("bricht einen langen Absatz mitten im Absatz um, nicht erst am Absatzende", () => {
    const b = block(20, 20);
    const r = paginate([b], G);
    expect(r.pages).toBe(3);
    // Acht Zeilen pro Seite: Seite 2 beginnt mit Zeile 8, Seite 3 mit Zeile 16
    expect(r.breaks.map((x) => x.pos)).toEqual([b.lines[8].pos, b.lines[16].pos]);
    expect(r.breaks.every((x) => x.side === -1)).toBe(true);
  });

  it("schiebt die erste Zeile der nächsten Seite genau an deren oberen Rand", () => {
    const b = block(20, 20);
    const r = paginate([b], G);
    // Zeile 8 liegt natürlich bei y = 180; die zweite Seite beginnt bei 230 → 50 px Verschiebung, plus die Zeilenhöhe
    expect(r.breaks[0].height).toBe(LINE + 50);
    // Zeile 16 liegt natürlich bei y = 340; mit der ersten Verschiebung (50) bei 390; die dritte Seite beginnt bei 440
    expect(r.breaks[1].height).toBe(LINE + 50);
  });

  it("vermeidet ein Hurenkind: eine einzelne letzte Zeile kommt nicht allein auf die nächste Seite", () => {
    const b = block(20, 9); // acht Zeilen passen, die neunte käme allein nach oben
    const r = paginate([b], G);
    expect(r.pages).toBe(2);
    expect(r.breaks).toHaveLength(1);
    expect(r.breaks[0].pos).toBe(b.lines[7].pos); // zwei Zeilen wandern auf die nächste Seite
  });

  it("vermeidet einen Schusterjungen: eine einzelne erste Zeile bleibt nicht allein unten", () => {
    const a = block(20, 6); // endet bei y = 140
    const b = block(150, 3); // 10 px Abstand; nur die erste Zeile (150–170) passt noch
    const r = paginate([a, b], G);
    expect(r.pages).toBe(2);
    expect(r.breaks).toHaveLength(1);
    // Der ganze Absatz wandert: Umbruch zwischen den Blöcken, hinter dem Ende von a
    expect(r.breaks[0].pos).toBe(a.end);
    expect(r.breaks[0].side).toBe(1);
  });

  it("zieht bei einem Hurenkind in einem dreizeiligen Absatz den ganzen Absatz nach", () => {
    const a = block(20, 5); // endet bei 120
    const b = block(130, 3); // Zeilen 130–150, 150–170, 170–190; die dritte passt nicht mehr
    const r = paginate([a, b], G);
    expect(r.breaks).toHaveLength(1);
    expect(r.breaks[0].pos).toBe(a.end);
  });

  it("hält eine Überschrift beim folgenden Absatz", () => {
    const a = block(20, 6); // endet bei 140
    const h = block(150, 1, { keepNext: true, keepLines: true }); // 150–170
    const b = block(170, 4); // erste Zeile 170–190 passt nicht mehr
    const r = paginate([a, h, b], G);
    expect(r.pages).toBe(2);
    expect(r.breaks).toHaveLength(1);
    // Der Umbruch rückt vor die Überschrift, also hinter das Ende von a
    expect(r.breaks[0].pos).toBe(a.end);
    // Die Überschrift liegt natürlich bei 150 und gehört an den Rand der nächsten Seite (230)
    expect(r.breaks[0].height).toBe(LINE + 80);
  });

  it("trennt eine Überschrift mit mehreren Zeilen nicht", () => {
    const a = block(20, 6);
    const h = block(150, 2, { keepNext: true, keepLines: true }); // 150–170, 170–190: zweite Zeile passt nicht
    const r = paginate([a, h], G);
    expect(r.breaks).toHaveLength(1);
    expect(r.breaks[0].pos).toBe(a.end);
  });

  it("ignoriert die Absatzregeln, wenn sie nur durch eine leere Seite zu erfüllen wären", () => {
    // Ein Absatz, der höher ist als eine ganze Seite, muss mitten im Absatz umbrechen
    const b = block(20, 12, { keepLines: true });
    const r = paginate([b], G);
    expect(r.pages).toBe(2);
    expect(r.breaks[0].pos).toBe(b.lines[8].pos);
  });

  it("lässt eine einzelne Zeile, die höher ist als die Seite, stehen", () => {
    const tall: BlockBox = { end: 9, lines: [{ top: 20, bottom: 400, pos: 1 }] };
    const r = paginate([tall], G);
    expect(r.pages).toBe(1);
  });

  it("rechnet mit dem Abstand zwischen Absätzen: der Abstand am Seitenanfang entfällt", () => {
    const a = block(20, 8); // füllt die Seite genau bis y = 180
    const b = block(188, 2); // 8 px Abstand davor; liegt natürlich bei 188
    const r = paginate([a, b], G);
    expect(r.pages).toBe(2);
    // Block b beginnt auf der nächsten Seite ohne den Abstand von 8 px: Zeile bei y = 230
    expect(r.breaks[0].pos).toBe(a.end);
    expect(r.breaks[0].height).toBe(LINE + (230 - 188));
  });

  it("zählt die Seiten bei mehreren Absätzen richtig", () => {
    const blocks: BlockBox[] = [];
    let y = 20;
    for (let i = 0; i < 12; i++) {
      blocks.push(block(y, 4));
      y += 4 * LINE + 10;
    }
    const r = paginate(blocks, G);
    // 12 Absätze à 4 Zeilen = 48 Zeilen plus Abstände; mehr als fünf Seiten à 8 Zeilen
    expect(r.pages).toBeGreaterThanOrEqual(6);
    expect(r.breaks).toHaveLength(r.pages - 1);
    // Die Seitennummern zählen hoch
    expect(r.breaks.map((x) => x.page)).toEqual(r.breaks.map((_, i) => i + 1));
  });
});
