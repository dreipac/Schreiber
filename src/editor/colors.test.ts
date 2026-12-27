import { describe, expect, it } from "vitest";
import { cleanColor, pastedColor } from "./colors";

describe("Textfarben", () => {
  it("lässt nur Hex-Werte und „auto“ gelten", () => {
    expect(cleanColor("c00000")).toBe("C00000");
    expect(cleanColor("auto")).toBe("auto");
    expect(cleanColor("red; background: url(x)")).toBeNull();
    expect(cleanColor(null)).toBeNull();
  });

  it("liest Farben aus eingefügtem HTML, außer Schwarz und fast Weiß", () => {
    expect(pastedColor("rgb(192, 0, 0)")).toBe("C00000");
    expect(pastedColor("#0070c0")).toBe("0070C0");
    expect(pastedColor("rgb(0, 0, 0)")).toBeNull();
    expect(pastedColor("rgb(232, 234, 237)")).toBeNull();
    expect(pastedColor("var(--paper-text)")).toBeNull();
    expect(pastedColor("")).toBeNull();
  });
});
