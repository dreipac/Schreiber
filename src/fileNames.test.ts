import { expect, test } from "vitest";

// Unter Windows ist "Datei.tsx" dieselbe wie "datei.ts": Dort bricht der Bau ab, unter Linux fällt es nicht auf.
test("keine Module, die sich nur in der Groß- und Kleinschreibung unterscheiden", () => {
  const paths = Object.keys(import.meta.glob("./**/*.{ts,tsx}"));
  const names = paths.map((p) => p.replace(/\.tsx?$/, "").toLowerCase());
  expect(paths.length).toBeGreaterThan(50);
  expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
});
