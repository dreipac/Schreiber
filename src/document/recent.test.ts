import { describe, expect, it } from "vitest";
import { folderOf, groupRecent } from "./recent";

describe("groupRecent", () => {
  const now = new Date(2026, 11, 30, 10, 0).getTime();
  const at = (day: number, hour: number) => ({ path: `/x/${day}-${hour}.docx`, usedAt: new Date(2026, 11, day, hour).getTime() });

  it("teilt nach Kalendertagen und lässt die Reihenfolge stehen", () => {
    const groups = groupRecent([at(30, 9), at(30, 0), at(29, 23), at(28, 23)], now);
    expect(groups.map((g) => [g.label, g.files.length])).toEqual([["Heute", 2], ["Gestern", 1], ["Früher", 1]]);
  });

  it("lässt leere Gruppen weg", () => {
    expect(groupRecent([at(1, 12)], now).map((g) => g.label)).toEqual(["Früher"]);
    expect(groupRecent([], now)).toEqual([]);
  });
});

describe("folderOf", () => {
  it("kürzt das eigene Verzeichnis ab", () => {
    expect(folderOf("/home/anna/Dokumente/Brief.docx")).toBe("~/Dokumente");
    expect(folderOf("/home/anna/Brief.docx")).toBe("~");
  });

  it("lässt andere Orte, wie sie sind", () => {
    expect(folderOf("/mnt/stick/Brief.docx")).toBe("/mnt/stick");
    expect(folderOf("/Brief.docx")).toBe("/");
    expect(folderOf("C:\\Users\\anna\\Brief.docx")).toBe("C:\\Users\\anna");
  });
});
