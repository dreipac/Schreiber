import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "vitest";
import { DEFAULT_PAGE_SETUP } from "../editor/page";
import { buildDocx } from "./docx";

/**
 * Baut aus tests/compare/fixture.json die Datei fixture.docx in dem Ordner, den COMPARE_OUT nennt. Läuft nur dafür:
 * tests/compare/run.sh startet es und vergleicht das Ergebnis mit LibreOffice.
 */
it.skipIf(!process.env.COMPARE_OUT)("schreibt fixture.docx für den Vergleich mit LibreOffice", async () => {
  const out = process.env.COMPARE_OUT as string;
  mkdirSync(out, { recursive: true });
  const content = JSON.parse(readFileSync(process.env.COMPARE_FIXTURE ?? join(__dirname, "../../tests/compare/fixture.json"), "utf8"));
  writeFileSync(join(out, "fixture.docx"), await buildDocx(content, DEFAULT_PAGE_SETUP, { title: "Vergleich" }));
});
