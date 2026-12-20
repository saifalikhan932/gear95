import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Megaphone,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Unlock,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ADMIN_OWNER_EMAIL, auth } from '../lib/firebase';
import type { GlobalAnnouncementConfig, PaymentRecord, SaasUserProfile } from '../types/saas';
import { exportSheetToCsvBlob, exportSheetsToXlsxBlob, type SpreadsheetSheet } from '../utils/ooxmlOffice';
import { A4_CANVAS_PORTRAIT, UI_FONT_STACK, canvasesToPdfOutput, createCanvas } from '../utils/pdfCanvasCore';
import { downloadBytes } from '../utils/pdfWorker';
import { BrandLogo } from './BrandLogo';
import { AdminVerificationCard } from './AdminPinModal';

interface AdminDashboardViewProps {
  onBack: () => void;
  verified?: boolean;
}

const formatDate = (ts?: number | null) => {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  onBack,
  verified = false,
}) => {
  const {
    user,
    subscribeAdminData,
    adminGrantPro,
    adminResetFreeTrials,
    adminRevokePro,
    adminToggleBlock,
    siteAnnouncement,
    updateSiteAnnouncement,
    isDemoMode,
  } = useAuth();

  const isAdminAuthorized = Boolean(
    user &&
      user.email?.toLowerCase() === ADMIN_OWNER_EMAIL &&
      auth.currentUser?.email?.toLowerCase() === ADMIN_OWNER_EMAIL
  );

  const [adminUnlocked, setAdminUnlocked] = useState(verified);
  const [users, setUsers] = useState<SaasUserProfile[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [query, setQuery] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<string | null>(null);

  // Live Global Announcement Banner State
  const [bannerEnabled, setBannerEnabled] = useState(siteAnnouncement.enabled);
  const [bannerBadge, setBannerBadge] = useState(siteAnnouncement.badge || 'LIVE UPDATE');
  const [bannerText, setBannerText] = useState(siteAnnouncement.text || '');
  const [bannerColor, setBannerColor] = useState<GlobalAnnouncementConfig['color']>(
    siteAnnouncement.color || 'blue'
  );
  const [bannerSavedMsg, setBannerSavedMsg] = useState('');

  useEffect(() => {
    setBannerEnabled(siteAnnouncement.enabled);
    setBannerBadge(siteAnnouncement.badge || 'LIVE UPDATE');
    setBannerText(siteAnnouncement.text || '');
    setBannerColor(siteAnnouncement.color || 'blue');
  }, [siteAnnouncement]);

  useEffect(() => {
    setAdminUnlocked(verified);
  }, [verified]);

  useEffect(() => {
    if (!isAdminAuthorized) {
      onBack();
      return;
    }
    if (!adminUnlocked) {
      return;
    }
    return subscribeAdminData(setUsers, setPayments);
  }, [isAdminAuthorized, adminUnlocked, onBack, subscribeAdminData]);

  const now = Date.now();
  const activeProCount = useMemo(
    () =>
      users.filter(
        (u) => !u.isBlocked && u.subscriptionExpiry && u.subscriptionExpiry > now
      ).length,
    [users, now]
  );

  const totalRevenue = useMemo(
    () => payments.reduce((sum, p) => sum + (Number(p.amountInr) || 0), 0),
    [payments]
  );

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [users, query]);

  const runUserAction = async (uid: string, fn: () => Promise<void>) => {
    setBusyUid(uid);
    try {
      await fn();
    } finally {
      setBusyUid(null);
    }
  };

  const buildAdminSheets = (): SpreadsheetSheet[] => {
    const userRows: string[][] = [
      ['UID', 'Name', 'Email', 'Plan Status', 'Plan ID', 'Pro Expiry', 'Trials Used', 'Blocked', 'Joined Date'],
      ...users.map((u) => {
        const isPro = Boolean(u.subscriptionExpiry && u.subscriptionExpiry > Date.now());
        return [
          u.uid,
          u.displayName || 'User',
          u.email,
          u.isBlocked ? 'BANNED' : isPro ? 'PRO ACTIVE' : 'FREE',
          u.subscriptionPlan || (isPro ? 'pro' : 'free'),
          formatDate(u.subscriptionExpiry),
          String(u.trialsUsed ?? 0),
          u.isBlocked ? 'YES' : 'NO',
          formatDate(u.createdAt),
        ];
      }),
    ];

    const paymentRows: string[][] = [
      ['Payment ID', 'Order ID', 'User Email', 'Plan ID', 'Amount (INR)', 'Method', 'Status', 'Date'],
      ...payments.map((p) => [
        p.razorpayPaymentId || p.id,
        p.razorpayOrderId || '-',
        p.email,
        p.planId || (p.amountInr >= 100 ? 'yearly_149' : 'monthly_19'),
        String(p.amountInr || 0),
        p.method,
        p.status,
        formatDate(p.createdAt),
      ]),
    ];

    return [
      { name: 'Users Directory', cells: userRows },
      { name: 'Revenue Payments', cells: paymentRows },
    ];
  };

  const handleExportExcel = async () => {
    setExportBusy('xlsx');
    try {
      const blob = await exportSheetsToXlsxBlob(buildAdminSheets());
      await downloadBytes(
        blob,
        `Gear95-Admin-Export-${new Date().toISOString().slice(0, 10)}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportCsv = async () => {
    setExportBusy('csv');
    try {
      const sheets = buildAdminSheets();
      const blob = exportSheetToCsvBlob(sheets[0]);
      await downloadBytes(
        blob,
        `Gear95-Users-${new Date().toISOString().slice(0, 10)}.csv`,
        'text/csv;charset=utf-8'
      );
    } finally {
      setExportBusy(null);
    }
  };

  const handleDownloadAdminPdfReport = async () => {
    setExportBusy('pdf');
    try {
      const { width, height } = A4_CANVAS_PORTRAIT;
      const { canvas, ctx } = createCanvas(width, height, '#FFFFFF');
      const margin = 80;
      const cw = width - margin * 2;

      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, width, 185);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.font = `900 42px ${UI_FONT_STACK}`;
      ctx.fillText('GEAR95 OWNER ADMIN & REVENUE REPORT', margin, 88);
      ctx.fillStyle = '#93C5FD';
      ctx.font = `600 22px ${UI_FONT_STACK}`;
      ctx.fillText(
        `Generated: ${new Date().toLocaleString('en-IN')}   •   Owner: ${ADMIN_OWNER_EMAIL}`,
        margin,
        136
      );

      // KPI Strip
      const cards = [
        { label: 'Total Users', val: String(users.length) },
        { label: 'Active Pro Users', val: String(activeProCount) },
        { label: 'Captured Payments', val: String(payments.length) },
        { label: 'Total Revenue', val: `Rs. ${totalRevenue.toLocaleString('en-IN')}` },
      ];
      const boxW = (cw - 54) / 4;
      cards.forEach((c, i) => {
        const bx = margin + i * (boxW + 18);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(bx, 225, boxW, 130);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, 225, boxW, 130);
        ctx.fillStyle = '#64748B';
        ctx.font = `700 18px ${UI_FONT_STACK}`;
        ctx.fillText(c.label.toUpperCase(), bx + 18, 265, boxW - 36);
        ctx.fillStyle = '#0F172A';
        ctx.font = `900 32px ${UI_FONT_STACK}`;
        ctx.fillText(c.val, bx + 18, 322, boxW - 36);
      });

      // Top 15 Recent Users Table
      let y = 410;
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 26px ${UI_FONT_STACK}`;
      ctx.fillText(`User Directory Snapshot (${Math.min(18, users.length)} of ${users.length})`, margin, y);
      y += 28;

      ctx.fillStyle = '#2563EB';
      ctx.fillRect(margin, y, cw, 46);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 19px ${UI_FONT_STACK}`;
      ctx.fillText('User Name / Email', margin + 16, y + 30);
      ctx.fillText('Status', margin + 820, y + 30);
      ctx.fillText('Trials', margin + 1030, y + 30);
      ctx.fillText('Expiry', margin + 1190, y + 30);
      y += 46;

      users.slice(0, 18).forEach((u, idx) => {
        const isPro = Boolean(u.subscriptionExpiry && u.subscriptionExpiry > now);
        ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
        ctx.fillRect(margin, y, cw, 44);
        ctx.strokeStyle = '#E2E8F0';
        ctx.strokeRect(margin, y, cw, 44);
        ctx.fillStyle = '#0F172A';
        ctx.font = `600 18px ${UI_FONT_STACK}`;
        ctx.fillText(`${u.displayName || 'User'} (${u.email})`, margin + 16, y + 29, 780);
        ctx.fillStyle = u.isBlocked ? '#DC2626' : isPro ? '#059669' : '#475569';
        ctx.fillText(u.isBlocked ? 'BANNED' : isPro ? 'PRO ACTIVE' : 'FREE', margin + 820, y + 29);
        ctx.fillStyle = '#334155';
        ctx.fillText(`${u.trialsUsed ?? 0}/2`, margin + 1030, y + 29);
        ctx.fillText(formatDate(u.subscriptionExpiry), margin + 1190, y + 29, 260);
        y += 44;
      });

      // Recent Payments Footer
      y += 44;
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 24px ${UI_FONT_STACK}`;
      ctx.fillText(`Recent Transactions (${payments.length} Total)`, margin, y);
      y += 24;
      payments.slice(0, 8).forEach((p) => {
        if (y > height - 90) return;
        ctx.fillStyle = '#334155';
        ctx.font = `600 18px ${UI_FONT_STACK}`;
        ctx.fillText(
          `• ${p.email}  |  Rs. ${p.amountInr} (${p.planId || p.method})  |  ${p.razorpayPaymentId}  |  ${formatDate(p.createdAt)}`,
          margin + 8,
          y + 24,
          cw - 16
        );
        y += 34;
      });

      const pdfOut = await canvasesToPdfOutput([canvas], 'portrait');
      await downloadBytes(
        pdfOut.pdfBytes,
        `Gear95-Admin-Report-${new Date().toISOString().slice(0, 10)}.pdf`,
        'application/pdf'
      );
    } finally {
      setExportBusy(null);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportBusy('banner');
    setBannerSavedMsg('');
    try {
      await updateSiteAnnouncement({
        enabled: bannerEnabled,
        badge: bannerBadge.trim() || 'UPDATE',
        text: bannerText.trim(),
        color: bannerColor,
      });
      setBannerSavedMsg('Global announcement updated live for all users.');
      setTimeout(() => setBannerSavedMsg(''), 3500);
    } finally {
      setExportBusy(null);
    }
  };

  if (!isAdminAuthorized) {
    return null;
  }

  if (!adminUnlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-[#0F172A]">
        <AdminVerificationCard
          inline
          onSuccess={() => setAdminUnlocked(true)}
          onClose={onBack}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0F172A] dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Workspace</span>
            </button>
            <BrandLogo size="sm" />
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-extrabold text-indigo-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Owner Admin Console
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isDemoMode && (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                Demo Mode
              </span>
            )}
            <button
              type="button"
              disabled={exportBusy === 'xlsx'}
              onClick={() => void handleExportExcel()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{exportBusy === 'xlsx' ? 'Exporting...' : 'Export Excel (.xlsx)'}</span>
            </button>
            <button
              type="button"
              disabled={exportBusy === 'csv'}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              disabled={exportBusy === 'pdf'}
              onClick={() => void handleDownloadAdminPdfReport()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{exportBusy === 'pdf' ? 'Generating...' : 'Download Admin PDF Report'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>TOTAL REGISTERED USERS</span>
              <Users className="h-4 w-4 text-[#2563EB]" />
            </div>
            <div className="mt-2 font-display text-2xl font-black text-slate-900">{users.length}</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>ACTIVE PRO SUBSCRIBERS</span>
              <Crown className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 font-display text-2xl font-black text-emerald-600">{activeProCount}</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>CAPTURED PAYMENTS</span>
              <Sparkles className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-2 font-display text-2xl font-black text-slate-900">{payments.length}</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span>TOTAL REVENUE (INR)</span>
              <IndianRupee className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-2 font-display text-2xl font-black text-slate-900">
              ₹{totalRevenue.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Live Global Announcement Banner Control */}
        <form
          onSubmit={handleSaveBanner}
          className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                <Megaphone className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Live Global Announcement Banner (Website + All Native Apps)
                </h2>
                <p className="text-xs text-slate-500">
                  Stored in Firestore <code className="rounded bg-slate-100 px-1">config/site</code> — updates across open clients in real time.
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800">
              <input
                type="checkbox"
                checked={bannerEnabled}
                onChange={(e) => setBannerEnabled(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Banner {bannerEnabled ? 'Visible (ON)' : 'Hidden (OFF)'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Badge Tag</label>
              <input
                type="text"
                value={bannerBadge}
                onChange={(e) => setBannerBadge(e.target.value)}
                placeholder="NEW / OFFER"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold uppercase"
              />
            </div>

            <div className="sm:col-span-6">
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Announcement Message</label>
              <input
                type="text"
                value={bannerText}
                onChange={(e) => setBannerText(e.target.value)}
                placeholder="e.g. Gear95 Pro Annual Plan now Rs. 149/Year — Unlock all 35+ tools!"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Bar Color</label>
              <select
                value={bannerColor}
                onChange={(e) => setBannerColor(e.target.value as GlobalAnnouncementConfig['color'])}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              >
                <option value="blue">Royal Blue</option>
                <option value="emerald">Emerald Green</option>
                <option value="amber">Amber Gold</option>
                <option value="rose">Crimson Red</option>
              </select>
            </div>

            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={exportBusy === 'banner'}
                className="w-full rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                {exportBusy === 'banner' ? 'Saving...' : 'Publish Banner'}
              </button>
            </div>
          </div>

          {bannerSavedMsg && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>{bannerSavedMsg}</span>
            </div>
          )}
        </form>

        {/* User Directory */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                User Accounts &amp; Subscription Management
              </h2>
              <p className="text-xs text-slate-500">
                Grant 30-day or 365-day Pro access, reset free trials, revoke subscriptions, or ban abusive accounts.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by email, name, UID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs font-semibold outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5">Plan Status</th>
                  <th className="px-3 py-2.5">Trials Used</th>
                  <th className="px-3 py-2.5">Pro Expiry</th>
                  <th className="px-3 py-2.5 text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isPro = Boolean(u.subscriptionExpiry && u.subscriptionExpiry > now);
                  const isBusy = busyUid === u.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-900">{u.displayName || 'Gear95 User'}</div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-3 py-3">
                        {u.isBlocked ? (
                          <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-extrabold text-rose-700">
                            BANNED
                          </span>
                        ) : isPro ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                            <Crown className="h-3 w-3" />
                            PRO ({u.subscriptionPlan === 'monthly_19' ? '₹19/mo' : '₹149/yr'})
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                            FREE PLAN
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 font-bold text-slate-700">
                        {u.trialsUsed ?? 0} / 2
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {formatDate(u.subscriptionExpiry)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void runUserAction(u.uid, () => adminGrantPro(u.uid, 30))}
                            className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#2563EB] hover:bg-blue-100 disabled:opacity-50"
                          >
                            +30d Pro
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void runUserAction(u.uid, () => adminGrantPro(u.uid, 365))}
                            className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                          >
                            +365d Pro
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void runUserAction(u.uid, () => adminResetFreeTrials(u.uid))}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                            title="Reset free trials used back to 0"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reset Trials</span>
                          </button>
                          {isPro && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void runUserAction(u.uid, () => adminRevokePro(u.uid))}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              Revoke Pro
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void runUserAction(u.uid, () => adminToggleBlock(u.uid, !u.isBlocked))
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold disabled:opacity-50 ${
                              u.isBlocked
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            {u.isBlocked ? (
                              <>
                                <Unlock className="h-3 w-3" />
                                <span>Unban</span>
                              </>
                            ) : (
                              <>
                                <Ban className="h-3 w-3" />
                                <span>Ban</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-xs text-slate-400">
                      No matching users found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recent Payments */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-base font-extrabold text-slate-900">
            Recent Razorpay Transactions
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <th className="px-3 py-2">Payment ID</th>
                  <th className="px-3 py-2">Customer Email</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.slice(0, 25).map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-slate-700">
                      {p.razorpayPaymentId || p.id}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-800">{p.email}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {p.planId || (p.amountInr >= 100 ? 'yearly_149' : 'monthly_19')}
                    </td>
                    <td className="px-3 py-2.5 font-extrabold text-emerald-700">₹{p.amountInr}</td>
                    <td className="px-3 py-2.5 uppercase text-slate-500">{p.method}</td>
                    <td className="px-3 py-2.5 text-slate-500">{formatDate(p.createdAt)}</td>
                  </tr>
                ))}
                {payments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-xs text-slate-400">
                      No captured transactions recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
};
