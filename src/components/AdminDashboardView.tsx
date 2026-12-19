import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Crown,
  IndianRupee,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ADMIN_OWNER_EMAIL, auth } from '../lib/firebase';
import type { PaymentRecord, SaasUserProfile } from '../types/saas';
import { BrandLogo } from './BrandLogo';
import { AdminVerificationCard } from './AdminPinModal';

interface AdminDashboardViewProps {
  onBack: () => void;
  verified?: boolean;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  onBack,
  verified = false,
}) => {
  const {
    user,
    subscribeAdminData,
    adminGrantPro,
    adminRevokePro,
    adminToggleBlock,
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
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur sm:px-8 dark:border-slate-800 dark:bg-[#0F172A]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Exit Admin</span>
            </button>
            <BrandLogo size="sm" />
            <span className="hidden rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#2563EB] sm:inline-flex dark:bg-blue-950 dark:text-blue-400">
              Admin Console
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
            {isDemoMode ? 'Local Demo Sync' : 'Live Firestore Sync'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        {/* Real-Time Metrics */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Total Registered Users
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="font-display mt-3 text-3xl font-extrabold">{users.length}</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Active ₹19/Yr Pro Users
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                <Crown className="h-4 w-4" />
              </span>
            </div>
            <div className="font-display mt-3 text-3xl font-extrabold text-[#2563EB] dark:text-blue-400">
              {activeProCount}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Total Revenue (₹)
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                <IndianRupee className="h-4 w-4" />
              </span>
            </div>
            <div className="font-display mt-3 text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
              ₹{totalRevenue.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Searchable User Management Table */}
        <div className="mt-8 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center dark:border-slate-800">
            <div>
              <h2 className="font-display text-lg font-extrabold">User Management</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Grant 1-Year Pro (365 days), revoke subscriptions, or block accounts in real time.
              </p>
            </div>

            <div className="relative min-w-[260px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by email, name, or UID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#2563EB] dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                <tr>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Free Trials</th>
                  <th className="px-5 py-3.5">Last Active</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-400">
                      No matching users found.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isPro = Boolean(u.subscriptionExpiry && u.subscriptionExpiry > now);
                    const isBusy = busyUid === u.uid;
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3.5">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {u.displayName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {u.email}
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          {u.isBlocked ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 font-bold text-red-600 dark:bg-red-950/60 dark:text-red-400">
                              <Ban className="h-3 w-3" />
                              Blocked
                            </span>
                          ) : isPro ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 font-bold text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400">
                              <Crown className="h-3 w-3" />
                              Pro ({new Date(u.subscriptionExpiry!).toLocaleDateString()})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              <ShieldCheck className="h-3 w-3" />
                              Free Trial
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 font-bold">
                          {u.freeUsesRemaining} / 2 ({u.trialsUsed} used)
                        </td>
                        <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">
                          {new Date(u.lastLoginAt).toLocaleString()}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runUserAction(u.uid, () => adminGrantPro(u.uid))}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 font-bold text-[#2563EB] hover:bg-blue-100 disabled:opacity-40 dark:bg-blue-950/60 dark:text-blue-400"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Grant 1-Year Free Pro</span>
                            </button>

                            {isPro && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runUserAction(u.uid, () => adminRevokePro(u.uid))}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 font-bold text-amber-700 hover:bg-amber-100 disabled:opacity-40 dark:bg-amber-950/60 dark:text-amber-300"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Revoke Pro</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                runUserAction(u.uid, () => adminToggleBlock(u.uid, !u.isBlocked))
                              }
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-bold disabled:opacity-40 ${
                                u.isBlocked
                                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-400'
                              }`}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>{u.isBlocked ? 'Unblock User' : 'Block User'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
};
