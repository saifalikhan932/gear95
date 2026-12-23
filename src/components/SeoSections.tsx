import React, { useState } from 'react';
import { ChevronDown, ShieldCheck, Sparkles } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import {
  LEGAL_POLICY_LINKS,
  LegalPoliciesModal,
  type LegalPolicyPage,
} from './LegalPoliciesModal';

const FAQS = [
  {
    q: 'Are my PDF files uploaded to any server?',
    a: 'Never. Gear95 processes every PDF locally on your own device using pdfjs-dist, pdf-lib, and Canvas. Your documents stay 100% private from start to export.',
  },
  {
    q: 'How does seamless inline text editing keep Hindi and English formatting intact?',
    a: 'Gear95 detects exact font families, weights, sizes, and ink colors on each text span, uses surgical sub-string diffing to leave untouched words completely undisturbed, and clones surrounding pixels via multi-directional texture inpainting.',
  },
  {
    q: 'Can I edit password-protected PDFs like e-Aadhaar?',
    a: 'Yes. Opening an encrypted PDF prompts you interactively for the document password so you can unlock, edit, sign, and export a clean 300-DPI copy.',
  },
  {
    q: 'What is included with Gear95 Pro?',
    a: 'Every signed-in user starts with 2 free full exports. Gear95 Pro (₹19/Month or ₹149/Year) unlocks unlimited offline PDF exports, custom stamps, signatures, and 300-DPI print downloads across Web, Android, Windows, macOS, and iOS.',
  },
];

export const SeoSections: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <section className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <div className="mb-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Frequently Asked Questions</span>
        </span>
        <h2 className="font-display mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          Fast, Clean &amp; Built Strictly for PDF Editing
        </h2>
      </div>

      <div className="space-y-3">
        {FAQS.map((faq, idx) => {
          const isOpen = openFaq === idx;
          return (
            <div
              key={faq.q}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors dark:border-slate-800 dark:bg-slate-900/70"
            >
              <button
                type="button"
                onClick={() => setOpenFaq(isOpen ? null : idx)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
              >
                <span className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  {faq.q}
                </span>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-[#2563EB] transition-transform dark:text-blue-400 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="border-t border-slate-100 px-5 py-3.5 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  {faq.a}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const Footer: React.FC<{
  onGoHome: () => void;
  onEditPdf: () => void;
  onOpenAdmin?: () => void;
}> = ({ onGoHome, onEditPdf, onOpenAdmin }) => {
  const [legalModal, setLegalModal] = useState<LegalPolicyPage | null>(null);
  const [versionTaps, setVersionTaps] = useState(0);

  const handleVersionTap = () => {
    if (!onOpenAdmin) return;
    const next = versionTaps + 1;
    if (next >= 5) {
      setVersionTaps(0);
      onOpenAdmin();
    } else {
      setVersionTaps(next);
      setTimeout(() => setVersionTaps(0), 1800);
    }
  };

  return (
    <>
      <footer className="relative overflow-hidden border-t-4 border-[#2563EB] bg-gradient-to-br from-[#0F172A] via-[#131E3A] to-[#172554] pt-12 pb-8 text-slate-300 shadow-inner">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[640px] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl"
        />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            {/* Left Column: Brand & 100% Offline Privacy Promise */}
            <div className="space-y-4 md:col-span-5">
              <button type="button" onClick={onGoHome} className="focus:outline-none">
                <BrandLogo size="sm" showTagline lightText />
              </button>
              <p className="max-w-md text-sm leading-relaxed text-slate-300/90">
                Lightweight, 300-DPI print-accurate offline PDF Editor engineered for Web, Android, Windows, macOS &amp; iOS.
              </p>
              <div className="inline-flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-300">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>100% Offline Privacy Promise • Files Stay on Your Device</span>
              </div>
              <p className="text-xs text-slate-400">
                Official Support:{' '}
                <a
                  href="mailto:computersaif932@gmail.com"
                  className="font-semibold text-sky-400 hover:text-sky-300 hover:underline"
                >
                  computersaif932@gmail.com
                </a>
              </p>
            </div>

            {/* Middle Column: Core PDF Editor */}
            <div className="md:col-span-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                Gear95 PDF Editor
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {[
                  'Edit Text Seamlessly (Hindi & English)',
                  'Add Ink Signatures, Images & Stamps',
                  'Unlock Protected PDFs (e-Aadhaar)',
                  '300-DPI Crisp Export & Target KB',
                ].map((label) => (
                  <li key={label}>
                    <button
                      type="button"
                      onClick={onEditPdf}
                      className="text-left font-medium text-slate-300 transition-colors hover:text-sky-300"
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Right Column: Legal & Company Pages */}
            <div className="md:col-span-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                Company &amp; Legal
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm font-medium text-slate-300">
                {LEGAL_POLICY_LINKS.map((link) => (
                  <li key={link.id}>
                    <a
                      href={link.path}
                      onClick={(e) => {
                        e.preventDefault();
                        setLegalModal(link.id);
                      }}
                      className="transition-colors hover:text-sky-300"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row">
            <div>© {new Date().getFullYear()} Gear95. All rights reserved. Zero Server File Uploads.</div>
            <div className="flex items-center gap-3">
              <a
                href="mailto:computersaif932@gmail.com"
                className="font-semibold text-sky-400 hover:text-sky-300"
              >
                computersaif932@gmail.com
              </a>
              <button
                type="button"
                onClick={handleVersionTap}
                className="rounded-md bg-white/5 px-2 py-0.5 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
                title="Gear95 PDF Editor"
              >
                v1.0.0
              </button>
            </div>
          </div>
        </div>
      </footer>

      {legalModal && (
        <LegalPoliciesModal
          activePage={legalModal}
          onSelectPage={setLegalModal}
          onClose={() => setLegalModal(null)}
        />
      )}
    </>
  );
};
