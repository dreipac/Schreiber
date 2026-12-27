import { describe, expect, it } from "vitest";
import { DEFAULT_SCALE, SCALE_STEPS, readAppScale } from "./appScale";

describe("Größe der Programmoberfläche", () => {
  it("hat 100 % als Standard, eine Stufe kleiner als die bisherige Größe (110 %)", () => {
    const factor = (label: number) => SCALE_STEPS.find((s) => s.label === label)?.factor;
    expect(DEFAULT_SCALE).toBe(100);
    expect(factor(110)).toBe(1);
    expect(factor(100)).toBeLessThan(1);
    expect(factor(100)).toBeGreaterThan(factor(90)!);
  });

  it("hat aufsteigende, eindeutige Stufen", () => {
    const labels = SCALE_STEPS.map((s) => s.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect([...labels].sort((a, b) => a - b)).toEqual(labels);
    const factors = SCALE_STEPS.map((s) => s.factor);
    expect([...factors].sort((a, b) => a - b)).toEqual(factors);
  });

  it("nimmt ohne gespeicherte Wahl den Standard", () => {
    expect(readAppScale()).toBe(DEFAULT_SCALE);
  });
});
