import logoBase64 from "./assets/ab-logo-13.jpg.b64?raw";
type BrandLogoProps = { size?: number; className?: string };

export default function BrandLogo({ size = 52, className = "" }: BrandLogoProps) {
  return <div className={`ab-brand-lockup ${className}`} aria-label="AB Software Solution logo">
    <img className="ab-brand-symbol" src={`data:image/jpeg;base64,${logoBase64.trim()}`} alt="AB Software Solution"/>
  </div>;
}