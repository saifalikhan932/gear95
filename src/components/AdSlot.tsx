import React from 'react';

interface AdSlotProps {
  variant: 'header' | 'bottom';
  className?: string;
}

export const AdSlot: React.FC<AdSlotProps> = ({ variant, className = '' }) => {
  const isHeader = variant === 'header';

  return (
    <aside
      aria-label={isHeader ? 'Header Advertisement' : 'Tool Bottom Advertisement'}
      className={`mx-auto w-full max-w-5xl px-4 ${className}`}
    >
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-200 bg-slate-50/80 text-center transition-colors dark:border-slate-800 dark:bg-slate-900/50 ${
          isHeader ? 'min-h-[76px] py-2.5' : 'min-h-[96px] py-4'
        }`}
      >
        <span className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Advertisement
        </span>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-block h-2 w-2 rounded-full bg-blue-500/60" />
          <span>
            {isHeader
              ? 'AdSense Responsive Leaderboard Slot (728×90 / Mobile 320×50)'
              : 'AdSense Tool Bottom Responsive Banner (970×90 / 336×280)'}
          </span>
        </div>
      </div>
    </aside>
  );
};
