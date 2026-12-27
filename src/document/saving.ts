/** Die Regeln, unter welchem Namen gespeichert wird */

export const isWordPath = (path: string) => /\.docx$/i.test(path);

/** Pfad mit anderer Endung: "/a/Brief.schreiber" → "/a/Brief.docx"; ohne Endung wird sie angehängt */
export function withExtension(path: string, ext: string): string {
  return path.replace(/\.(schreiber|docx|pdf)$/i, "") + `.${ext}`;
}

/** Vorschlag für die Kopie neben dem Original: "/a/Brief.docx" → "/a/Brief (bearbeitet).docx" */
export function copyPathOf(path: string): string {
  return `${path.replace(/\.(schreiber|docx)$/i, "").replace(/ \(bearbeitet\)$/, "")} (bearbeitet).docx`;
}
