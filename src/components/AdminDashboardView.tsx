import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bell,
  CheckCircle2,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Loader2,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ADMIN_OWNER_EMAIL, auth } from '../lib/firebase';
import type {
  GlobalAnnouncementConfig,
  PaymentRecord,
  SaasUserProfile,
  SubscriptionPlanId,
  SystemAlertRecord,
} from '../types/saas';
import {
  exportSheetToCsvBlob,
  exportSheetsToXlsxBlob,
  type SpreadsheetSheet,
} from '../utils/ooxmlOffice';
import {
  A4_CANVAS_PORTRAIT,
  UI_FONT_STACK,
  canvasesToPdfOutput,
  createCanvas,
} from '../utils/pdfCanvasCore';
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

const formatDateTime = (ts?: number | null) => {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  onBack,
  verified = false,
}) => {
  const {
    user,
    fetchAdminUsersPage,
    subscribeAdminPaymentsAndAlerts,
    adminResolveAlert,
    adminClearAllAlerts,
    adminGrantPro,
    adminResetFreeTrials,
    adminRevokePro,
    adminToggleBlock,
    siteAnnouncement,
    updateSiteAnnouncement,
    deleteSiteAnnouncement,
    isDemoMode,
  } = useAuth();

  const [showExitWorkspaceConfirm, setShowExitWorkspaceConfirm] = useState(false);

  const isAdminAuthorized = Boolean(
    user &&
      user.email?.toLowerCase() === ADMIN_OWNER_EMAIL &&
      auth.currentUser?.email?.toLowerCase() === ADMIN_OWNER_EMAIL
  );

  const [adminUnlocked, setAdminUnlocked] = useState(verified);
  const [activeTab, setActiveTab] = useState<'overview' | 'alerts'>('overview');

  // Paginated Users (50 per batch + direct Firestore email search)
  const [users, setUsers] = useState<SaasUserProfile[]>([]);
  const [usersCursor, setUsersCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [activeSearchEmail, setActiveSearchEmail] = useState('');

  // Payments & Live System Alerts
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [alerts, setAlerts] = useState<SystemAlertRecord[]>([]);
  const [alertBusyId, setAlertBusyId] = useState<string | null>(null);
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
  const [bannerErrorMsg, setBannerErrorMsg] = useState('');

  useEffect(() => {
    setBannerEnabled(Boolean(siteAnnouncement.visible ?? siteAnnouncement.enabled));
    setBannerBadge(siteAnnouncement.badge || 'LIVE UPDATE');
    setBannerText(siteAnnouncement.text || '');
    setBannerColor(siteAnnouncement.color || 'blue');
  }, [siteAnnouncement]);

  useEffect(() => {
    setAdminUnlocked(verified);
  }, [verified]);

  const loadFirstUsersBatch = useCallback(
    async (emailFilter: string) => {
      setLoadingUsers(true);
      try {
        const res = await fetchAdminUsersPage(null, emailFilter);
        setUsers(res.users);
        setUsersCursor(res.nextCursor);
        setHasMoreUsers(res.hasMore);
      } finally {
        setLoadingUsers(false);
      }
    },
    [fetchAdminUsersPage]
  );

  const handleLoadMoreUsers = async () => {
    if (!hasMoreUsers || loadingMoreUsers || activeSearchEmail) return;
    setLoadingMoreUsers(true);
    try {
      const res = await fetchAdminUsersPage(usersCursor, '');
      setUsers((prev) => {
        const existingIds = new Set(prev.map((u) => u.uid));
        const incoming = res.users.filter((u) => !existingIds.has(u.uid));
        return [...prev, ...incoming];
      });
      setUsersCursor(res.nextCursor);
      setHasMoreUsers(res.hasMore);
    } finally {
      setLoadingMoreUsers(false);
    }
  };

  useEffect(() => {
    if (!isAdminAuthorized) {
      onBack();
      return;
    }
    if (!adminUnlocked) {
      return;
    }
    void loadFirstUsersBatch(activeSearchEmail);
  }, [isAdminAuthorized, adminUnlocked, onBack, loadFirstUsersBatch, activeSearchEmail]);

  useEffect(() => {
    if (!isAdminAuthorized || !adminUnlocked) return;
    return subscribeAdminPaymentsAndAlerts(setPayments, setAlerts);
  }, [isAdminAuthorized, adminUnlocked, subscribeAdminPaymentsAndAlerts]);

  // Debounce direct email search against Firestore
  useEffect(() => {
    const t = window.setTimeout(() => {
      setActiveSearchEmail(searchInput.trim().toLowerCase());
    }, 320);
    return () => window.clearTimeout(t);
  }, [searchInput]);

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

  const unreadAlertsCount = useMemo(
    () => alerts.filter((a) => a.status === 'unread').length,
    [alerts]
  );

  const filteredUsers = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [users, searchInput]);

  const runUserAction = async (
    uid: string,
    fn: () => Promise<void>,
    optimisticPatch?: (u: SaasUserProfile) => SaasUserProfile
  ) => {
    setBusyUid(uid);
    try {
      await fn();
      if (optimisticPatch) {
        setUsers((prev) => prev.map((u) => (u.uid === uid ? optimisticPatch(u) : u)));
      }
    } finally {
      setBusyUid(null);
    }
  };

  const handleResolveAlert = async (alertId: string) => {
    setAlertBusyId(alertId);
    try {
      await adminResolveAlert(alertId);
      setAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status: 'resolved' } : a))
      );
    } finally {
      setAlertBusyId(null);
    }
  };

  const handleClearAlerts = async () => {
    if (alerts.length === 0) return;
    setAlertBusyId('__all__');
    try {
      await adminClearAllAlerts();
      setAlerts([]);
    } finally {
      setAlertBusyId(null);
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
        `Generated: ${new Date().toLocaleString('en-IN')}   •   Owner Console`,
        margin,
        136
      );

      const cards = [
        { label: 'Loaded Users', val: `${users.length}${hasMoreUsers ? '+' : ''}` },
        { label: 'Active Pro (Loaded)', val: String(activeProCount) },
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
    setBannerErrorMsg('');
    try {
      await updateSiteAnnouncement({
        enabled: bannerEnabled,
        visible: bannerEnabled,
        badge: bannerBadge.trim() || 'UPDATE',
        text: bannerText.trim(),
        color: bannerColor,
      });
      setBannerSavedMsg('Global announcement published immediately to config/site.');
      setTimeout(() => setBannerSavedMsg(''), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save config/site banner.';
      setBannerErrorMsg(
        msg.toLowerCase().includes('permission')
          ? 'Firestore permission denied updating config/site. Deploy firestore.rules allowing owner write access.'
          : msg
      );
    } finally {
      setExportBusy(null);
    }
  };

  const handleDeleteBanner = async () => {
    setExportBusy('banner-delete');
    setBannerSavedMsg('');
    setBannerErrorMsg('');
    try {
      await deleteSiteAnnouncement();
      setBannerEnabled(false);
      setBannerBadge('');
      setBannerText('');
      setBannerSavedMsg('Announcement banner deleted completely.');
      setTimeout(() => setBannerSavedMsg(''), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete banner from config/site.';
      setBannerErrorMsg(
        msg.toLowerCase().includes('permission')
          ? 'Firestore permission denied updating config/site. Deploy firestore.rules allowing owner write access.'
          : msg
      );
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
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-[#0F172A] dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setShowExitWorkspaceConfirm(true)}
              title="Exit Admin Workspace"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 sm:px-3"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Workspace</span>
            </button>
            <BrandLogo size="sm" />
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-extrabold text-indigo-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Owner Admin Console
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
            {isDemoMode && (
              <span className="col-span-2 w-fit rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                Demo Mode
              </span>
            )}
            <button
              type="button"
              disabled={exportBusy === 'xlsx'}
              onClick={() => void handleExportExcel()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60 sm:px-3 sm:text-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{exportBusy === 'xlsx' ? 'Exporting...' : 'Excel (.xlsx)'}</span>
            </button>
            <button
              type="button"
              disabled={exportBusy === 'csv'}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 sm:px-3 sm:text-xs"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Export CSV</span>
            </button>
            <button
              type="button"
              disabled={exportBusy === 'pdf'}
              onClick={() => void handleDownloadAdminPdfReport()}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-60 sm:col-span-1 sm:text-xs"
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span>{exportBusy === 'pdf' ? 'Generating...' : 'Download Admin PDF Report'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6 lg:px-8">
        {/* Main Navigation Tabs (Overview vs Live System Alerts) */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
              activeTab === 'overview'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Users, Revenue &amp; Banner</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${
              activeTab === 'alerts'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Bell className="h-4 w-4" />
            <span>Live System Alerts &amp; Tool Health</span>
            {unreadAlertsCount > 0 ? (
              <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                {unreadAlertsCount}
              </span>
            ) : (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                0 Unread
              </span>
            )}
          </button>
        </div>

        {activeTab === 'alerts' ? (
          <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <AlertTriangle className="h-5 w-5 text-rose-600" />
                  <span>Automated Tool-Error &amp; Crash Reports (system_alerts)</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Captures React ErrorBoundary crashes, PDF/Office processing failures, and Razorpay errors across Web, Android, Windows, macOS &amp; iOS.
                </p>
              </div>

              <button
                type="button"
                disabled={alertBusyId === '__all__' || alerts.length === 0}
                onClick={() => void handleClearAlerts()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{alertBusyId === '__all__' ? 'Clearing...' : 'Clear All Alerts'}</span>
              </button>
            </div>

            {alerts.length === 0 ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-6 py-12 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <div className="mt-2 text-sm font-extrabold text-emerald-900">
                  All Systems Healthy — Zero Tool Errors Reported
                </div>
                <p className="mt-1 text-xs text-emerald-700">
                  Any runtime crash or checkout error from user devices will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`rounded-2xl border p-4 transition-colors ${
                      alert.status === 'unread'
                        ? 'border-rose-200 bg-rose-50/40'
                        : 'border-slate-200 bg-slate-50/70 opacity-85'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                              alert.status === 'unread'
                                ? 'bg-rose-600 text-white'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {alert.status}
                          </span>
                          <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-extrabold text-white">
                            {alert.toolName}
                          </span>
                          <span className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700">
                            {alert.platform}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            User: {alert.userEmail} • {formatDateTime(alert.timestamp)}
                          </span>
                        </div>

                        <p className="break-words text-xs font-bold text-rose-800">{alert.errorMessage}</p>

                        {alert.stackTrace && (
                          <details className="text-[11px] text-slate-600">
                            <summary className="cursor-pointer font-semibold text-slate-700 hover:text-[#2563EB]">
                              View Stack Trace
                            </summary>
                            <pre className="mt-1.5 max-h-40 overflow-auto rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-[10px] leading-relaxed text-slate-700">
                              {alert.stackTrace}
                            </pre>
                          </details>
                        )}
                      </div>

                      {alert.status === 'unread' && (
                        <button
                          type="button"
                          disabled={alertBusyId === alert.id}
                          onClick={() => void handleResolveAlert(alert.id)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{alertBusyId === alert.id ? 'Saving...' : 'Mark Resolved'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>LOADED USERS (50/BATCH)</span>
                  <Users className="h-4 w-4 text-[#2563EB]" />
                </div>
                <div className="mt-2 font-display text-2xl font-black text-slate-900">
                  {users.length}
                  {hasMoreUsers ? '+' : ''}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>ACTIVE PRO (LOADED)</span>
                  <Crown className="h-4 w-4 text-amber-500" />
                </div>
                <div className="mt-2 font-display text-2xl font-black text-emerald-600">
                  {activeProCount}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>RECENT PAYMENTS</span>
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="mt-2 font-display text-2xl font-black text-slate-900">
                  {payments.length}
                </div>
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
                      Stored in Firestore <code className="rounded bg-slate-100 px-1">config/site</code> (<code className="rounded bg-slate-100 px-1">visible: true</code>) — refreshes immediately on publish and hard refresh.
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

                <div className="flex flex-wrap items-end gap-2 sm:col-span-12">
                  <button
                    type="submit"
                    disabled={exportBusy === 'banner' || exportBusy === 'banner-delete'}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    <span>{exportBusy === 'banner' ? 'Publishing...' : 'Publish Banner'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportBusy === 'banner' || exportBusy === 'banner-delete'}
                    onClick={() => void handleDeleteBanner()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {exportBusy === 'banner-delete'
                        ? 'Removing...'
                        : 'Delete / Remove Banner Completely'}
                    </span>
                  </button>
                </div>
              </div>

              {bannerSavedMsg && (
                <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{bannerSavedMsg}</span>
                </div>
              )}
              {bannerErrorMsg && (
                <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                  {bannerErrorMsg}
                </div>
              )}
            </form>

            {/* User Directory (Paginated 50-per-batch + Direct Email Search) */}
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    User Directory (Paginated 50/batch for 500k+ Scale)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Search exact email prefix directly in Firestore, or load 50 recent users at a time.
                  </p>
                </div>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <div className="relative flex-1 sm:w-72">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Direct Firestore email lookup..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs font-semibold outline-none focus:border-[#2563EB] focus:bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadFirstUsersBatch(activeSearchEmail)}
                    title="Refresh user batch"
                    className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <RefreshCw className={`h-4 w-4 ${loadingUsers ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Mobile Card View (< md) */}
              <div className="space-y-3 md:hidden">
                {filteredUsers.map((u) => {
                  const isPro = Boolean(u.subscriptionExpiry && u.subscriptionExpiry > now);
                  const isBusy = busyUid === u.uid;
                  return (
                    <div
                      key={`mob-${u.uid}`}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-extrabold text-slate-900">
                            {u.displayName || 'Gear95 User'}
                          </div>
                          <div className="truncate text-[11px] font-medium text-slate-500">
                            {u.email}
                          </div>
                        </div>
                        {u.isBlocked ? (
                          <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-700">
                            BANNED
                          </span>
                        ) : isPro ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                            <Crown className="h-3 w-3" />
                            PRO ({u.subscriptionPlan === 'monthly_19' ? '₹19/mo' : '₹149/yr'})
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            FREE PLAN
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                        <span>Trials: {u.trialsUsed ?? 0} / 2</span>
                        <span>•</span>
                        <span>Expiry: {formatDate(u.subscriptionExpiry)}</span>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runUserAction(
                              u.uid,
                              () => adminGrantPro(u.uid, 30),
                              (cur) => ({
                                ...cur,
                                subscriptionExpiry: Date.now() + 30 * 86400000,
                                subscriptionPlan: 'monthly_19' as SubscriptionPlanId,
                              })
                            )
                          }
                          className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#2563EB] disabled:opacity-50"
                        >
                          +30d Pro
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runUserAction(
                              u.uid,
                              () => adminGrantPro(u.uid, 365),
                              (cur) => ({
                                ...cur,
                                subscriptionExpiry: Date.now() + 365 * 86400000,
                                subscriptionPlan: 'yearly_149' as SubscriptionPlanId,
                              })
                            )
                          }
                          className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 disabled:opacity-50"
                        >
                          +365d Pro
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runUserAction(
                              u.uid,
                              () => adminResetFreeTrials(u.uid),
                              (cur) => ({
                                ...cur,
                                trialsUsed: 0,
                                freeUsesRemaining: 2,
                              })
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset Trials</span>
                        </button>
                        {isPro && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void runUserAction(
                                u.uid,
                                () => adminRevokePro(u.uid),
                                (cur) => ({
                                  ...cur,
                                  subscriptionExpiry: null,
                                  subscriptionPlan: null,
                                })
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 disabled:opacity-50"
                          >
                            Revoke Pro
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runUserAction(
                              u.uid,
                              () => adminToggleBlock(u.uid, !u.isBlocked),
                              (cur) => ({ ...cur, isBlocked: !cur.isBlocked })
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold disabled:opacity-50 ${
                            u.isBlocked
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {u.isBlocked ? 'Unban' : 'Ban'}
                        </button>
                      </div>
                    </div>
                  );
                })}
                {!loadingUsers && filteredUsers.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-400">No matching users found.</p>
                )}
              </div>

              <div className="hidden overflow-x-auto md:block">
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
                                onClick={() =>
                                  void runUserAction(
                                    u.uid,
                                    () => adminGrantPro(u.uid, 30),
                                    (cur) => ({
                                      ...cur,
                                      subscriptionExpiry: Date.now() + 30 * 86400000,
                                      subscriptionPlan: 'monthly_19' as SubscriptionPlanId,
                                    })
                                  )
                                }
                                className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#2563EB] hover:bg-blue-100 disabled:opacity-50"
                              >
                                +30d Pro
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void runUserAction(
                                    u.uid,
                                    () => adminGrantPro(u.uid, 365),
                                    (cur) => ({
                                      ...cur,
                                      subscriptionExpiry: Date.now() + 365 * 86400000,
                                      subscriptionPlan: 'yearly_149' as SubscriptionPlanId,
                                    })
                                  )
                                }
                                className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                              >
                                +365d Pro
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void runUserAction(
                                    u.uid,
                                    () => adminResetFreeTrials(u.uid),
                                    (cur) => ({
                                      ...cur,
                                      trialsUsed: 0,
                                      freeUsesRemaining: 2,
                                    })
                                  )
                                }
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
                                  onClick={() =>
                                    void runUserAction(
                                      u.uid,
                                      () => adminRevokePro(u.uid),
                                      (cur) => ({
                                        ...cur,
                                        subscriptionExpiry: null,
                                        subscriptionPlan: null,
                                      })
                                    )
                                  }
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                >
                                  Revoke Pro
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void runUserAction(
                                    u.uid,
                                    () => adminToggleBlock(u.uid, !u.isBlocked),
                                    (cur) => ({ ...cur, isBlocked: !cur.isBlocked })
                                  )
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
                    {!loadingUsers && filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-xs text-slate-400">
                          No matching users found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {hasMoreUsers && !activeSearchEmail && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMoreUsers}
                    onClick={() => void handleLoadMoreUsers()}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {loadingMoreUsers && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{loadingMoreUsers ? 'Loading next 50...' : 'Load More Users (+50)'}</span>
                  </button>
                </div>
              )}
            </section>

            {/* Recent Payments */}
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-base font-extrabold text-slate-900">
                Recent Razorpay Transactions (Latest 100)
              </h2>

              {/* Mobile Cards (< md) */}
              <div className="space-y-2.5 md:hidden">
                {payments.slice(0, 25).map((p) => (
                  <div
                    key={`mob-pay-${p.id}`}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-bold text-slate-700">
                        {p.razorpayPaymentId || p.id}
                      </span>
                      <span className="shrink-0 text-sm font-black text-emerald-700">₹{p.amountInr}</span>
                    </div>
                    <div className="mt-1 truncate font-semibold text-slate-800">{p.email}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{p.planId || (p.amountInr >= 100 ? 'yearly_149' : 'monthly_19')} ({p.method})</span>
                      <span>{formatDate(p.createdAt)}</span>
                    </div>
                  </div>
                ))}
                {payments.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No captured transactions recorded yet.
                  </p>
                )}
              </div>

              <div className="hidden overflow-x-auto md:block">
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
          </>
        )}
      </main>

      {showExitWorkspaceConfirm && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/65 p-4"
          onClick={() => setShowExitWorkspaceConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
              <ArrowLeft className="h-5 w-5" />
            </div>
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
              Leave Admin Workspace and return to main site?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Your account remains signed in cleanly. You can open the Admin Console again anytime.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowExitWorkspaceConfirm(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitWorkspaceConfirm(false);
                  onBack();
                }}
                className="flex-1 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8]"
              >
                Yes, Go to Main Site
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
