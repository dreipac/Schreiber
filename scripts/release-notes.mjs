// Gibt den Abschnitt eines Releases aus CHANGELOG.md aus (für den Text des Releases auf GitHub).
//
//   node scripts/release-notes.mjs 0.2.0     Abschnitt "## 0.2.0 …" bis zum nächsten "## "

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = (process.argv[2] ?? "").replace(/^v/, "");
if (!version) {
  console.error("Aufruf: node scripts/release-notes.mjs 0.2.0");
  process.exit(1);
}

const text = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8").replace(/\r\n/g, "\n");
const escaped = version.replace(/\./g, "\\.");
const match = new RegExp(`^## ${escaped}\\b[^\\n]*\\n+([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(text);
if (!match) {
  console.error(`Im CHANGELOG.md gibt es keinen Abschnitt für ${version}.`);
  process.exit(1);
}
console.log(match[1].trim());
