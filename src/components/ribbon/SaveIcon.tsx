/**
 * Das Zeichen für "Speichern": eine Diskette in Linien wie die übrigen Zeichen des Menübands, mit abgeschrägter Ecke, Schieber
 * und den zwei Textzeilen aus dem Programmlogo auf dem Etikett.
 */
export function SaveIcon({ strokeWidth = 1.6 }: { size?: number; strokeWidth?: number }) {
  return (
    // Etwas größer als die übrigen Zeichen, der Strich dafür in derselben Stärke
    <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={(strokeWidth * 22) / 28} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3h11.2a2 2 0 0 1 1.4.6l2.8 2.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M8 3v3.8a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V3" />
      <path d="M6.500 21v-7a1.500 1.500 0 0 1 1.500-1.500h8a1.500 1.500 0 0 1 1.500 1.500v7" />
      <path d="M9.500 15.8h5M9.500 18.4h3" />
    </svg>
  );
}
