import logo1x from "../../assets/logo/logo-20.png";
import logo2x from "../../assets/logo/logo-40.png";
import logo3x from "../../assets/logo/logo-60.png";

interface LogoProps {
  /** Kantenlänge in Pixel */
  size?: number;
  className?: string;
}

/**
 * Das Logo von Schreiber, dasselbe wie das App-Symbol (branding/). Es liegt je Pixeldichte in passender Größe vor, damit
 * die WebView nicht selbst stark verkleinern muss und es auch bei vergrößerter Oberfläche scharf bleibt.
 */
export function Logo({ size = 20, className }: LogoProps) {
  return <img src={logo1x} srcSet={`${logo1x} 1x, ${logo2x} 2x, ${logo3x} 3x`} width={size} height={size} className={className} alt="" draggable={false} />;
}
