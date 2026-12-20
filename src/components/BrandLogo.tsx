import React, { useId } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  lightText?: boolean;
  className?: string;
}

export const Gear95Mark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => {
  const uid = useId().replace(/:/g, '');
  const bgGradId = `g95Bg-${uid}`;
  const glossGradId = `g95Gloss-${uid}`;
  const cardGradId = `g95Card-${uid}`;
  const foldGradId = `g95Fold-${uid}`;
  const numGradId = `g95Num-${uid}`;
  const shadowId = `g95Shadow-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgGradId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E40AF" />
        </linearGradient>
        <linearGradient id={glossGradId} x1="8" y1="4" x2="46" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={cardGradId} x1="16" y1="14" x2="48" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={foldGradId} x1="36" y1="13" x2="48" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0F2FE" />
          <stop offset="100%" stopColor="#93C5FD" />
        </linearGradient>
        <linearGradient id={numGradId} x1="20" y1="28" x2="42" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E40AF" />
        </linearGradient>
        <filter id={shadowId} x="10" y="10" width="46" height="50" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#0F172A" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Vibrant Royal Blue Rounded-Square Backdrop */}
      <rect width="64" height="64" rx="16" fill={`url(#${bgGradId})`} />
      {/* Glossy top-left sheen */}
      <path d="M16 0h32c8.84 0 16 7.16 16 16v8C48 31 24 31 0 24V16C0 7.16 7.16 0 16 0Z" fill={`url(#${glossGradId})`} />
      <rect x="1" y="1" width="62" height="62" rx="15" stroke="#FFFFFF" strokeOpacity="0.24" strokeWidth="1.2" />

      {/* Subtle 3D precision gear accent behind the fold */}
      <g opacity="0.52">
        <circle
          cx="45"
          cy="19"
          r="9.2"
          stroke="#BAE6FD"
          strokeWidth="3.6"
          strokeDasharray="3.8 3.42"
        />
        <circle cx="45" cy="19" r="6.8" fill="#60A5FA" fillOpacity="0.55" />
        <circle cx="45" cy="19" r="2.8" fill="#1E40AF" fillOpacity="0.7" />
      </g>

      {/* Floating Frosted 3D Glass Document Card */}
      <g filter={`url(#${shadowId})`}>
        <path
          d="M17 13h19.5L48 24.5V48a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4V17a4 4 0 0 1 4-4Z"
          fill={`url(#${cardGradId})`}
        />
        <path
          d="M17 13.6h19.2L47.4 24.8V48a3.4 3.4 0 0 1-3.4 3.4H17a3.4 3.4 0 0 1-3.4-3.4V17a3.4 3.4 0 0 1 3.4-3.4Z"
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="1.1"
        />
        {/* 3D Folded Corner Flap */}
        <path d="M36.5 13v8a3.5 3.5 0 0 0 3.5 3.5h8L36.5 13Z" fill={`url(#${foldGradId})`} />
      </g>

      {/* Crisp Royal Blue '95' Emblem on the Frosted Card */}
      <text
        x="30.5"
        y="42.5"
        textAnchor="middle"
        fill={`url(#${numGradId})`}
        fontFamily="Plus Jakarta Sans, Inter, system-ui, sans-serif"
        fontWeight="800"
        fontSize="19.5"
        letterSpacing="-1"
      >
        95
      </text>
    </svg>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showTagline = false,
  lightText = false,
  className = '',
}) => {
  const iconDim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-10 h-10' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-2xl' : 'text-[22px]';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <Gear95Mark className={`${iconDim} shrink-0 drop-shadow-xs`} />
      <div className="flex flex-col leading-none">
        <span className={`font-display font-extrabold tracking-[-0.03em] ${textSize}`}>
          <span className={lightText ? 'text-white' : 'text-[#0F172A] dark:text-white'}>
            Gear
          </span>
          <span className={lightText ? 'text-sky-400' : 'text-[#2563EB] dark:text-[#3B82F6]'}>
            95
          </span>
        </span>
        {showTagline && (
          <span
            className={`mt-0.5 text-[10px] font-medium tracking-wide ${
              lightText ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Free Online PDF Editor &amp; All-in-One Tools
          </span>
        )}
      </div>
    </div>
  );
};
