import logoBase64 from "./assets/ab-logo-13.jpg.b64?raw";
type BrandLogoProps = { size?: number; className?: string };

export default function BrandLogo({ size = 52, className = "" }: BrandLogoProps) {
  return <div className={`ab-brand-lockup ${className}`} aria-label="AB Software Solution logo" style={{ width: size, height: size, flex: "0 0 auto" }}>
    <img className="ab-brand-symbol" style={{ width: "100%", height: "100%", objectFit: "contain" }} src={`data:image/jpeg;base64,${logoBase64.trim()}`} alt="AB Software Solution"/>
  </div>;
}