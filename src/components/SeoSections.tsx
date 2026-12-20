import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Lock,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  Wand2,
  Download,
  Zap,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import type { ToolId } from '../types/pdf';
import {
  LEGAL_POLICY_LINKS,
  LegalPoliciesModal,
  type LegalPolicyPage,
} from './LegalPoliciesModal';

const FAQS = [
  {
    q: 'Is Gear95 really 100% free with no watermarks?',
    a: 'Yes! Gear95 gives you unrestricted access to inline PDF text editing, signing, merging, splitting, compression, conversions, and security tools with zero forced watermarks and zero hidden paywalls.',
  },
  {
    q: 'Are my PDF files uploaded to any external server?',
    a: 'Never. Gear95 processes every PDF directly inside your own browser using pdfjs-dist, pdf-lib, and HTML5 Canvas. Your files stay on your device from start to finish—guaranteeing complete privacy and zero server lag.',
  },
  {
    q: 'How does True Inline Text Editing with background matching work?',
    a: 'When you open a PDF in Gear95, our engine analyzes the PDF text layer (font family, size, weight, and ink color) and automatically samples the exact surrounding pixel color around each word on the rendered canvas. When you edit or replace text, Gear95 blends the background seamlessly so your edits look native to the original document.',
  },
  {
    q: 'Can I edit, sign, or protect password-locked PDFs?',
    a: 'Yes. You can draw, type, or upload signatures, redact sensitive data permanently, add AES-256 password encryption with Protect PDF, or remove passwords from authorized files using Unlock PDF.',
  },
  {
    q: 'What browsers and devices are supported?',
    a: 'Gear95 runs smoothly on modern desktop and mobile browsers including Chrome, Edge, Firefox, and Safari on Windows, macOS, Linux, iOS, and Android.',
  },
];

export const SeoSections: React.FC = () => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="space-y-20 py-14">
      {/* Feature Highlights */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-blue-600 dark:bg-blue-950/70 dark:text-blue-400">
            <Sparkles className="h-3.5 w-3.5" />
            Why Choose Gear95
          </span>
          <h2 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Built for Speed, Privacy &amp; Native Precision
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-base text-slate-600 dark:text-slate-400">
            Everything you expect from a desktop PDF suite, engineered to run instantaneously inside your web browser.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: CheckCircle2,
              title: '100% Free',
              desc: 'Use all 25+ PDF editing, conversion, organization, and security tools with no subscription or page limits.',
              color: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400',
            },
            {
              icon: Wand2,
              title: 'No Watermark',
              desc: 'Export clean, print-ready PDFs, Word documents, and high-DPI images with zero Gear95 branding stamped on them.',
              color: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
            },
            {
              icon: ShieldCheck,
              title: 'Private & Secure',
              desc: '100% client-side execution. Your confidential contracts, invoices, and forms never leave your browser.',
              color: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
            },
            {
              icon: Zap,
              title: 'Lightning Fast',
              desc: 'Zero upload or download queues. Instant canvas rendering, real-time inline edits, and immediate file export.',
              color: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
            },
          ].map((feat) => (
            <div
              key={feat.title}
              className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-blue-900"
            >
              <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl ${feat.color}`}>
                <feat.icon className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {feat.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {feat.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* How to Use Gear95 */}
      <section className="bg-slate-50/90 py-16 dark:bg-slate-900/40">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mb-12 text-center">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              How to Use Gear95
            </h2>
            <p className="mt-2.5 text-base text-slate-600 dark:text-slate-400">
              Edit, convert, or organize any PDF in three effortless steps.
            </p>
          </div>

          <div className="grid gap-8 md:grid-cols-3">
            {[
              {
                step: '01',
                icon: UploadCloud,
                title: 'Select or Drop Your PDF',
                desc: 'Drag and drop your PDF into the hero upload zone or pick any specialized tool from the Gear95 toolbar. Files open locally in milliseconds.',
              },
              {
                step: '02',
                icon: Lock,
                title: 'Edit Inline or Apply Tools',
                desc: 'Click directly on existing text to edit with automatic background matching, add signatures, redact sensitive info, or merge & convert files.',
              },
              {
                step: '03',
                icon: Download,
                title: 'Download Instantly',
                desc: 'Hit the Royal Blue Download button to save your polished PDF, DOCX, CSV, or high-resolution images straight to your device.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="relative rounded-2xl border border-slate-200 bg-white p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/30">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <span className="font-display text-3xl font-extrabold text-slate-200 dark:text-slate-800">
                    {item.step}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Frequently Asked Questions
          </h2>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-400">
            Quick answers about privacy, inline editing, and supported formats.
          </p>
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
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
                >
                  <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {faq.q}
                  </span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-blue-600 transition-transform dark:text-blue-400 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 px-6 py-4 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

const FOOTER_QUICK_TOOLS: Array<{ id: ToolId; label: string }> = [
  { id: 'edit-pdf', label: 'Edit PDF Text & Sign' },
  { id: 'merge-pdf', label: 'Merge PDFs' },
  { id: 'compress-pdf', label: 'Compress PDF (Target KB)' },
  { id: 'jpg-to-pdf', label: 'JPG / Photo to PDF' },
  { id: 'train-journey-card', label: 'Train Journey Card' },
  { id: 'whatsapp-dp-fit', label: 'WhatsApp Full-DP Fit' },
  { id: 'gov-card-a4-print', label: 'ID Card A4 Print Saver' },
  { id: 'exam-resizer', label: 'Exam Photo & Sign Resizer' },
  { id: 'word-docx-editor', label: 'Live Word (.docx) Editor' },
  { id: 'excel-xlsx-editor', label: 'Live Excel (.xlsx) Editor' },
];

export const Footer: React.FC<{
  onGoHome: () => void;
  onOpenAdmin?: () => void;
  onSelectTool?: (toolId: ToolId) => void;
}> = ({ onGoHome, onOpenAdmin, onSelectTool }) => {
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
      <footer className="relative overflow-hidden border-t-4 border-[#2563EB] bg-gradient-to-br from-[#0F172A] via-[#131E3A] to-[#172554] pt-14 pb-10 text-slate-300 shadow-inner">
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
                Fast, 300-DPI print-accurate PDF editor, document scanner, everyday Indian utility makers, and live Office editors engineered for Web, Android, Windows, macOS &amp; iOS.
              </p>
              <div className="inline-flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-300 backdrop-blur-xs">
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

            {/* Middle Column: Quick Tool Links */}
            <div className="md:col-span-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                Quick Tool Links
              </h3>
              <ul className="mt-4 grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                {FOOTER_QUICK_TOOLS.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (onSelectTool) {
                          onSelectTool(item.id);
                        } else {
                          onGoHome();
                        }
                      }}
                      className="text-left font-medium text-slate-300 transition-colors hover:text-sky-300"
                    >
                      {item.label}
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

          {/* Bottom Copyright Bar */}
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
                title="Gear95 Offline Edition"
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
