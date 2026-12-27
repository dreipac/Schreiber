/**
 * Eigene Symbole zum Einfügen: Die neue Zeile oder Spalte ist ausgefüllt und trägt ein Plus, die vorhandene Tabelle ist
 * nur umrissen. So sieht man auf einen Blick, wo etwas dazukommt.
 */

type Side = "above" | "below" | "left" | "right";

function InsertIcon({ side }: { side: Side }) {
  const row = side === "above" || side === "below";
  const first = side === "above" || side === "left";
  // Der neue Streifen ist 7 breit, die vorhandene Tabelle 10, dazwischen 2
  const strip = first ? 2.5 : 14.5;
  const table = first ? 11.5 : 2.5;
  return (
    <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {row ? (
        <>
          <rect x={2.5} y={table} width={19} height={10} rx={1.5} />
          <path d={`M2.5 ${table + 5}h19M12 ${table}v10`} />
          <rect x={2.5} y={strip} width={19} height={7} rx={1.5} fill="currentColor" />
          <path d={`M12 ${strip + 1.6}v3.8M10.1 ${strip + 3.5}h3.8`} stroke="var(--bg-app)" strokeWidth={1.5} />
        </>
      ) : (
        <>
          <rect x={table} y={2.5} width={10} height={19} rx={1.5} />
          <path d={`M${table + 5} 2.5v19M${table} 12h10`} />
          <rect x={strip} y={2.5} width={7} height={19} rx={1.5} fill="currentColor" />
          <path d={`M${strip + 3.5} 10.1v3.8M${strip + 1.6} 12h3.8`} stroke="var(--bg-app)" strokeWidth={1.5} />
        </>
      )}
    </svg>
  );
}

export const RowAboveIcon = () => <InsertIcon side="above" />;
export const RowBelowIcon = () => <InsertIcon side="below" />;
export const ColumnLeftIcon = () => <InsertIcon side="left" />;
export const ColumnRightIcon = () => <InsertIcon side="right" />;
