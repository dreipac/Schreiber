import { MAX_NOTE_START, NOTE_FORMATS, NOTE_FORMAT_LABELS, type NoteNumbering, type NoteSettings } from "../../editor/notes";
import { sameStyle, withStyle, type DocStyles } from "../../editor/styles";
import { UnitBox } from "../ribbon/UnitBox";
import { Checkbox } from "../ui/Checkbox";
import { Select } from "../ui/Select";

/** Die beiden Vorlagen, die der Dialog "Fuß- und Endnoten ändern" gemeinsam bearbeitet */
export type NoteStyles = Pick<DocStyles, "footnote" | "endnote">;

/** Die Zählweise der Fuß- und Endnoten samt dem Weg, sie zu ändern (sie gehört zur Seite, nicht zur Vorlage) */
export interface NoteNumberingSetting {
  value: NoteSettings;
  onChange: (value: NoteSettings) => void;
}

/** Übernimmt nur, was sich geändert hat: sonst gälte das Dokument ohne Grund als bearbeitet */
export function applyNoteStyles(styles: DocStyles, next: NoteStyles, onStyles: (styles: DocStyles) => void) {
  let out = styles;
  for (const id of ["footnote", "endnote"] as const) if (!sameStyle(out[id], next[id])) out = withStyle(out, id, next[id]);
  if (out !== styles) onStyles(out);
}

const FORMATS = NOTE_FORMATS.map((format) => ({ value: format, label: NOTE_FORMAT_LABELS[format] }));

/** Womit gezählt wird, ab wann und (bei Fußnoten) ob jede Seite neu beginnt */
export function NoteNumberFields({ name, foot, value, onChange }: { name: string; foot: boolean; value: NoteNumbering; onChange: (value: NoteNumbering) => void }) {
  return (
    <>
      <div className="sd-row">
        <Select size="sm" ariaLabel={`Zahlenformat der ${name}`} value={value.format} options={FORMATS} onChange={(format) => onChange({ ...value, format })} />
        <div className="sd-start">
          <UnitBox label="Beginnt bei" ariaLabel={`${name} beginnen bei`} value={value.start} min={1} max={MAX_NOTE_START} digits={0} onCommit={(start) => onChange({ ...value, start })} />
        </div>
      </div>
      {foot && (
        <div className="sd-row">
          <Checkbox label="Auf jeder Seite neu beginnen" checked={value.restartEachPage} onChange={(restartEachPage) => onChange({ ...value, restartEachPage })} />
        </div>
      )}
    </>
  );
}

/**
 * Die Vorschau für eine Fuß- oder Endnote: ein Satz mit der Zahl, der Trennstrich und darunter die Note in ihrer Vorlage.
 * Die Fußnote steht am Ende der Seite, die Endnote gleich nach dem Text.
 */
export function NotePreview({ foot, label, body, style }: { foot: boolean; label: string; body: React.CSSProperties; style: React.CSSProperties }) {
  return (
    <>
      <p className="sd-other">
        {foot ? "So endet eine Seite im Dokument. Der Text läuft bis hierher und bricht dann um, damit unten Platz für die Fußnote bleibt." : "So endet das Dokument. Nach dem letzten Absatz folgen die Endnoten, auch wenn die Seite noch nicht voll ist."}
      </p>
      <p className="sd-body" style={body}>
        Die Terrasse wird im Frühling neu angelegt.<sup>{label}</sup> Dafür holen wir drei Angebote ein.
      </p>
      {foot && <div className="sd-spacer" />}
      <div className="sd-sep" />
      <p className="sd-sample" style={style}>
        <sup>{label}</sup> Stand laut Gemeinde, Januar. So sieht der Text der {foot ? "Fußnote" : "Endnote"} aus, auch wenn er in eine zweite Zeile läuft.
      </p>
    </>
  );
}
