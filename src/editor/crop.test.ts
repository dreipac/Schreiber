import { describe, expect, it } from "vitest";
import { NO_CROP, cleanCrop, croppedSize, dragCrop } from "./crop";

describe("Zuschneiden", () => {
  it("verwirft leere und unsinnige Werte", () => {
    expect(cleanCrop(null)).toBeNull();
    expect(cleanCrop(NO_CROP)).toBeNull();
    expect(cleanCrop({ l: 0.6, r: 0.6 })).toBeNull();
    expect(cleanCrop({ l: -1, t: 0.25 })).toEqual({ l: 0, t: 0.25, r: 0, b: 0 });
  });

  it("zieht nur die Kanten des Griffs und bleibt im Bild", () => {
    expect(dragCrop(NO_CROP, "nw", 50, 20, 200, 100)).toEqual({ l: 0.25, t: 0.2, r: 0, b: 0 });
    expect(dragCrop(NO_CROP, "e", 40, 40, 200, 100)).toEqual(NO_CROP);
    // bis auf den Mindestrest
    expect(dragCrop(NO_CROP, "w", 999, 0, 200, 100).l).toBeCloseTo(1 - 12 / 200);
  });

  it("behält den Maßstab des Bildes", () => {
    const half = { l: 0.5, t: 0, r: 0, b: 0 };
    expect(croppedSize(200, 100, null, half)).toEqual({ width: 100, height: 100 });
    expect(croppedSize(100, 100, half, NO_CROP)).toEqual({ width: 200, height: 100 });
  });
});
