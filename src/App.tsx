import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClipboardList,
  Crown,
  ExternalLink,
  LogOut,
  ShieldCheck,
  Smartphone,
  Wallet,
  Warehouse,
  X,
} from 'lucide-react';
import AuthPage from './AuthPage';
import HistoryPage from './HistoryPage';
import PackingListPage from './PackingListPage';
import SettingsPage from './SettingsPage';
import StoreListPage from './StoreListPage';
import SubscriptionPage from './SubscriptionPage';
import HiddenAdminPanel, { SecretPasswordModal } from './HiddenAdminPanel';
import {
  apiDeletePackingList,
  apiDeleteStoreList,
  apiFetchMe,
  apiGetMyPayments,
  apiGetPackingLists,
  apiGetStoreLists,
  apiLogout,
  apiSavePackingList,
  apiSaveStoreList,
  apiSaveUserSettings,
} from './api';
import { usePWAInstall } from './usePWAInstall';
import {
  DEFAULT_PACKAGE_PRICING,
  DEFAULT_USER_TEMPLATE_SETTINGS,
  getUserRemainingDays,
  isUserRecordActive,
} from './types';
import type { AuthResponse } from './api';
import type {
  FactoryUser,
  PackagePricingConfig,
  PaymentHistoryItem,
  SavedPackingRecord,
  SavedStoreRecord,
  UserTemplateSettings,
} from './types';

type ActivePage =
  | 'home'
  | 'packing-list'
  | 'store-list'
  | 'history'
  | 'settings'
  | 'subscription'
  | 'admin-panel';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [user, setUser] = useState<FactoryUser | null>(null);
  const [templateSettings, setTemplateSettings] = useState<UserTemplateSettings>(
    DEFAULT_USER_TEMPLATE_SETTINGS
  );
  const [packageConfig, setPackageConfig] = useState<PackagePricingConfig>(
    DEFAULT_PACKAGE_PRICING
  );
  const [myPayments, setMyPayments] = useState<PaymentHistoryItem[]>([]);
  const [packingHistory, setPackingHistory] = useState<SavedPackingRecord[]>([]);
  const [storeHistory, setStoreHistory] = useState<SavedStoreRecord[]>([]);

  const [activePage, setActivePage] = useState<ActivePage>('home');
  const [settingsReturnPage, setSettingsReturnPage] =
    useState<'home' | 'packing-list' | 'store-list'>('home');
  const [packingToOpen, setPackingToOpen] = useState<SavedPackingRecord | null>(null);
  const [storeToOpen, setStoreToOpen] = useState<SavedStoreRecord | null>(null);
  const [lockedReason, setLockedReason] = useState<string | null>(null);
  const [showAdminModal, setShowAdminModal] = useState(false);

  const secretTapRef = useRef<number[]>([]);

  const {
    isInstalled,
    isInIframe,
    isIOS,
    isPrompting,
    standaloneInstallUrl,
    showFirstTimePopup,
    showInstallFallbackModal,
    dismissPopup,
    closeFallbackModal,
    triggerInstall,
  } = usePWAInstall();

  const loadUserWorkspaceData = useCallback(
    async (token: string | null, activeUser: FactoryUser) => {
      const payments = await apiGetMyPayments(token).catch(() => []);
      setMyPayments(payments);

      if (!isUserRecordActive(activeUser)) {
        setPackingHistory([]);
        setStoreHistory([]);
        return;
      }

      const [pLists, sLists] = await Promise.all([
        apiGetPackingLists(token).catch(() => []),
        apiGetStoreLists(token).catch(() => []),
      ]);
      setPackingHistory(pLists);
      setStoreHistory(sLists);
    },
    []
  );

  // Restore cookie session on initial load if present
  useEffect(() => {
    let cancelled = false;
    apiFetchMe(null)
      .then(async (res) => {
        if (cancelled) return;
        setUser(res.user);
        setTemplateSettings(res.settings);
        setPackageConfig(res.config);
        await loadUserWorkspaceData(null, res.user);
      })
      .catch(() => {
        // Not logged in yet
      })
      .finally(() => {
        if (!cancelled) setAuthReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [loadUserWorkspaceData]);

  const handleAuthenticated = async (res: AuthResponse) => {
    setAuthToken(res.token);
    setUser(res.user);
    setTemplateSettings(res.settings);
    setPackageConfig(res.config);
    setLockedReason(null);
    setActivePage('home');
    await loadUserWorkspaceData(res.token, res.user);
  };

  const handleLogout = async () => {
    await apiLogout(authToken).catch(() => {});
    setAuthToken(null);
    setUser(null);
    setPackingHistory([]);
    setStoreHistory([]);
    setMyPayments([]);
    setPackingToOpen(null);
    setStoreToOpen(null);
    setLockedReason(null);
    setActivePage('home');
  };

  const handleSecretTitleTap = () => {
    const now = Date.now();
    secretTapRef.current = [...secretTapRef.current.filter((t) => now - t < 2000), now];
    if (secretTapRef.current.length >= 5) {
      secretTapRef.current = [];
      setShowAdminModal(true);
    }
  };

  const handleSaveTemplateSettings = async (next: UserTemplateSettings) => {
    const saved = await apiSaveUserSettings(authToken, next);
    setTemplateSettings(saved);
  };

  const handleSavePackingRecord = async (
    record: SavedPackingRecord
  ): Promise<SavedPackingRecord> => {
    const saved = await apiSavePackingList(authToken, record);
    setPackingHistory((prev) => {
      const others = prev.filter((r) => r.id !== saved.id);
      return [saved, ...others].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    });
    return saved;
  };

  const handleDeletePackingRecord = async (id: string) => {
    await apiDeletePackingList(authToken, id);
    setPackingHistory((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSaveStoreRecord = async (
    record: SavedStoreRecord
  ): Promise<SavedStoreRecord> => {
    const saved = await apiSaveStoreList(authToken, record);
    setStoreHistory((prev) => {
      const others = prev.filter((r) => r.id !== saved.id);
      return [saved, ...others].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    });
    return saved;
  };

  const handleDeleteStoreRecord = async (id: string) => {
    await apiDeleteStoreList(authToken, id);
    setStoreHistory((prev) => prev.filter((r) => r.id !== id));
  };

  const userActive = isUserRecordActive(user);
  const remainingDays = getUserRemainingDays(user);

  const navigateGuarded = (target: ActivePage) => {
    if (
      (target === 'packing-list' ||
        target === 'store-list' ||
        target === 'history' ||
        target === 'settings') &&
      !userActive
    ) {
      setLockedReason(
        !user?.isActive
          ? 'আপনার একাউন্ট Admin কর্তৃক বন্ধ (OFF) আছে।'
          : 'আপনার মেয়াদ শেষ হয়ে গেছে — চালিয়ে যেতে একটি প্যাকেজ কিনুন।'
      );
      setActivePage('subscription');
      return;
    }
    setLockedReason(null);
    setActivePage(target);
  };

  const renderAdminModal = showAdminModal && (
    <SecretPasswordModal
      onSuccess={(token) => {
        setAdminToken(token);
        setShowAdminModal(false);
        setActivePage('admin-panel');
      }}
      onClose={() => setShowAdminModal(false)}
    />
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-emerald-50 flex items-center justify-center p-4">
        <div className="bg-white border-2 border-green-700 rounded-xl px-6 py-5 text-center shadow-sm">
          <div className="text-sm font-extrabold text-green-800">
            garments packing list
          </div>
          <div className="text-xs font-semibold text-slate-500 mt-1">
            লোড হচ্ছে...
          </div>
        </div>
      </div>
    );
  }

  // Admin Panel can be opened from anywhere once authenticated via Admin password
  if (activePage === 'admin-panel' && adminToken) {
    return (
      <>
        <HiddenAdminPanel
          adminToken={adminToken}
          onConfigUpdated={setPackageConfig}
          onLockBackHome={() => {
            setAdminToken(null);
            setActivePage('home');
            if (user) {
              void apiFetchMe(authToken)
                .then(async (res) => {
                  setUser(res.user);
                  setTemplateSettings(res.settings);
                  setPackageConfig(res.config);
                  await loadUserWorkspaceData(authToken, res.user);
                })
                .catch(() => {});
            }
          }}
        />
        {renderAdminModal}
      </>
    );
  }

  // Unauthenticated -> Show Mobile + Password Login / Signup (No OTP)
  if (!user) {
    return (
      <>
        <AuthPage
          onAuthenticated={handleAuthenticated}
          onOpenAdminLogin={() => setShowAdminModal(true)}
        />
        {renderAdminModal}
      </>
    );
  }

  // Expired or OFF -> Lock to Subscription / Lock screen
  if (!userActive || activePage === 'subscription') {
    return (
      <>
        <SubscriptionPage
          authToken={authToken}
          user={user}
          config={packageConfig}
          myPayments={myPayments}
          lockedReason={lockedReason}
          onUserUpdated={(updated) => {
            setUser(updated);
            if (isUserRecordActive(updated)) {
              setLockedReason(null);
              void loadUserWorkspaceData(authToken, updated);
            }
          }}
          onPaymentRecorded={(pay) => {
            setMyPayments((prev) => [pay, ...prev]);
          }}
          onBackHome={() => setActivePage('home')}
          onOpenAdmin={() => setShowAdminModal(true)}
          onLogout={handleLogout}
        />
        {renderAdminModal}
      </>
    );
  }

  if (activePage === 'packing-list') {
    return (
      <>
        <PackingListPage
          userId={user.id}
          authToken={authToken}
          settings={templateSettings}
          history={packingHistory}
          recordToOpen={packingToOpen}
          onClearRecordToOpen={() => setPackingToOpen(null)}
          onSaveRecord={handleSavePackingRecord}
          onDeleteRecord={handleDeletePackingRecord}
          onOpenSettings={() => {
            setSettingsReturnPage('packing-list');
            setActivePage('settings');
          }}
          onBackHome={() => setActivePage('home')}
        />
        {renderAdminModal}
      </>
    );
  }

  if (activePage === 'store-list') {
    return (
      <>
        <StoreListPage
          userId={user.id}
          settings={templateSettings}
          history={storeHistory}
          recordToOpen={storeToOpen}
          onClearRecordToOpen={() => setStoreToOpen(null)}
          onSaveRecord={handleSaveStoreRecord}
          onDeleteRecord={handleDeleteStoreRecord}
          onOpenSettings={() => {
            setSettingsReturnPage('store-list');
            setActivePage('settings');
          }}
          onBackHome={() => setActivePage('home')}
        />
        {renderAdminModal}
      </>
    );
  }

  if (activePage === 'history') {
    return (
      <>
        <HistoryPage
          packingHistory={packingHistory}
          storeHistory={storeHistory}
          onOpenPacking={(rec) => {
            setPackingToOpen(rec);
            setActivePage('packing-list');
          }}
          onOpenStore={(rec) => {
            setStoreToOpen(rec);
            setActivePage('store-list');
          }}
          onDeletePacking={handleDeletePackingRecord}
          onDeleteStore={handleDeleteStoreRecord}
          onBackHome={() => setActivePage('home')}
        />
        {renderAdminModal}
      </>
    );
  }

  if (activePage === 'settings') {
    return (
      <>
        <SettingsPage
          settings={templateSettings}
          onSaveSettings={handleSaveTemplateSettings}
          onBackHome={() => setActivePage(settingsReturnPage)}
        />
        {renderAdminModal}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 flex flex-col">
      {/* Factory Green Home Header */}
      <header className="bg-green-700 text-white border-b-2 border-green-900 px-3 sm:px-5 py-3 shadow-sm">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-2.5 cursor-pointer select-none"
            onClick={handleSecretTitleTap}
          >
            <img
              src="/pwa-192x192.png"
              alt="garments packing list"
              className="w-10 h-10 rounded-lg border border-green-300 bg-white shrink-0"
            />
            <div>
              <h1 className="text-sm sm:text-base font-extrabold tracking-wide leading-tight">
                garments packing list
              </h1>
              <p className="text-[11px] font-semibold text-green-100">
                {user.name} · {user.mobile}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!isInstalled && (
              <button
                type="button"
                onClick={triggerInstall}
                disabled={isPrompting}
                className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-lg transition-colors"
                title="Install App"
              >
                <Smartphone className="w-4 h-4" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAdminModal(true)}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-bold bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg"
              title="Admin Panel"
            >
              <ShieldCheck className="w-4 h-4 text-amber-300" />
              <span className="hidden sm:inline">Admin</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 text-xs font-bold bg-red-600 hover:bg-red-700 border border-red-400 rounded-lg"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-5 py-5 space-y-4">
        {/* Subscription / Trial Status Banner */}
        <button
          type="button"
          onClick={() => navigateGuarded('subscription')}
          className="w-full bg-white border-2 border-green-600 hover:border-green-800 rounded-xl p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-2 text-left transition-colors"
        >
          <div className="flex items-center gap-2.5">
            {user.freeAccess ? (
              <Crown className="w-5 h-5 text-amber-600 shrink-0" />
            ) : (
              <Wallet className="w-5 h-5 text-green-700 shrink-0" />
            )}
            <div>
              <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                {user.freeAccess
                  ? 'FREE ACCESS ACTIVE'
                  : `${user.packageName} — আর ${remainingDays} দিন বাকি`}
              </div>
              <div className="text-[11px] font-semibold text-slate-600">
                {user.freeAccess
                  ? 'Admin প্রদত্ত আনলিমিটেড এক্সেস চালু আছে'
                  : `প্যাকেজ কিনতে বা মেয়াদ দেখতে এখানে ট্যাপ করুন (১ মাস ৳${packageConfig.price1Month} / ২ মাস ৳${packageConfig.price2Months} / ৩ মাস ৳${packageConfig.price3Months})`}
              </div>
            </div>
          </div>

          <span className="px-3 py-1.5 rounded-lg bg-emerald-100 text-green-900 text-xs font-extrabold">
            Packages →
          </span>
        </button>

        {/* Primary Action Cards: Packing List & Store List */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => navigateGuarded('packing-list')}
            className="bg-white border-2 border-green-700 hover:bg-emerald-50/70 rounded-xl p-5 text-left shadow-sm transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-green-700 text-white flex items-center justify-center">
                <ClipboardList className="w-6 h-6" />
              </div>
              <span className="text-xs font-mono-tabular font-extrabold text-green-800 bg-emerald-100 px-2.5 py-1 rounded">
                Saved: {packingHistory.length}
              </span>
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                1. PACKING LIST
              </h2>
              <p className="text-xs font-semibold text-slate-600 mt-1">
                PACKING-1 (Auto) & PACKING-2 (Manual), TOTAL & TOTAL - হিসাব, Photo Upload ও A4 Print।
              </p>
            </div>
            <div className="text-xs font-extrabold text-[#EA580C]">
              OPEN PACKING LIST →
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigateGuarded('store-list')}
            className="bg-white border-2 border-green-700 hover:bg-emerald-50/70 rounded-xl p-5 text-left shadow-sm transition-colors flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between">
              <div className="w-12 h-12 rounded-xl bg-[#EA580C] text-white flex items-center justify-center">
                <Warehouse className="w-6 h-6" />
              </div>
              <span className="text-xs font-mono-tabular font-extrabold text-orange-900 bg-orange-100 px-2.5 py-1 rounded">
                Saved: {storeHistory.length}
              </span>
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                2. STORE LIST (ONE FILE ENTRY)
              </h2>
              <p className="text-xs font-semibold text-slate-600 mt-1">
                {templateSettings.storeItems.length}টি স্টোর আইটেম, Size-wise ও Total-only, LAGBE NA টিক ও A4 Print।
              </p>
            </div>
            <div className="text-xs font-extrabold text-[#EA580C]">
              OPEN STORE LIST →
            </div>
          </button>
        </section>

        {/* Packages Card */}
        <section>
          <button
            type="button"
            onClick={() => navigateGuarded('subscription')}
            className="w-full bg-white border-2 border-slate-300 hover:border-green-700 rounded-xl p-4 text-left shadow-sm flex items-center gap-3 transition-colors"
          >
            <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-slate-900">
                PACKAGES
              </div>
              <div className="text-[11px] font-semibold text-slate-600">
                ৳300 / ৳500 / ৳800 প্ল্যান
              </div>
            </div>
          </button>
        </section>
      </main>

      {/* First-Time PWA Install Popup */}
      {showFirstTimePopup && !isInstalled && (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-80 z-40 bg-white border-2 border-green-700 rounded-xl p-4 shadow-xl space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 font-extrabold text-sm text-green-800">
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>ফোনে App হিসেবে ইনস্টল করুন</span>
            </div>
            <button
              type="button"
              onClick={dismissPopup}
              className="p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs font-semibold text-slate-600">
            হোম স্ক্রিনে শর্টকাট যুক্ত করলে আরও দ্রুত ও পূর্ণ স্ক্রিনে চালাতে পারবেন।
          </p>
          <button
            type="button"
            onClick={triggerInstall}
            className="w-full min-h-[40px] bg-green-700 hover:bg-green-800 text-white text-xs font-extrabold rounded-lg"
          >
            Install App
          </button>
        </div>
      )}

      {/* Install Fallback Modal */}
      {showInstallFallbackModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border-2 border-green-700 rounded-xl p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-green-800">
                App ইনস্টল নির্দেশিকা
              </h3>
              <button
                type="button"
                onClick={closeFallbackModal}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isInIframe ? (
              <div className="space-y-2 text-xs font-semibold text-slate-700">
                <p>প্রথমে সরাসরি ব্রাউজার ট্যাবে খুলুন, তারপর Add to Home Screen / Install দিন:</p>
                <a
                  href={standaloneInstallUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 bg-green-700 text-white font-extrabold rounded-lg"
                >
                  <ExternalLink className="w-4 h-4" />
                  Open Standalone Link
                </a>
              </div>
            ) : isIOS ? (
              <p className="text-xs font-semibold text-slate-700">
                Safari ব্রাউজারের নিচের Share আইকনে চাপ দিয়ে <strong>Add to Home Screen</strong> সিলেক্ট করুন।
              </p>
            ) : (
              <p className="text-xs font-semibold text-slate-700">
                Chrome মেনু (⋮) খুলে <strong>Install app</strong> বা <strong>Add to Home screen</strong> এ চাপ দিন।
              </p>
            )}
          </div>
        </div>
      )}

      {renderAdminModal}
    </div>
  );
}
