import { describe, expect, it } from "vitest";
import { cleanTabStops, decimalSplit, tabEnd, withTab, withoutTab, type TabStop } from "./tabs";

const stop = (pos: number, type: TabStop["type"] = "left", leader: TabStop["leader"] = "none"): TabStop => ({ pos, type, leader });
/** Twips → px: 15 Twips sind 1 px */
const px = (twips: number) => twips / 15;

describe("Tabstopps", () => {
  it("bereinigt: sortiert, ohne Doppelte, ungültige fallen weg", () => {
    expect(cleanTabStops([stop(2000, "right"), { pos: 1000 }, stop(2000), { pos: -5 }, { pos: 99999 }, { pos: "x" }, null, stop(500, "decimal", "dot")])).toEqual([
      stop(500, "decimal", "dot"),
      stop(1000),
      stop(2000),
    ]);
    expect(cleanTabStops([])).toBeNull();
    expect(cleanTabStops("nichts")).toBeNull();
    expect(cleanTabStops([{ pos: 100, type: "seltsam", leader: "?" }])).toEqual([stop(100)]);
  });

  it("setzt und löscht einzelne Stopps", () => {
    const a = withTab(null, stop(1000));
    const b = withTab(a, stop(1000, "right", "dot"));
    expect(b).toEqual([stop(1000, "right", "dot")]);
    expect(withTab(b, stop(500))).toHaveLength(2);
    expect(withoutTab(b, 1000)).toBeNull();
  });

  it("springt zum ersten eigenen Stopp rechts vom Tabulator", () => {
    const stops = [stop(1500), stop(3000), stop(6000)];
    expect(tabEnd(stops, px(100), () => 0).end).toBe(px(1500));
    expect(tabEnd(stops, px(1500), () => 0).end).toBe(px(3000));
    expect(tabEnd(stops, px(2900), () => 0).end).toBe(px(3000));
  });

  it("rechtsbündig und zentriert: der Text steht links vom Stopp, passt er nicht, gilt der nächste", () => {
    const stops = [stop(3000, "right"), stop(6000, "center")];
    // 40 px Text links vom rechten Stopp (200 px)
    expect(tabEnd(stops, px(100), () => 40).end).toBe(px(3000) - 40);
    // Der Text ist breiter als der Platz bis zum Stopp: weiter zum nächsten (zentriert: halbe Breite)
    expect(tabEnd(stops, px(100), (s) => (s.type === "right" ? 500 : 30)).end).toBe(px(6000) - 30);
  });

  it("Standardabstände gelten erst hinter dem letzten eigenen Stopp", () => {
    const grid = px(720);
    // Kein eigener Stopp rechts: nächstes Vielfaches von 720 Twips
    expect(tabEnd([], 10, () => 0).end).toBeCloseTo(grid);
    expect(tabEnd([], grid, () => 0).end).toBeCloseTo(2 * grid);
    // Ein eigener Stopp bei 3000: davor keine Standardstopps, dahinter wieder
    const stops = [stop(3000)];
    expect(tabEnd(stops, 10, () => 0).end).toBeCloseTo(px(3000));
    expect(tabEnd(stops, px(3000), () => 0).end).toBeCloseTo(px(3600));
    expect(tabEnd(stops, px(3000), () => 0, 708).end).toBeCloseTo(px(3540));
  });

  it("dezimal: zählt bis zum letzten Komma oder Punkt", () => {
    expect(decimalSplit("1.234,50")).toBe(5);
    expect(decimalSplit("99,9")).toBe(2);
    expect(decimalSplit("12.5")).toBe(2);
    expect(decimalSplit("ohne")).toBe(4);
  });
});
