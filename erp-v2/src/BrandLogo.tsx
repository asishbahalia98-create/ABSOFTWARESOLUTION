import { useId } from "react";

type BrandLogoProps = { size?: number; className?: string };

/** Shared AB monogram used by the sign-in screen and ERP navigation. */
export default function BrandLogo({ size = 52, className = "" }: BrandLogoProps) {
  const gradientKey = useId().replace(/:/g, "");
  const gradientA = `abGradA-${gradientKey}`;
  const gradientB = `abGradB-${gradientKey}`;

  return (
    <div
      className={`ab-brand-lockup ${className}`}
      aria-label="AB Software Solution logo"
      role="img"
      style={{ width: size, height: size, flex: "0 0 auto" }}
    >
      <svg
        className="ab-brand-symbol"
        width="120"
        height="80"
        viewBox="0 0 120 80"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ width: "100%", height: "100%", maxWidth: "100%", objectFit: "contain" }}
      >
        <defs>
          <linearGradient id={gradientA} x1="10" y1="75" x2="70" y2="10" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="55%" stopColor="#1E3A8A" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>
          <linearGradient id={gradientB} x1="55" y1="10" x2="115" y2="75" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0284C7" />
            <stop offset="50%" stopColor="#06B6D4" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        <path d="M12 72L42 10H58L74 44L61 44L49 18L26 72H12Z" fill={`url(#${gradientA})`} />
        <path d="M32 52H68L63 62H27L32 52Z" fill={`url(#${gradientA})`} />
        <path d="M58 10H88C101 10 109 16 109 27C109 34 104 39 97 41C106 43 112 49 112 58C112 68 103 72 89 72H58L63 61H88C95 61 99 58 99 53C99 48 95 45 87 45H62L66 35H86C93 35 96 32 96 27C96 22 92 20 86 20H62L58 10Z" fill={`url(#${gradientB})`} />
      </svg>
    </div>
  );
}
