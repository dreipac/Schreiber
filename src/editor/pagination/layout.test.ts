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

  it("lässt den leeren Absatz, der nur den Seitenumbruch trägt, unten überragen", () => {
    const full = block(20, 8);
    const carrier = block(180, 1, { mayOverflow: true });
    const next = block(200, 1, { breakBefore: true });
    const r = paginate([full, carrier, next], G);
    expect(r.pages).toBe(2);
    // Der Platzhalter steht hinter dem leeren Absatz und rechnet mit dessen wahrer Höhe (y = 200 bis 230)
    expect(r.breaks).toEqual([{ mode: "inline", pos: carrier.end, side: 1, height: LINE + 30, page: 1 }]);
  });

  it("ein leeres Dokument hat eine Seite", () => {
    expect(paginate([], G)).toEqual({ breaks: [], pages: 1, starts: [0], blockPages: [], notes: [[]], notePages: {}, endnotes: [] });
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

  describe("Tabellen und Bilder", () => {
    /** Eine Tabellenzeile: ein einziger Block mit einer Zeile */
    const row = (top: number, height: number, table: number, extra: Partial<BlockBox> = {}): BlockBox => {
      const start = nextPos;
      nextPos += 10;
      return { kind: "row", table, start, end: start + 8, lines: [{ top, bottom: top + height, pos: start + 1 }], ...extra };
    };

    it("bricht zwischen zwei Zeilen derselben Tabelle mit einer leeren Zeile um", () => {
      const rows = Array.from({ length: 10 }, (_, i) => row(20 + i * LINE, LINE, 1));
      const r = paginate(rows, G);
      expect(r.pages).toBe(2);
      expect(r.breaks).toHaveLength(1);
      expect(r.breaks[0]).toMatchObject({ mode: "row", pos: rows[8].start, page: 1 });
      // Die neunte Zeile beginnt auf Seite 2 ganz oben: 230 - 180 = 50 px mehr
      expect(r.breaks[0].height).toBe(230 - (20 + 8 * LINE));
    });

    it("zerteilt keine Tabellenzeile, auch wenn sie nur halb passt", () => {
      const rows = [row(20, 150, 1), row(170, 50, 1)];
      const r = paginate(rows, G);
      expect(r.pages).toBe(2);
      expect(r.breaks[0]).toMatchObject({ mode: "row", pos: rows[1].start });
    });

    it("setzt hinter Text einen Platzhalter in dessen letzte Zeile, auch wenn die Tabelle folgt", () => {
      const text = block(20, 7);
      const rows = [row(160, 20, 1), row(180, 20, 1)];
      const r = paginate([text, ...rows], G);
      // Die erste Tabellenzeile passt (bis 180), die zweite nicht
      expect(r.breaks).toHaveLength(1);
      expect(r.breaks[0].mode).toBe("row");
    });

    it("gibt einem Block hinter einer Tabelle Abstand nach oben, wenn dort die Seite wechselt", () => {
      const rows = Array.from({ length: 8 }, (_, i) => row(20 + i * LINE, LINE, 1));
      const after = block(180, 3);
      const withStart: BlockBox = { ...after, kind: "text", start: 5000 };
      const r = paginate([...rows, withStart], G);
      expect(r.breaks).toHaveLength(1);
      // Davor steht eine Tabellenzeile, kein Text: der Absatz bekommt Abstand nach oben (nicht in der Zeile davor)
      expect(r.breaks[0]).toMatchObject({ mode: "margin", pos: 5000 });
      expect(r.breaks[0].height).toBe(230 - 180);
    });

    it("beginnt die ganze Tabelle auf der neuen Seite, wenn die erste Zeile nicht mehr passt und Text davor steht", () => {
      const text = block(20, 7);
      const rows = [row(160, 30, 1), row(190, 30, 1)];
      const r = paginate([text, ...rows], G);
      expect(r.pages).toBe(2);
      // Davor steht Text: Platzhalter am Ende des Absatzes
      expect(r.breaks[0]).toMatchObject({ mode: "inline", pos: text.end, side: 1 });
    });

    it("gibt einer Tabelle Abstand nach oben, wenn ein Bild davor steht", () => {
      const image: BlockBox = { kind: "object", start: 100, end: 101, lines: [{ top: 20, bottom: 170, pos: 100 }] };
      const rows = [row(178, 30, 7), row(208, 30, 7)];
      const r = paginate([image, ...rows], G);
      expect(r.breaks[0]).toMatchObject({ mode: "margin", pos: 7 });
    });
  });

  describe("Seite jedes Blocks (für die Seitenzahlen im Inhaltsverzeichnis)", () => {
    it("nennt die Seite, auf der jeder Block beginnt", () => {
      // Fünf Absätze zu je vier Zeilen; auf eine Seite passen acht Zeilen
      const blocks = Array.from({ length: 5 }, (_, i) => block(20 + i * 4 * LINE, 4));
      const r = paginate(blocks, G);
      expect(r.pages).toBe(3);
      expect(r.blockPages).toEqual([0, 0, 1, 1, 2]);
    });
  });

  describe("Seitenumbruch davor", () => {
    it("beginnt eine neue Seite, auch wenn der Block noch passen würde", () => {
      const a = block(20, 2);
      const b = block(60, 2, { breakBefore: true });
      const c = block(100, 2);
      const r = paginate([a, b, c], G);
      expect(r.pages).toBe(2);
      expect(r.blockPages).toEqual([0, 1, 1]);
      expect(r.breaks).toHaveLength(1);
      expect(r.breaks[0]).toMatchObject({ mode: "inline", page: 1 });
    });

    it("macht keine leere Seite, wenn der Block ohnehin oben auf einer Seite steht", () => {
      const r = paginate([block(20, 8), block(180, 2, { breakBefore: true })], G);
      expect(r.pages).toBe(2);
      expect(r.blockPages).toEqual([0, 1]);
    });

    it("gilt für den ersten Block des Dokuments nicht", () => {
      const r = paginate([block(20, 2, { breakBefore: true })], G);
      expect(r.pages).toBe(1);
    });

    it("zwei Umbrüche hintereinander ergeben zwei Seiten", () => {
      const r = paginate([block(20, 1), block(40, 1, { breakBefore: true }), block(60, 1, { breakBefore: true })], G);
      expect(r.blockPages).toEqual([0, 1, 2]);
    });
  });
});

describe("Fußnoten", () => {
  // Seite 200 px, Ränder 20: 160 px für Text, Trennstrich 10 px; Zeilen je 20 px
  const g = { pageHeight: 200, gap: 0, marginTop: 20, marginBottom: 20, noteSeparator: 10 };
  const note = (id: string, count: number) => ({ id, lines: Array.from({ length: count }, (_, i) => (i + 1) * 10) });
  /** Ein Absatz mit `count` Zeilen ab `top`; `notes` je Zeile */
  const para = (count: number, notes: Record<number, ReturnType<typeof note>[]> = {}, top = 20) => ({
    end: count * 10,
    widowControl: false,
    lines: Array.from({ length: count }, (_, i) => ({ top: top + i * 20, bottom: top + i * 20 + 20, pos: i * 10, ...(notes[i] ? { notes: notes[i] } : {}) })),
  });

  it("zieht die Höhe der Fußnoten von der Seite ab", () => {
    expect(paginate([para(8)], g).pages).toBe(1);
    const result = paginate([para(8, { 0: [note("a", 2)] })], g);
    expect(result.pages).toBe(2);
    // 160 - 10 - 20 = 130 px: sechs Zeilen bleiben
    expect(result.breaks[0].pos).toBe(60);
    expect(result.notes[0]).toEqual([{ id: "a", top: 0, height: 20 }]);
    expect(result.notes[1]).toEqual([]);
  });

  it("nimmt eine Zeile, die samt Fußnote nicht mehr passt, auf die nächste Seite", () => {
    const result = paginate([para(8, { 6: [note("a", 3)] })], g);
    // Sieben Zeilen (140 px) und die Fußnote (30 px) passen nicht zusammen auf die Seite
    expect(result.breaks[0].pos).toBe(60);
    expect(result.notes[0]).toEqual([]);
    expect(result.notes[1]).toEqual([{ id: "a", top: 0, height: 30 }]);
  });

  it("lässt eine lange Fußnote auf der nächsten Seite weiterlaufen", () => {
    const result = paginate([para(8, { 4: [note("a", 8)] })], g);
    // Zeile 5 endet bei 100 px: 160 - 100 - 10 = 50 px für die Fußnote
    expect(result.breaks[0].pos).toBe(50);
    expect(result.notes[0]).toEqual([{ id: "a", top: 0, height: 50 }]);
    expect(result.notes[1]).toEqual([{ id: "a", top: 50, height: 30 }]);
  });

  it("legt für den Rest am Ende eine Seite an", () => {
    const result = paginate([para(2, { 1: [note("a", 20)] })], g);
    expect(result.pages).toBe(2);
    expect(result.breaks).toEqual([]);
    expect(result.notes[0]).toEqual([{ id: "a", top: 0, height: 110 }]);
    expect(result.notes[1]).toEqual([{ id: "a", top: 110, height: 90 }]);
  });

  it("setzt Endnoten unter den letzten Absatz und weiter auf neue Seiten", () => {
    const short = paginate([para(2)], g, [note("e", 3)]);
    expect(short.pages).toBe(1);
    expect(short.endnotes[0]).toEqual({ top: 40, continued: false, notes: [{ id: "e", top: 0, height: 30 }] });

    // Die Seite ist voll: die Endnote steht oben auf der nächsten, mit kurzem Strich
    const full = paginate([para(8)], g, [note("e", 2)]);
    expect(full.pages).toBe(2);
    expect(full.endnotes[0]).toBeUndefined();
    expect(full.endnotes[1]).toEqual({ top: 0, continued: false, notes: [{ id: "e", top: 0, height: 20 }] });

    const long = paginate([para(2)], g, [note("e", 20)]);
    expect(long.endnotes[0]?.notes).toEqual([{ id: "e", top: 0, height: 110 }]);
    expect(long.endnotes[1]).toEqual({ top: 0, continued: true, notes: [{ id: "e", top: 110, height: 90 }] });
  });

  it("lässt über den Fußnoten derselben Seite Platz für die Endnoten", () => {
    // Text 40 px, Fußnote samt Strich 40 px: für die Endnoten bleiben unter ihrem Strich 70 px
    const result = paginate([para(2, { 0: [note("a", 3)] })], g, [note("e", 12)]);
    expect(result.endnotes[0]?.notes).toEqual([{ id: "e", top: 0, height: 70 }]);
    expect(result.endnotes[1]?.notes).toEqual([{ id: "e", top: 70, height: 50 }]);
    expect(result.notePages).toEqual({ a: 0 });
  });
});
