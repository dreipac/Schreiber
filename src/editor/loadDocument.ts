import type { Editor, JSONContent } from "@tiptap/react";
import { EditorState } from "@tiptap/pm/state";

/**
 * Ersetzt den ganzen Inhalt durch ein anderes Dokument und beginnt den Verlauf von vorn: Mit "Rückgängig" kommt man
 * nicht in das vorherige Dokument zurück. Wirft einen Fehler, wenn der Inhalt nicht zum Aufbau von Dokumenten passt.
 */
export function loadDocument(editor: Editor, content: JSONContent): void {
  const doc = editor.schema.nodeFromJSON(content);
  doc.check();
  const state = EditorState.create({ doc, plugins: editor.state.plugins });
  editor.view.updateState(state);
  // Menüband und Statusleiste hören auf Transaktionen; eine leere sagt ihnen, dass sich der Zustand geändert hat
  editor.view.dispatch(editor.state.tr);
  editor.commands.refreshPagination();
}

export const EMPTY_DOCUMENT: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };
