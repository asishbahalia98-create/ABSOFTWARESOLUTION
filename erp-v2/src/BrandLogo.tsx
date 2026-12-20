import { CSSProperties } from "react";

export default function BrandLogo({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 96 96" role="img" aria-label="AB Software Solution logo" style={{ flex: "none" } as CSSProperties}>
      <defs>
        <linearGradient id="abMark" x1="12%" y1="5%" x2="88%" y2="95%"><stop offset="0%" stopColor="#8deaff"/><stop offset="48%" stopColor="#3989ff"/><stop offset="100%" stopColor="#1747a7"/></linearGradient>
        <linearGradient id="abGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#fff" stopOpacity=".72"/><stop offset="100%" stopColor="#8bdcff" stopOpacity=".08"/></linearGradient>
        <filter id="abShadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <path d="M48 4 85 25v46L48 92 11 71V25Z" fill="url(#abMark)" stroke="#a7eaff" strokeOpacity=".8" strokeWidth="2"/>
      <path d="M48 10 79 28v39L48 85 17 67V28Z" fill="url(#abGlass)" stroke="#fff" strokeOpacity=".55"/>
      <path d="M28 65 43 29h10l15 36H56l-3-8H42l-3 8Zm17-17h5l-2.5-8Z" fill="#fff" filter="url(#abShadow)"/>
      <path d="M54 29h10c9 0 13 11 5 17 10 5 6 19-5 19H54V56h9c4 0 4-6 0-6h-9V42h8c4 0 4-5 0-5h-8Z" fill="#d8f8ff"/>
      <circle cx="78" cy="18" r="4" fill="#a6f4ff"/><path d="M77 8q9 1 11 10" fill="none" stroke="#a6f4ff" strokeWidth="2" strokeLinecap="round"/>
    </svg>
  );
}
