// Baut latest.json für den Updater: Version, Text, und je System die Adresse der Datei samt Signatur.
// Die App fragt https://github.com/dreipac/Schreiber/releases/latest/download/latest.json ab (siehe src-tauri/tauri.conf.json).
//
//   node scripts/latest-json.mjs --tag v0.2.0 --repo dreipac/Schreiber --windows <Ordner> --linux <Ordner> > latest.json
//
// Die Ordner enthalten die Signaturen: `*-setup.exe.sig` für Windows und `*.AppImage.sig` für das AppImage (beide dürfen im
// selben Ordner liegen). Ein System ohne Ordner fehlt in der Datei (dann bekommt es kein Update von selbst).

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const tag = arg("tag");
const repo = arg("repo");
if (!tag || !repo) {
  console.error("Aufruf: node scripts/latest-json.mjs --tag v0.2.0 --repo dreipac/Schreiber [--windows <Ordner>] [--linux <Ordner>]");
  process.exit(1);
}
const version = tag.replace(/^v/, "");

/** Die Signatur (.sig) der Datei mit dieser Endung im Ordner; die Adresse der Datei ergibt sich aus ihrem Namen */
function artifact(dir, suffix) {
  if (!dir) return null;
  const sig = fs.readdirSync(dir).find((f) => f.endsWith(`${suffix}.sig`));
  if (!sig) throw new Error(`In ${dir} fehlt eine Signatur „*${suffix}.sig“.`);
  const file = sig.slice(0, -".sig".length);
  return { url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(file)}`, signature: fs.readFileSync(path.join(dir, sig), "utf8").trim() };
}

const platforms = {};
const windows = artifact(arg("windows"), "-setup.exe");
const linux = artifact(arg("linux"), ".AppImage");
if (windows) platforms["windows-x86_64"] = windows;
if (linux) platforms["linux-x86_64"] = linux;
if (Object.keys(platforms).length === 0) throw new Error("Weder --windows noch --linux angegeben: es gibt nichts zu beschreiben.");

const notes = execFileSync("node", [path.join(root, "scripts", "release-notes.mjs"), version], { encoding: "utf8" }).trim();

process.stdout.write(`${JSON.stringify({ version, notes, pub_date: new Date().toISOString(), platforms }, null, 2)}\n`);
