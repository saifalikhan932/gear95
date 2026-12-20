import React, { useState } from 'react';
import { Gauge } from 'lucide-react';

interface TargetKbSelectorProps {
  targetKb: number | null;
  onChange: (kb: number | null) => void;
  label?: string;
  compact?: boolean;
}

const PRESETS: Array<{ label: string; value: number | null }> = [
  { label: 'Original', value: null },
  { label: '50 KB', value: 50 },
  { label: '100 KB', value: 100 },
  { label: '200 KB', value: 200 },
  { label: '250 KB', value: 250 },
  { label: '500 KB', value: 500 },
];

export const TargetKbSelector: React.FC<TargetKbSelectorProps> = ({
  targetKb,
  onChange,
  label = 'Target File Size (KB)',
  compact = false,
}) => {
  const isPreset = targetKb === null || PRESETS.some((p) => p.value === targetKb);
  const [customMode, setCustomMode] = useState(!isPreset);
  const [customValue, setCustomValue] = useState<number>(
    targetKb && !isPreset ? targetKb : 150
  );

  const activeIsCustom = customMode || (targetKb !== null && !PRESETS.some((p) => p.value === targetKb));

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/50 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
          <Gauge className="h-3.5 w-3.5 text-[#2563EB]" />
          <span>{label}</span>
        </span>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {targetKb ? `Optimizes output ≤ ${targetKb} KB` : 'Full original quality'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map((preset) => {
          const selected = !activeIsCustom && targetKb === preset.value;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setCustomMode(false);
                onChange(preset.value);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                selected
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {preset.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setCustomMode(true);
            onChange(Math.max(10, customValue || 150));
          }}
          className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
            activeIsCustom
              ? 'bg-[#2563EB] text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          Custom KB
        </button>

        {activeIsCustom && (
          <div className="ml-1 inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-2.5 py-1 dark:border-blue-800 dark:bg-slate-900">
            <input
              type="number"
              min={10}
              max={10000}
              value={targetKb ?? customValue}
              onChange={(e) => {
                const next = Math.max(10, Math.min(10000, Number(e.target.value) || 10));
                setCustomValue(next);
                onChange(next);
              }}
              aria-label="Custom Target KB"
              className="w-20 bg-transparent text-xs font-extrabold text-slate-900 outline-none dark:text-white"
            />
            <span className="text-[11px] font-bold text-slate-400">KB</span>
          </div>
        )}
      </div>
    </div>
  );
};
