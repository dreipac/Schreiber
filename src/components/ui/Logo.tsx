interface LogoProps {
  /** Kantenlänge in Pixel */
  size?: number;
  className?: string;
}

/** Das Zeichen von Schreiber in der Oberfläche: ein beschriebenes Blatt, einfarbig in der Textfarbe (das App-Symbol liegt in branding/logo.svg) */
export function Logo({ size = 24, className }: LogoProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className={className} aria-hidden="true">
      <path d="M4 1.5h8l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 17V3A1.5 1.5 0 0 1 4 1.5z" fill="var(--text)" />
      <path d="M5.5 9.5h8M5.5 12h8M5.5 14.5h5" stroke="var(--bg-app)" strokeWidth="1.3" fill="none" />
    </svg>
  );
}
