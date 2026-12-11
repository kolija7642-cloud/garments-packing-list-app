import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  Power,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  apiAdminChangePassword,
  apiAdminDeleteUser,
  apiAdminExtendUser,
  apiAdminLogin,
  apiAdminLogout,
  apiAdminOverview,
  apiAdminSetup,
  apiAdminStatus,
  apiAdminToggleActive,
  apiAdminToggleFreeAccess,
  apiAdminUpdateConfig,
} from './api';
import {
  DEFAULT_PACKAGE_PRICING,
  getUserRemainingDays,
  isUserRecordActive,
} from './types';
import type {
  FactoryUser,
  PackagePricingConfig,
  PaymentHistoryItem,
} from './types';

function formatIsoDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatReadableDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function SecretPasswordModal({
  onSuccess,
  onClose,
}: {
  onSuccess: (adminToken: string) => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [configuredViaEnv, setConfiguredViaEnv] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiAdminStatus()
      .then((status) => {
        if (cancelled) return;
        setNeedsSetup(status.needsSetup);
        setConfiguredViaEnv(status.configuredViaEnv);
        setCheckingStatus(false);
        window.setTimeout(() => inputRef.current?.focus(), 60);
      })
      .catch(() => {
        if (cancelled) return;
        setCheckingStatus(false);
        setErrorMsg('Could not reach admin service.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password.trim() || submitting) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = needsSetup
        ? await apiAdminSetup(password.trim())
        : await apiAdminLogin(password.trim());
      setPassword('');
      onSuccess(res.token);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Wrong Admin Password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white border-2 border-green-700 rounded-xl shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-green-800 font-extrabold text-base">
            <Lock className="w-5 h-5" />
            <span>{needsSetup ? 'Set Admin Password' : 'Admin Login'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {checkingStatus ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin" />
            Checking admin access...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {needsSetup ? (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900">
                First-time setup: enter your Admin Password to protect the Admin Panel (saved securely on server).
              </div>
            ) : (
              <div className="text-xs font-semibold text-slate-600">
                {configuredViaEnv
                  ? 'Enter your Admin Password to open user & package controls.'
                  : 'Enter Admin Password to open user & package controls.'}
              </div>
            )}

            <input
              ref={inputRef}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={needsSetup ? 'Create Admin Password' : 'Admin Password'}
              className="w-full min-h-[44px] px-3 py-2 text-sm font-bold border-2 border-slate-300 rounded-lg focus:outline-none focus:border-green-700 bg-[#FEF9C3]"
              autoComplete="off"
            />

            {errorMsg && (
              <div className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-lg px-2.5 py-2 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                {errorMsg}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-3.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-4 rounded-lg text-xs font-extrabold bg-green-700 hover:bg-green-800 disabled:opacity-60 text-white"
              >
                {submitting ? 'Verifying...' : needsSetup ? 'Set & Open' : 'Unlock'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function HiddenAdminPanel({
  adminToken,
  onConfigUpdated,
  onLockBackHome,
}: {
  adminToken: string | null;
  onConfigUpdated: (cfg: PackagePricingConfig) => void;
  onLockBackHome: () => void;
}) {
  const [tab, setTab] = useState<'users' | 'payments' | 'settings'>('users');
  const [users, setUsers] = useState<FactoryUser[]>([]);
  const [payments, setPayments] = useState<PaymentHistoryItem[]>([]);
  const [config, setConfig] = useState<PackagePricingConfig>(DEFAULT_PACKAGE_PRICING);
  const [stats, setStats] = useState({
    totalUsers: 0,
    activeUsers: 0,
    expiredOrOffUsers: 0,
    totalRevenueTk: 0,
    totalPackingLists: 0,
    totalStoreLists: 0,
  });

  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired'>('all');
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [customDateByUser, setCustomDateByUser] = useState<Record<string, string>>({});
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<FactoryUser | null>(null);

  // Settings Tab State
  const [bkashInput, setBkashInput] = useState(DEFAULT_PACKAGE_PRICING.bkashNumber);
  const [nagadInput, setNagadInput] = useState(DEFAULT_PACKAGE_PRICING.nagadNumber);
  const [price1m, setPrice1m] = useState(String(DEFAULT_PACKAGE_PRICING.price1Month));
  const [price2m, setPrice2m] = useState(String(DEFAULT_PACKAGE_PRICING.price2Months));
  const [price3m, setPrice3m] = useState(String(DEFAULT_PACKAGE_PRICING.price3Months));
  const [newAdminPass, setNewAdminPass] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiAdminOverview(adminToken);
      setUsers(data.users);
      setPayments(data.payments);
      setConfig(data.config);
      setStats(data.stats);
      setBkashInput(data.config.bkashNumber);
      setNagadInput(data.config.nagadNumber);
      setPrice1m(String(data.config.price1Month));
      setPrice2m(String(data.config.price2Months));
      setPrice3m(String(data.config.price3Months));
      onConfigUpdated(data.config);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load Admin overview.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onConfigUpdated]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const active = isUserRecordActive(u);
      if (statusFilter === 'active' && !active) return false;
      if (statusFilter === 'expired' && active) return false;
      if (!q) return true;
      return [u.name, u.mobile, u.packageName].join(' ').toLowerCase().includes(q);
    });
  }, [users, searchQuery, statusFilter]);

  const filteredPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter((p) =>
      [p.userName, p.userMobile, p.trxId, p.senderNumber, p.packageLabel]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [payments, searchQuery]);

  const handleExtendDays = async (user: FactoryUser, deltaDays: number) => {
    setActionBusy(user.id);
    try {
      const updated = await apiAdminExtendUser(adminToken, user.id, {
        deltaDays,
        packageName: deltaDays >= 30 ? `${Math.round(deltaDays / 30)} Month (Admin)` : undefined,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(`${user.name}: +${deltaDays} দিন বাড়ানো হয়েছে`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to extend');
    } finally {
      setActionBusy(null);
    }
  };

  const handleSetExactDate = async (user: FactoryUser) => {
    const dateVal = customDateByUser[user.id] || formatIsoDate(user.expiresAtMs);
    if (!dateVal) return;
    const ms = new Date(`${dateVal}T23:59:59`).getTime();
    if (!Number.isFinite(ms)) return;
    setActionBusy(user.id);
    try {
      const updated = await apiAdminExtendUser(adminToken, user.id, {
        exactExpiresAtMs: ms,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(`${user.name}: Expiry date updated (${dateVal})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to set expiry date');
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleFreeAccess = async (user: FactoryUser) => {
    setActionBusy(user.id);
    try {
      const updated = await apiAdminToggleFreeAccess(adminToken, user.id, !user.freeAccess);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(
        updated.freeAccess
          ? `${user.name}: Free Access চালু হয়েছে`
          : `${user.name}: Free Access বন্ধ করা হয়েছে`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to toggle Free Access');
    } finally {
      setActionBusy(null);
    }
  };

  const handleToggleActive = async (user: FactoryUser) => {
    setActionBusy(user.id);
    try {
      const updated = await apiAdminToggleActive(adminToken, user.id, !user.isActive);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      showToast(
        updated.isActive
          ? `${user.name}: Account ON করা হয়েছে`
          : `${user.name}: Account OFF করা হয়েছে`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to toggle user status');
    } finally {
      setActionBusy(null);
    }
  };

  const handleDeleteUser = async (user: FactoryUser) => {
    setActionBusy(user.id);
    try {
      await apiAdminDeleteUser(adminToken, user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDeleteUser(null);
      showToast(`${user.name} মুছে ফেলা হয়েছে`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete user');
    } finally {
      setActionBusy(null);
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setActionBusy('config');
    try {
      const updated = await apiAdminUpdateConfig(adminToken, {
        bkashNumber: bkashInput.trim() || config.bkashNumber,
        nagadNumber: nagadInput.trim() || config.nagadNumber,
        price1Month: Math.max(0, Number(price1m) || 300),
        price2Months: Math.max(0, Number(price2m) || 500),
        price3Months: Math.max(0, Number(price3m) || 800),
      });
      setConfig(updated);
      onConfigUpdated(updated);
      showToast('Package prices & payment numbers updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update config');
    } finally {
      setActionBusy(null);
    }
  };

  const handleChangeAdminPass = async (e: FormEvent) => {
    e.preventDefault();
    if (newAdminPass.trim().length < 4) {
      showToast('Password must be at least 4 characters.');
      return;
    }
    setActionBusy('adminPass');
    try {
      await apiAdminChangePassword(adminToken, newAdminPass.trim());
      setNewAdminPass('');
      showToast('Admin password updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change password');
    } finally {
      setActionBusy(null);
    }
  };

  const handleLockAndExit = async () => {
    await apiAdminLogout(adminToken).catch(() => {});
    onLockBackHome();
  };

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 pb-12">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-green-800 text-white border-b-2 border-green-950 px-3 sm:px-5 py-3 shadow-sm">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLockAndExit}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-bold bg-green-900 hover:bg-green-950 border border-green-500 rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              Exit Admin
            </button>
            <h1 className="text-sm sm:text-base font-extrabold tracking-wide flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-300" />
              ADMIN PANEL
            </h1>
          </div>

          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 text-xs font-bold bg-green-900 hover:bg-green-950 border border-green-500 rounded-lg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-lg text-xs font-bold shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      <main className="max-w-5xl mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Top Metrics */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white border-2 border-green-600 rounded-xl p-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase">Total Users</div>
            <div className="text-2xl font-extrabold font-mono-tabular text-slate-900 mt-0.5">
              {stats.totalUsers}
            </div>
          </div>
          <div className="bg-white border-2 border-emerald-500 rounded-xl p-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase">Active Users</div>
            <div className="text-2xl font-extrabold font-mono-tabular text-emerald-700 mt-0.5">
              {stats.activeUsers}
            </div>
          </div>
          <div className="bg-white border-2 border-red-400 rounded-xl p-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase">Expired / OFF</div>
            <div className="text-2xl font-extrabold font-mono-tabular text-red-700 mt-0.5">
              {stats.expiredOrOffUsers}
            </div>
          </div>
          <div className="bg-white border-2 border-amber-500 rounded-xl p-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase">Total Revenue</div>
            <div className="text-2xl font-extrabold font-mono-tabular text-amber-800 mt-0.5">
              ৳{stats.totalRevenueTk}
            </div>
          </div>
        </section>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`min-h-[44px] rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 border-2 ${
              tab === 'users'
                ? 'bg-green-700 text-white border-green-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            <Users className="w-4 h-4" />
            Users ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`min-h-[44px] rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 border-2 ${
              tab === 'payments'
                ? 'bg-green-700 text-white border-green-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            <Wallet className="w-4 h-4" />
            Payments ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`min-h-[44px] rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 border-2 ${
              tab === 'settings'
                ? 'bg-green-700 text-white border-green-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            <Settings className="w-4 h-4" />
            Packages & Security
          </button>
        </div>

        {/* Search Bar for Users & Payments */}
        {(tab === 'users' || tab === 'payments') && (
          <div className="bg-white border-2 border-slate-300 rounded-xl p-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, Mobile Number, বা TrxID লিখুন..."
                className="w-full min-h-[40px] pl-9 pr-3 text-xs font-bold bg-[#FEF9C3] border border-slate-300 rounded-lg outline-none focus:border-green-700"
              />
            </div>

            {tab === 'users' && (
              <div className="flex items-center gap-1.5">
                {(['all', 'active', 'expired'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-extrabold uppercase border ${
                      statusFilter === st
                        ? 'bg-green-700 text-white border-green-800'
                        : 'bg-slate-50 text-slate-700 border-slate-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 1: USERS LIST & CONTROLS */}
        {tab === 'users' && (
          <div className="space-y-3">
            {filteredUsers.length === 0 ? (
              <div className="bg-white border-2 border-slate-300 rounded-xl p-8 text-center text-xs font-bold text-slate-500">
                কোনো ইউজার পাওয়া যায়নি।
              </div>
            ) : (
              filteredUsers.map((u) => {
                const active = isUserRecordActive(u);
                const daysLeft = getUserRemainingDays(u);
                const isBusy = actionBusy === u.id;

                return (
                  <div
                    key={u.id}
                    className={`bg-white border-2 rounded-xl p-4 shadow-sm space-y-3 ${
                      !u.isActive
                        ? 'border-red-500'
                        : u.freeAccess
                          ? 'border-amber-500'
                          : active
                            ? 'border-green-600'
                            : 'border-red-400'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-base font-extrabold text-slate-900">
                          {u.name}
                        </div>
                        <div className="text-xs font-mono-tabular font-bold text-slate-600">
                          Mobile: {u.mobile} · Join: {formatReadableDate(u.joinDateMs)}
                        </div>
                        <div className="text-xs font-semibold text-slate-700 mt-1">
                          Package: <strong>{u.packageName}</strong> · Expiry:{' '}
                          <strong className="font-mono-tabular">
                            {u.freeAccess ? 'Free Access' : formatReadableDate(u.expiresAtMs)}
                          </strong>
                          {!u.freeAccess && u.isActive && (
                            <span className="ml-1.5 font-mono-tabular font-bold text-slate-800">
                              ({daysLeft} days left)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {!u.isActive ? (
                          <span className="px-2.5 py-1 rounded text-xs font-extrabold bg-red-600 text-white">
                            OFF
                          </span>
                        ) : active ? (
                          <span className="px-2.5 py-1 rounded text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-400">
                            Active
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded text-xs font-extrabold bg-red-100 text-red-700 border border-red-400">
                            Expired
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleExtendDays(u, 7)}
                        className="min-h-[36px] px-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-extrabold rounded-lg"
                      >
                        +7d
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleExtendDays(u, 30)}
                        className="min-h-[36px] px-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-extrabold rounded-lg"
                      >
                        +30d
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleExtendDays(u, 90)}
                        className="min-h-[36px] px-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 text-emerald-900 text-xs font-extrabold rounded-lg"
                      >
                        +90d
                      </button>

                      {/* Exact Date Picker */}
                      <div className="inline-flex items-center gap-1 border border-slate-300 rounded-lg p-1 bg-slate-50">
                        <input
                          type="date"
                          value={customDateByUser[u.id] ?? formatIsoDate(u.expiresAtMs)}
                          onChange={(e) =>
                            setCustomDateByUser((prev) => ({
                              ...prev,
                              [u.id]: e.target.value,
                            }))
                          }
                          className="text-xs font-mono-tabular font-bold bg-white px-1.5 py-1 rounded border border-slate-200"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetExactDate(u)}
                          className="px-2 py-1 bg-green-700 hover:bg-green-800 text-white text-[11px] font-extrabold rounded flex items-center gap-1"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Set Date
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleFreeAccess(u)}
                        className={`min-h-[36px] px-3 text-xs font-extrabold rounded-lg border flex items-center gap-1 ${
                          u.freeAccess
                            ? 'bg-amber-500 text-white border-amber-600'
                            : 'bg-amber-50 text-amber-900 border-amber-400 hover:bg-amber-100'
                        }`}
                      >
                        <Crown className="w-3.5 h-3.5" />
                        {u.freeAccess ? 'Free Access ON' : 'Give Free Access'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(u)}
                        className={`min-h-[36px] px-3 text-xs font-extrabold rounded-lg border flex items-center gap-1 ${
                          u.isActive
                            ? 'bg-slate-800 hover:bg-slate-900 text-white border-slate-900'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {u.isActive ? 'Turn OFF' : 'Turn ON'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteUser(u)}
                        className="min-h-[36px] px-3 bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold rounded-lg flex items-center gap-1 ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete User
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: PAYMENT & PACKAGE HISTORY */}
        {tab === 'payments' && (
          <div className="space-y-2.5">
            {filteredPayments.length === 0 ? (
              <div className="bg-white border-2 border-slate-300 rounded-xl p-8 text-center text-xs font-bold text-slate-500">
                কোনো পেমেন্ট হিস্ট্রি নেই।
              </div>
            ) : (
              filteredPayments.map((pay) => (
                <div
                  key={pay.id}
                  className="bg-white border-2 border-slate-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {pay.userName} ({pay.userMobile})
                    </div>
                    <div className="font-bold text-green-800 mt-0.5">
                      {pay.packageLabel} · ৳{pay.amountTk} · {pay.method.toUpperCase()}
                    </div>
                    <div className="font-mono-tabular text-slate-600">
                      Sender: {pay.senderNumber} · TrxID: {pay.trxId}
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-extrabold uppercase text-[10px]">
                      {pay.status}
                    </span>
                    <div className="text-[11px] font-semibold text-slate-500 mt-1">
                      {formatReadableDate(pay.createdAtMs)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: PACKAGE PRICING & ADMIN PASSWORD */}
        {tab === 'settings' && (
          <div className="space-y-4">
            <form
              onSubmit={handleSaveConfig}
              className="bg-white border-2 border-green-700 rounded-xl p-4 sm:p-5 space-y-3 shadow-sm"
            >
              <h2 className="text-sm font-extrabold text-green-800">
                প্যাকেজ দাম ও bKash / Nagad নম্বর
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    bKash Number
                  </label>
                  <input
                    type="text"
                    value={bkashInput}
                    onChange={(e) => setBkashInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono-tabular font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Nagad Number
                  </label>
                  <input
                    type="text"
                    value={nagadInput}
                    onChange={(e) => setNagadInput(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono-tabular font-bold border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    1 Month (Tk)
                  </label>
                  <input
                    type="number"
                    value={price1m}
                    onChange={(e) => setPrice1m(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono-tabular font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    2 Months (Tk)
                  </label>
                  <input
                    type="number"
                    value={price2m}
                    onChange={(e) => setPrice2m(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono-tabular font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    3 Months (Tk)
                  </label>
                  <input
                    type="number"
                    value={price3m}
                    onChange={(e) => setPrice3m(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono-tabular font-bold border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={actionBusy === 'config'}
                className="min-h-[44px] px-5 bg-[#EA580C] hover:bg-orange-700 text-white text-xs font-extrabold rounded-lg"
              >
                {actionBusy === 'config' ? 'Saving...' : 'Save Pricing & Numbers'}
              </button>
            </form>

            <form
              onSubmit={handleChangeAdminPass}
              className="bg-white border-2 border-slate-300 rounded-xl p-4 sm:p-5 space-y-3 shadow-sm"
            >
              <h2 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-green-700" />
                Change Admin Password
              </h2>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={newAdminPass}
                  onChange={(e) => setNewAdminPass(e.target.value)}
                  placeholder="New Admin Password (min 4 chars)"
                  className="flex-1 min-h-[42px] px-3 text-sm font-bold border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={actionBusy === 'adminPass'}
                  className="min-h-[42px] px-4 bg-green-700 hover:bg-green-800 text-white text-xs font-extrabold rounded-lg"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* Confirm Delete User Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border-2 border-red-600 rounded-xl p-5 shadow-xl space-y-4">
            <h3 className="text-base font-extrabold text-red-700">
              Delete User: {confirmDeleteUser.name}?
            </h3>
            <p className="text-xs font-semibold text-slate-600">
              {confirmDeleteUser.mobile} নম্বরের একাউন্ট এবং এই ইউজারের সব Packing List / Store List ডিলিট হয়ে যাবে।
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy === confirmDeleteUser.id}
                onClick={() => void handleDeleteUser(confirmDeleteUser)}
                className="min-h-[40px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold"
              >
                Delete User
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
