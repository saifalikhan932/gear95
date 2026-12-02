import React, { useId } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const Gear95Mark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => {
  const uid = useId().replace(/:/g, '');
  const bgGradId = `gear95LogoBg-${uid}`;
  const foldGradId = `gear95LogoFold-${uid}`;

  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgGradId} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={foldGradId} x1="20.5" y1="7.5" x2="25.5" y2="12.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DBEAFE" />
          <stop offset="100%" stopColor="#93C5FD" />
        </linearGradient>
      </defs>
      {/* Crisp rounded-square app icon */}
      <rect width="36" height="36" rx="9" fill={`url(#${bgGradId})`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.16" />

      {/* Minimalist white document with folded corner */}
      <path
        d="M11 7.5h9.5l5 5v14a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2v-17a2 2 0 0 1 2-2Z"
        fill="#FFFFFF"
      />
      <path d="M20.5 7.5V11a1.5 1.5 0 0 0 1.5 1.5h3.5l-5-5Z" fill={`url(#${foldGradId})`} />

      {/* Subtle precision gear emblem in the center */}
      <circle
        cx="17.25"
        cy="20.25"
        r="4.3"
        stroke="#2563EB"
        strokeWidth="1.9"
        strokeDasharray="1.75 1.627"
      />
      <circle cx="17.25" cy="20.25" r="3.2" fill="#2563EB" />
      <circle cx="17.25" cy="20.25" r="1.4" fill="#FFFFFF" />
    </svg>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const iconDim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-10 h-10' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-2xl' : 'text-[22px]';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <Gear95Mark className={`${iconDim} shrink-0 drop-shadow-xs`} />
      <div className="flex flex-col leading-none">
        <span className={`font-display font-extrabold tracking-[-0.03em] ${textSize}`}>
          <span className="text-[#0F172A] dark:text-white">Gear</span>
          <span className="text-[#2563EB] dark:text-[#3B82F6]">95</span>
        </span>
        {showTagline && (
          <span className="mt-0.5 text-[10px] font-medium tracking-wide text-slate-500 dark:text-slate-400">
            Free Online PDF Editor &amp; All-in-One Tools
          </span>
        )}
      </div>
    </div>
  );
};
