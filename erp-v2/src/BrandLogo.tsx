type BrandLogoProps = { size?: number; className?: string };

export default function BrandLogo({ size = 52, className = "" }: BrandLogoProps) {
  return <div className={`ab-brand-lockup ${className}`} aria-label="AB Software Solution Enterprise Resource Planning">
    <svg className="ab-brand-symbol" width={size} height={Math.round(size * .76)} viewBox="0 0 360 274" role="img" aria-label="AB company logo">
      <defs><linearGradient id="ab-letter-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f0f4fa"/><stop offset="1" stop-color="#c3d1e2"/></linearGradient></defs>
      <path d="M54 184 137 15 267 184 202 177 164 112 126 180Z" fill="#ed1019"/>
      <path d="M171 15h105c46 0 71 23 71 62 0 22-11 39-30 49 23 8 36 26 36 52 0 43-29 68-79 68H171l-39-54h177c15 0 24-8 24-20s-9-19-24-19H185v-53h121c13 0 21-7 21-18s-8-17-21-17H171Z" fill="url(#ab-letter-b)" stroke="#ffffff" strokeWidth="3" strokeLinejoin="round"/>
      <path d="M20 228c73-47 128-47 190-27 64 20 101 32 130 20 22-9 35-23 47-41-18 39-43 67-78 78-52 17-111-8-165-24-52-15-88-12-124 4Z" fill="#ed1019"/>
    </svg>
    <span>AB SOFTWARE SOLUTION</span>
    <small>ENTERPRISE RESOURCE PLANNING</small>
  </div>;
}
