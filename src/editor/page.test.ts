import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SETUP, MARGIN_PRESETS, fitMargins, marginPresetOf, pageSetupFromPreset, paperOf, withPaper } from "./page";

describe("Seiteneinrichtung", () => {
  it("dreht das Papier und behält Format und Ränder", () => {
    const quer = withPaper(DEFAULT_PAGE_SETUP, "a4", true);
    expect([quer.width, quer.height]).toEqual([16838, 11906]);
    expect(paperOf(quer)).toBe("a4");
    expect(marginPresetOf(quer)).toBe("normal");
  });

  it("erkennt Formate auch mit den Rundungen anderer Programme", () => {
    expect(paperOf({ ...DEFAULT_PAGE_SETUP, width: 11900, height: 16840 })).toBe("a4");
    expect(paperOf({ ...DEFAULT_PAGE_SETUP, width: 10000 })).toBeNull();
  });

  it("lässt beim Wählen der Ränder das Papier, wie es ist", () => {
    const a5 = withPaper(DEFAULT_PAGE_SETUP, "a5", false);
    const narrow = pageSetupFromPreset(MARGIN_PRESETS[1], a5);
    expect([narrow.width, narrow.height, narrow.marginLeft]).toEqual([8391, 11906, 720]);
  });

  it("kleinert Ränder, die keinen Platz für Text lassen", () => {
    const tight = fitMargins({ ...DEFAULT_PAGE_SETUP, marginLeft: 9000, marginRight: 9000 });
    expect(tight.width - tight.marginLeft - tight.marginRight).toBeGreaterThanOrEqual(1440);
    expect(tight.marginLeft).toBe(tight.marginRight);
  });
});
