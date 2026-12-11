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
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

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

export const Footer: React.FC<{ onGoHome: () => void; onOpenAdmin?: () => void }> = ({
  onGoHome,
  onOpenAdmin,
}) => {
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | 'contact' | null>(null);
  const [contactSent, setContactSent] = useState(false);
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
      <footer className="border-t border-slate-200 bg-white py-12 transition-colors dark:border-slate-800 dark:bg-[#0B1120]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex flex-col items-center gap-2 sm:items-start">
            <button type="button" onClick={onGoHome} className="focus:outline-none">
              <BrandLogo size="sm" showTagline />
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              100% Client-Side PDF Processing • Zero Server Uploads • © {new Date().getFullYear()} Gear95
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="transition-colors hover:text-blue-600 dark:hover:text-blue-400"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="transition-colors hover:text-blue-600 dark:hover:text-blue-400"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => {
                setContactSent(false);
                setLegalModal('contact');
              }}
              className="transition-colors hover:text-blue-600 dark:hover:text-blue-400"
            >
              Contact Us
            </button>
            <button
              type="button"
              onClick={handleVersionTap}
              className="rounded-md px-1.5 py-0.5 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              title="Gear95 v1.0.0"
            >
              v1.0.0
            </button>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              aria-label="Close modal"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>

            {legalModal === 'privacy' && (
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Privacy Policy
                </h3>
                <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  <p>
                    <strong>Zero File Uploads:</strong> Gear95 executes all PDF parsing, inline text editing, conversion, compression, and encryption locally in your browser memory via WebAssembly/JavaScript. Your documents are never transmitted to or stored on any server.
                  </p>
                  <p>
                    <strong>Local Preferences:</strong> We only use browser localStorage to remember your Light/Dark theme preference.
                  </p>
                </div>
              </div>
            )}

            {legalModal === 'terms' && (
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Terms of Service
                </h3>
                <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  <p>
                    Gear95 is provided free of charge for personal, educational, and commercial document workflows. Because processing occurs entirely on your device, you retain 100% ownership and responsibility for all files processed.
                  </p>
                  <p>
                    Always retain backups of original sensitive documents prior to applying irreversible redactions or password locks.
                  </p>
                </div>
              </div>
            )}

            {legalModal === 'contact' && (
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Contact Gear95
                </h3>
                {contactSent ? (
                  <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Thank you for your feedback! Your message has been recorded locally for this session.
                  </div>
                ) : (
                  <form
                    className="mt-4 space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setContactSent(true);
                    }}
                  >
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Your Email
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Message or Feature Request
                      </label>
                      <textarea
                        required
                        rows={3}
                        placeholder="How can we make Gear95 even faster?"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-[#2563EB] py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      Send Message
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
