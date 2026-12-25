import logo from "../../assets/logo.svg";

interface LogoProps {
  /** Kantenlänge in Pixel */
  size?: number;
  className?: string;
}

/** Das Zeichen von Schreiber (Quelle: branding/logo.svg). */
export function Logo({ size = 24, className }: LogoProps) {
  return <img src={logo} alt="" width={size} height={size} className={className} draggable={false} aria-hidden="true" />;
}
