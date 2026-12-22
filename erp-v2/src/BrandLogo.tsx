import { CSSProperties } from "react";

export default function BrandLogo({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 96 96" role="img" aria-label="AB Software Solution logo" style={{ flex: "none", overflow: "visible" } as CSSProperties}>
      <defs>
        <linearGradient id="ab13Blue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#52c8ff"/><stop offset=".48" stopColor="#1674dc"/><stop offset="1" stopColor="#082b72"/></linearGradient>
        <linearGradient id="ab13Orange" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ff9a16"/><stop offset="1" stopColor="#ff4b12"/></linearGradient>
        <linearGradient id="ab13Steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#bcecff"/><stop offset="1" stopColor="#3289e8"/></linearGradient>
        <filter id="ab13Shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <g opacity=".98">
        <path d="M29 5 35 10 42 7 47 14 55 13 58 21 66 24 65 33 72 39 68 47 72 55 65 62 65 71 56 73 51 81 43 78 36 84 29 78 20 80 17 71 9 66 12 57 6 50 11 42 8 33 16 28 17 19 26 17Z" fill="url(#ab13Blue)" stroke="#68caff" strokeWidth="1.4"/>
        <circle cx="39" cy="45" r="25" fill="#092d68" stroke="#56b9f5" strokeWidth="2"/>
        <path d="M20 56V39l8-5v8l7-5v19Zm18 0V30h5v26Zm-17-3h25" fill="none" stroke="url(#ab13Steel)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M24 29q4-5 8-1m-4-5q5-6 10-2" fill="none" stroke="#8cddff" strokeWidth="2" strokeLinecap="round"/>
      </g>
      <path d="M38 72 57 20h11l20 52H75l-4-12H54l-4 12Z" fill="url(#ab13Blue)" stroke="#8bdcff" strokeWidth="1"/>
      <path d="M58 38h14c10 0 13 12 5 17 10 6 6 18-6 18H57V62h12c4 0 4-6 0-6H58V46h12c4 0 4-6 0-6H58Z" fill="#073274" stroke="#69bfff" strokeWidth=".7"/>
      <path d="M9 72C31 60 57 57 88 31 83 48 61 66 27 82Z" fill="url(#ab13Orange)" stroke="#ffc15b" strokeWidth="1.2" filter="url(#ab13Shadow)"/>
      <path d="M17 78q29 8 61-1" fill="none" stroke="#6bd5ff" strokeWidth="2" strokeLinecap="round" opacity=".9"/>
    </svg>
  );
}
