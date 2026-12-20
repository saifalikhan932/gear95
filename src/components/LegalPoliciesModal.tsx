import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  MapPin,
  RefreshCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export type LegalPolicyPage =
  | 'about'
  | 'privacy'
  | 'terms'
  | 'refund'
  | 'disclaimer'
  | 'contact';

export const LEGAL_POLICY_LINKS: Array<{
  id: LegalPolicyPage;
  label: string;
  path: string;
}> = [
  { id: 'about', label: 'About Us', path: '/about-us' },
  { id: 'privacy', label: 'Privacy Policy', path: '/privacy-policy' },
  { id: 'terms', label: 'Terms & Conditions', path: '/terms-and-conditions' },
  { id: 'refund', label: 'Cancellation & Refund Policy', path: '/refund-policy' },
  { id: 'disclaimer', label: 'Disclaimer', path: '/disclaimer' },
  { id: 'contact', label: 'Contact Us', path: '/contact-us' },
];

export function resolveLegalPath(pathname: string): LegalPolicyPage | null {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/about' || clean === '/about-us') return 'about';
  if (clean === '/privacy' || clean === '/privacy-policy') return 'privacy';
  if (clean === '/terms' || clean === '/terms-and-conditions' || clean === '/terms-of-service') {
    return 'terms';
  }
  if (
    clean === '/refund' ||
    clean === '/refund-policy' ||
    clean === '/cancellation-and-refund-policy' ||
    clean === '/cancellation-refund'
  ) {
    return 'refund';
  }
  if (clean === '/disclaimer') return 'disclaimer';
  if (clean === '/contact' || clean === '/contact-us') return 'contact';
  return null;
}

interface LegalPoliciesModalProps {
  activePage: LegalPolicyPage;
  onSelectPage: (page: LegalPolicyPage) => void;
  onClose: () => void;
  fullPage?: boolean;
}

export const LegalPoliciesModal: React.FC<LegalPoliciesModalProps> = ({
  activePage,
  onSelectPage,
  onClose,
  fullPage = false,
}) => {
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);

  const effectiveDate = 'December 11, 2026';

  const content = (
    <div
      onClick={(e) => e.stopPropagation()}
      className={
        fullPage
          ? 'mx-auto w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900'
          : 'relative flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900'
      }
    >
      {/* Top Header + Navigation Tabs */}
      <div className="border-b border-slate-200 bg-slate-50/90 px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-950/60">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {fullPage && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Gear95</span>
              </button>
            )}
            <BrandLogo size="sm" />
          </div>

          {!fullPage && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Policy Switcher Tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {LEGAL_POLICY_LINKS.map((tab) => {
            const active = activePage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setContactSent(false);
                  onSelectPage(tab.id);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-blue-50 hover:text-[#2563EB] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Policy Body */}
      <div className="flex-1 overflow-y-auto px-5 py-6 text-sm leading-relaxed text-slate-600 sm:px-8 dark:text-slate-300">
        {activePage === 'about' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  About Gear95
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  100% Client-Side PDF, Document &amp; Utility Suite • Gwalior, MP, India
                </p>
              </div>
            </div>
            <p>
              Gear95 is built to give students, CSC / MP Online operators, small businesses, and office professionals fast, private document tools across Web, Android, Windows, macOS, and iOS—without uploading sensitive Aadhaar cards, certificates, invoices, or agreements to any third-party file server.
            </p>
            <p>
              Every PDF merge, compression, inline text edit, passport photo sheet, ID card print layout, Word/Excel/PowerPoint conversion, and OCR scan runs directly on your own hardware using open standards and modern web technology.
            </p>
          </div>
        )}

        {activePage === 'privacy' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  Privacy Policy
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Last Updated: {effectiveDate} • Gear95 (Gwalior, MP, India)
                </p>
              </div>
            </div>

            <p>
              Gear95 (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;us&rdquo;) respects your privacy and is committed to protecting personal information associated with your Gear95 account while processing your PDF files strictly on your own device.
            </p>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                1. 100% Client-Side Document Processing
              </h3>
              <p className="mt-1">
                All PDF editing, inline text replacement, photo replacement, signing, merging, splitting, compression, OCR text extraction, and AES-256 encryption are performed locally inside your browser or mobile device memory. Your uploaded PDFs, scanned images, and document contents are never transmitted to or stored on Gear95 servers.
              </p>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                2. Account &amp; Subscription Data We Collect
              </h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>
                  <strong>Authentication Details:</strong> Name, email address, and Firebase User ID (UID) collected via Firebase Authentication (Google Sign-In or Email/Password).
                </li>
                <li>
                  <strong>Single-Device Security Identifier:</strong> A random session ID (<code>deviceSessionId</code>) stored in Cloud Firestore to enforce single-device login protection.
                </li>
                <li>
                  <strong>Subscription &amp; Trial Metadata:</strong> Free trial balance (<code>freeUsesRemaining</code>) and annual subscription expiry timestamp (<code>subscriptionExpiry</code>).
                </li>
                <li>
                  <strong>Payment Verification Reference:</strong> When purchasing the ₹19 / Year Pro plan, payments are processed securely by Razorpay. Gear95 stores only the Razorpay Payment ID, amount (₹19), timestamp, and email address—we never collect or store credit/debit card numbers, CVVs, or UPI PINs.
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                3. Local Browser &amp; App Storage
              </h3>
              <p className="mt-1">
                Browser <code>localStorage</code> and device storage are used exclusively to store your UI theme preference (Light/Dark mode), pinned favorite tools, reusable Signatures Vault entries, and recent on-device file metadata.
              </p>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                4. Data Deletion &amp; Privacy Inquiries
              </h3>
              <p className="mt-1">
                You may request account deletion, data access, or privacy assistance at any time by writing to{' '}
                <a
                  href="mailto:computersaif932@gmail.com"
                  className="font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  computersaif932@gmail.com
                </a>
                .
              </p>
            </div>
          </div>
        )}

        {activePage === 'terms' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                <FileText className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  Terms &amp; Conditions
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Last Updated: {effectiveDate} • Gear95 Digital SaaS
                </p>
              </div>
            </div>

            <p>
              By creating an account or accessing Gear95 across Web, Windows, macOS, Android, or iOS, you agree to be bound by these Terms &amp; Conditions.
            </p>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                1. Service Description &amp; Free Trials
              </h3>
              <p className="mt-1">
                Gear95 provides client-side PDF editing, conversion, document scanning, OCR, and PDF utility software. Each newly registered account receives <strong>2 free document export/conversion trials</strong> to evaluate the software before upgrading.
              </p>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                2. Gear95 Pro Annual Subscription (₹19 / Year)
              </h3>
              <p className="mt-1">
                Continued unlimited access to all PDF tools, exports, scans, and OCR after your 2 free trials requires purchasing a <strong>Gear95 Pro Digital Subscription at ₹19 / Year</strong> (INR 19 inclusive of applicable charges for 365 days of full access). Access activates immediately upon payment confirmation.
              </p>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                3. Single-Device Session Policy
              </h3>
              <p className="mt-1">
                Each Gear95 account is licensed for a single user and supports one active signed-in device session at a time. Signing into the same account on a second device automatically terminates the previous device session. Account sharing or resale is prohibited.
              </p>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                4. User Responsibility &amp; Acceptable Use
              </h3>
              <p className="mt-1">
                Because document processing occurs locally on your device, you retain 100% ownership and responsibility for your files. Always retain backup copies of important documents prior to applying permanent redactions, flattening, or password encryption. You agree not to reverse-engineer, bypass payment/trial controls, or use Gear95 for unlawful activities.
              </p>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                5. Governing Law &amp; Jurisdiction
              </h3>
              <p className="mt-1">
                These Terms are governed by the laws of India, with jurisdiction in <strong>Gwalior, Madhya Pradesh (MP), India</strong>. For legal queries, contact{' '}
                <a
                  href="mailto:computersaif932@gmail.com"
                  className="font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  computersaif932@gmail.com
                </a>
                .
              </p>
            </div>
          </div>
        )}

        {activePage === 'refund' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                <RefreshCcw className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  Cancellation &amp; Refund Policy
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Last Updated: {effectiveDate} • ₹19 / Year Digital Subscription Terms
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-slate-700 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-slate-200">
              <strong>Plan Summary:</strong> Gear95 Pro is a prepaid <strong>₹19 / Year (365 days)</strong> digital software subscription with instant activation and no forced auto-debit renewals.
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                1. Subscription Cancellation Terms
              </h3>
              <p className="mt-1">
                The Gear95 Pro ₹19 / Year subscription is billed as a one-time annual pass for 365 days of full access. There are <strong>no automatic recurring charges</strong> or hidden lock-in fees, so you will never be charged unexpectedly after 365 days unless you manually choose to renew. You may cancel or discontinue use of your account at any time without penalty.
              </p>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                2. Digital Subscription Refund Eligibility
              </h3>
              <p className="mt-1">
                Because Gear95 offers <strong>2 full-featured free trials</strong> prior to purchase and unlocks 365 days of digital Pro software access immediately upon Razorpay payment capture, completed ₹19 / Year subscription purchases are generally non-refundable once Pro access has been used.
              </p>
              <p className="mt-2">
                However, full refunds are promptly issued under any of the following cases:
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>
                  <strong>Duplicate / Accidental Double Payment:</strong> Your account was debited twice for the same ₹19 / Year plan.
                </li>
                <li>
                  <strong>Failed Subscription Activation:</strong> Payment of ₹19 was debited from your bank/UPI/card, but Gear95 Pro did not activate on your account.
                </li>
                <li>
                  <strong>Verified Technical Malfunction:</strong> A core feature malfunction prevented use and our support team is unable to resolve it within 48 hours.
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                3. How to Request a Refund &amp; Processing Time
              </h3>
              <p className="mt-1">
                To request a cancellation inquiry or refund within <strong>7 days</strong> of transaction date, email{' '}
                <a
                  href="mailto:computersaif932@gmail.com"
                  className="font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  computersaif932@gmail.com
                </a>{' '}
                with your registered Gear95 account email and Razorpay Payment ID. Approved refunds are processed back to your original payment method (UPI, Card, NetBanking, or Wallet) within <strong>5–7 business days</strong>.
              </p>
            </div>
          </div>
        )}

        {activePage === 'disclaimer' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                <FileText className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  Disclaimer
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Last Updated: {effectiveDate} • Informational &amp; Productivity Use
                </p>
              </div>
            </div>
            <p>
              <strong>1. Legal &amp; Application Drafts:</strong> Affidavit, Landlord NOC, Municipal Application, Vehicle Sale Agreement, Bank Application, and declaration generators inside Gear95 are provided strictly for typing convenience and informational formatting. They do not constitute legal counsel. Always verify stamp duty, notarization rules, and official portal specifications before submission.
            </p>
            <p>
              <strong>2. Independent Platform:</strong> Gear95 is an independent document software suite and is not affiliated with UIDAI, Income Tax Department, MPESB, Lok Seva Kendra, or any government department or bank. Always keep backup copies of original files before printing or submitting.
            </p>
          </div>
        )}

        {activePage === 'contact' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                <Mail className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  Contact Us
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Customer Support, Billing &amp; Legal Inquiries — Gear95
                </p>
              </div>
            </div>

            {/* Official Contact Details Card */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Mail className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
                  <span>Support Email</span>
                </div>
                <a
                  href="mailto:computersaif932@gmail.com"
                  className="mt-1.5 block break-all text-sm font-bold text-[#2563EB] hover:underline dark:text-blue-400"
                >
                  computersaif932@gmail.com
                </a>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  For ₹19/Year billing, refunds, KYC, and technical help
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <MapPin className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
                  <span>Registered Location</span>
                </div>
                <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  Gear95 Software
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Gwalior, Madhya Pradesh (MP) — 474001, India
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
              <Clock className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" />
              <span>
                <strong>Support Hours:</strong> Monday – Saturday, 10:00 AM – 6:00 PM IST (Response within 24–48 hours)
              </span>
            </div>

            {contactSent ? (
              <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p>
                    Thank you! Your message has been prepared. You can also send directly via email to{' '}
                    <a
                      href={`mailto:computersaif932@gmail.com?subject=${encodeURIComponent(
                        `Gear95 Support Request from ${contactName || contactEmail}`
                      )}&body=${encodeURIComponent(contactMessage)}`}
                      className="underline"
                    >
                      computersaif932@gmail.com
                    </a>
                    .
                  </p>
                </div>
              </div>
            ) : (
              <form
                className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30"
                onSubmit={(e) => {
                  e.preventDefault();
                  setContactSent(true);
                }}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Your Name
                    </label>
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Full name"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Your Email
                    </label>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Message / Billing Query
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Share your question or Razorpay Payment ID for support..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#1D4ED8]"
                  >
                    Submit Message
                  </button>
                  <a
                    href="mailto:computersaif932@gmail.com"
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    Email Support Directly
                  </a>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (fullPage) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 dark:bg-[#0F172A]">
        {content}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      {content}
    </div>
  );
};
