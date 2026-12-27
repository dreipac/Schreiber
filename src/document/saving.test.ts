import { describe, expect, it } from "vitest";
import { MAX_RECENT, parseRecent, withRecent, withoutRecent } from "./recent";
import { parseEntry } from "./recovery";
import { copyPathOf, withExtension } from "./saving";

describe("Speichern", () => {
  it("schlägt neben dem Original eine Kopie vor", () => {
    expect(copyPathOf("/a/Brief.docx")).toBe("/a/Brief (bearbeitet).docx");
    expect(copyPathOf("/a/Brief (bearbeitet).docx")).toBe("/a/Brief (bearbeitet).docx");
    expect(withExtension("/a/b.c/Brief", "docx")).toBe("/a/b.c/Brief.docx");
    expect(withExtension("/a/Brief.schreiber", "docx")).toBe("/a/Brief.docx");
  });
});

describe("Zuletzt verwendet", () => {
  it("setzt das neueste nach vorn, ohne Doppelte, und kürzt", () => {
    let list = parseRecent(null);
    for (let i = 0; i < MAX_RECENT + 3; i++) list = withRecent(list, `/a/${i}.docx`, i);
    expect(list).toHaveLength(MAX_RECENT);
    list = withRecent(list, "/a/5.docx", 99);
    expect(list.map((f) => f.path).slice(0, 2)).toEqual(["/a/5.docx", "/a/12.docx"]);
    expect(list).toHaveLength(MAX_RECENT);
    expect(withoutRecent(list, "/a/5.docx")[0].path).toBe("/a/12.docx");
  });

  it("übersteht kaputte Daten", () => {
    expect(parseRecent("{")).toEqual([]);
    expect(parseRecent('[{"path":1},{"path":"/x","usedAt":2}]')).toEqual([{ path: "/x", usedAt: 2 }]);
  });
});

describe("Automatisches Sichern", () => {
  it("liest nur vollständige Stände", () => {
    expect(parseEntry("x")).toBeNull();
    expect(parseEntry('{"name":"a"}')).toBeNull();
    expect(parseEntry('{"name":"a","savedAt":1,"document":"{}"}')).toEqual({ name: "a", path: null, word: null, savedAt: 1, document: "{}" });
  });
});
