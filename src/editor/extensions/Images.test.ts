import { describe, expect, it } from "vitest";
import { fitToWidth } from "./Images";

describe("fitToWidth", () => {
  it("lässt ein Bild, das in den Text passt, in Originalgröße", () => {
    expect(fitToWidth(300, 200, 600)).toEqual({ width: 300, height: 200 });
  });

  it("verkleinert ein zu breites Bild auf die Textbreite und behält das Seitenverhältnis", () => {
    expect(fitToWidth(1200, 600, 600)).toEqual({ width: 600, height: 300 });
  });
});
