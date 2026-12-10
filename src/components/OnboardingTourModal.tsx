import React, { useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  FileEdit,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { Gear95Mark } from './BrandLogo';
import { hapticTap } from '../utils/haptics';

interface OnboardingTourModalProps {
  onComplete: () => void;
}

const SLIDES = [
  {
    icon: FileEdit,
    badge: 'Slide 1 of 3',
    title: 'Real PDF & In-Place Photo Editing',
    desc: 'Tap existing PDF words to edit text with auto-matched backgrounds, or select any embedded photo to crop, adjust, and replace it seamlessly.',
    accent: 'from-[#2563EB] to-[#1D4ED8]',
  },
  {
    icon: Camera,
    badge: 'Slide 2 of 3',
    title: 'Camera Document Scanner & OCR',
    desc: 'Scan paper documents into crisp multi-page PDFs with B&W filters, and extract copyable English & Hindi text completely offline using on-device OCR.',
    accent: 'from-indigo-600 to-blue-700',
  },
  {
    icon: ShieldCheck,
    badge: 'Slide 3 of 3',
    title: '100% Offline Privacy & Vault',
    desc: 'Zero server uploads. Protect files with AES-256 passwords, reuse saved signatures from your Signatures Vault, and lock Gear95 with Biometrics.',
    accent: 'from-emerald-600 to-teal-700',
  },
];

export const OnboardingTourModal: React.FC<OnboardingTourModalProps> = ({ onComplete }) => {
  const [step, setStep] = useState(0);
  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Top Hero Gradient */}
        <div
          className={`relative flex flex-col items-center justify-center bg-gradient-to-br ${current.accent} px-6 pb-8 pt-10 text-center text-white`}
        >
          <button
            type="button"
            onClick={() => {
              hapticTap('light');
              onComplete();
            }}
            aria-label="Skip welcome tour"
            className="absolute right-4 top-4 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white hover:bg-white/25"
          >
            Skip
          </button>

          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 shadow-inner backdrop-blur">
            <current.icon className="h-8 w-8 text-white" />
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider">
            <Sparkles className="h-3 w-3" />
            {current.badge}
          </span>
        </div>

        {/* Body */}
        <div className="p-6 text-center">
          <div className="mb-2 flex items-center justify-center gap-2">
            <Gear95Mark className="h-6 w-6" />
            <span className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              Welcome to Gear<span className="text-[#2563EB] dark:text-blue-400">95</span>
            </span>
          </div>

          <h2 className="font-display mt-2 text-xl font-extrabold text-slate-900 dark:text-white">
            {current.title}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {current.desc}
          </p>

          {/* Dots */}
          <div className="mt-6 flex items-center justify-center gap-2">
            {SLIDES.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => {
                  hapticTap('light');
                  setStep(idx);
                }}
                className={`h-2 rounded-full transition-all ${
                  idx === step
                    ? 'w-7 bg-[#2563EB]'
                    : 'w-2 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          {/* CTA */}
          <button
            type="button"
            onClick={() => {
              hapticTap('medium');
              if (isLast) onComplete();
              else setStep((s) => s + 1);
            }}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 hover:bg-[#1D4ED8] active:scale-[0.98]"
          >
            {isLast ? (
              <>
                <Check className="h-4 w-4" />
                <span>Get Started</span>
              </>
            ) : (
              <>
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onComplete}
          aria-label="Close"
          className="sr-only"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
