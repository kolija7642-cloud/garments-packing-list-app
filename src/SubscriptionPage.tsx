import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Crown,
  Loader2,
  LogOut,
  Send,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { apiBuyPackage } from './api';
import { getUserRemainingDays, isUserRecordActive } from './types';
import type {
  FactoryUser,
  PackageId,
  PackagePricingConfig,
  PaymentHistoryItem,
} from './types';

export default function SubscriptionPage({
  authToken,
  user,
  config,
  myPayments,
  lockedReason,
  onUserUpdated,
  onPaymentRecorded,
  onBackHome,
  onOpenAdmin,
  onLogout,
}: {
  authToken: string | null;
  user: FactoryUser;
  config: PackagePricingConfig;
  myPayments: PaymentHistoryItem[];
  lockedReason?: string | null;
  onUserUpdated: (updated: FactoryUser) => void;
  onPaymentRecorded: (payment: PaymentHistoryItem) => void;
  onBackHome: () => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
}) {
  const [selectedPkg, setSelectedPkg] = useState<PackageId>('1m');
  const [method, setMethod] = useState<'bkash' | 'nagad'>('bkash');
  const [senderNumber, setSenderNumber] = useState('');
  const [trxId, setTrxId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [payFeedback, setPayFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const isActive = isUserRecordActive(user);
  const remainingDays = getUserRemainingDays(user);
  const expiryDateStr = new Date(user.expiresAtMs).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const receiverNumber = method === 'bkash' ? config.bkashNumber : config.nagadNumber;

  const packageCards: Array<{
    id: PackageId;
    title: string;
    bangla: string;
    days: number;
    price: number;
    badge?: string;
  }> = [
    {
      id: '1m',
      title: '1 Month',
      bangla: '১ মাস',
      days: 30,
      price: config.price1Month,
    },
    {
      id: '2m',
      title: '2 Months',
      bangla: '২ মাস',
      days: 60,
      price: config.price2Months,
      badge: 'Popular',
    },
    {
      id: '3m',
      title: '3 Months',
      bangla: '৩ মাস',
      days: 90,
      price: config.price3Months,
      badge: 'Best Save',
    },
  ];

  const activePackage = packageCards.find((p) => p.id === selectedPkg) ?? packageCards[0];

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitPayment = async (e: FormEvent) => {
    e.preventDefault();
    setPayFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiBuyPackage(authToken, {
        packageType: selectedPkg,
        method,
        senderNumber,
        trxId,
      });
      onUserUpdated(res.user);
      onPaymentRecorded(res.payment);
      setSenderNumber('');
      setTrxId('');
      setPayFeedback({
        type: 'ok',
        text: `${res.payment.packageLabel} (${res.payment.amountTk} টাকা) সফলভাবে চালু হয়েছে! মেয়াদ সাথে সাথে আপডেট হয়েছে।`,
      });
    } catch (err) {
      setPayFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'প্যাকেজ চালু করা যায়নি। আবার চেষ্টা করুন।',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 pb-12">
      {/* Factory Green Header */}
      <header className="sticky top-0 z-20 bg-green-700 text-white border-b-2 border-green-900 px-3 sm:px-5 py-3 shadow-sm">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isActive && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-bold text-white bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
            )}
            <h1 className="text-sm sm:text-base font-extrabold tracking-wide">
              PACKAGES & EXPIRY / প্যাকেজ
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1 min-h-[40px] px-2.5 py-1.5 text-xs font-bold text-white bg-green-800 hover:bg-green-900 border border-green-500 rounded-lg transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-amber-300" />
              Admin
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1 min-h-[40px] px-2.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 border border-red-400 rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-3 sm:px-5 py-5 space-y-4">
        {/* Account & Expiry Status Card */}
        <section
          className={`rounded-xl border-2 p-4 shadow-sm ${
            !user.isActive
              ? 'bg-red-50 border-red-500'
              : user.freeAccess
                ? 'bg-amber-50 border-amber-500'
                : isActive
                  ? 'bg-white border-green-600'
                  : 'bg-red-50 border-red-500'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-500">
                {user.name} · {user.mobile}
              </div>

              {!user.isActive ? (
                <div className="mt-1 flex items-center gap-2 text-base font-extrabold text-red-700">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <span>একাউন্ট বন্ধ (OFF) আছে — Admin এর সাথে যোগাযোগ করুন</span>
                </div>
              ) : user.freeAccess ? (
                <div className="mt-1 flex items-center gap-2 text-base font-extrabold text-amber-900">
                  <Crown className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>FREE ACCESS (Admin প্রদত্ত ফ্রি এক্সেস চালু আছে)</span>
                </div>
              ) : isActive ? (
                <div className="mt-1 flex items-center gap-2 text-base font-extrabold text-green-800">
                  <ShieldCheck className="w-5 h-5 text-green-600 shrink-0" />
                  <span>
                    {user.packageName} — আর {remainingDays} দিন বাকি
                  </span>
                </div>
              ) : (
                <div className="mt-1 flex items-center gap-2 text-base font-extrabold text-red-700">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                  <span>মেয়াদ শেষ হয়ে গেছে — অ্যাপ লক করা আছে</span>
                </div>
              )}

              {!user.freeAccess && (
                <div className="mt-1 text-xs font-semibold text-slate-600">
                  মেয়াদ শেষের তারিখ (Expiry Date): <strong>{expiryDateStr}</strong>
                </div>
              )}
            </div>

            {isActive && (
              <button
                type="button"
                onClick={onBackHome}
                className="min-h-[42px] px-4 bg-green-700 hover:bg-green-800 text-white text-xs font-extrabold rounded-lg"
              >
                অ্যাপে প্রবেশ করুন →
              </button>
            )}
          </div>

          {lockedReason && (
            <div className="mt-3 p-2.5 rounded-lg bg-white border border-red-300 text-xs font-bold text-red-700">
              {lockedReason}
            </div>
          )}
        </section>

        {/* Package Purchase Form (available whenever account is ON) */}
        {user.isActive && (
          <section className="bg-white border-2 border-green-700 rounded-xl p-4 sm:p-5 shadow-sm space-y-4">
            <h2 className="text-sm sm:text-base font-extrabold text-green-800 flex items-center gap-2">
              <Wallet className="w-5 h-5" />
              প্যাকেজ কিনুন (সাথে সাথে মেয়াদ চালু হবে)
            </h2>

            {/* 3 Package Cards: 1m=300, 2m=500, 3m=800 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {packageCards.map((pkg) => {
                const selected = selectedPkg === pkg.id;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => setSelectedPkg(pkg.id)}
                    className={`p-3.5 rounded-xl border-2 text-left transition-all relative ${
                      selected
                        ? 'border-green-700 bg-emerald-50 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-green-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-green-800 uppercase">
                        {pkg.title}
                      </span>
                      {pkg.badge && (
                        <span className="text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.5 rounded">
                          {pkg.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-2xl font-extrabold font-mono-tabular text-slate-900">
                      ৳{pkg.price}
                    </div>
                    <div className="text-xs font-semibold text-slate-600">
                      {pkg.bangla} ({pkg.days} দিন)
                    </div>
                  </button>
                );
              })}
            </div>

            {/* bKash / Nagad Selection */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMethod('bkash')}
                className={`min-h-[44px] rounded-lg border-2 font-extrabold text-xs sm:text-sm transition-colors ${
                  method === 'bkash'
                    ? 'border-pink-600 bg-pink-50 text-pink-800'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                bKash (Send Money)
              </button>
              <button
                type="button"
                onClick={() => setMethod('nagad')}
                className={`min-h-[44px] rounded-lg border-2 font-extrabold text-xs sm:text-sm transition-colors ${
                  method === 'nagad'
                    ? 'border-orange-600 bg-orange-50 text-orange-800'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                Nagad (Send Money)
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-300 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold text-slate-500">
                  এই {method === 'bkash' ? 'bKash' : 'Nagad'} নম্বরে{' '}
                  <span className="text-slate-900">৳{activePackage.price}</span> Send Money করুন:
                </div>
                <div className="text-lg font-extrabold font-mono-tabular text-slate-900">
                  {receiverNumber}
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyText('payNum', receiverNumber)}
                className="min-h-[40px] px-3 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-bold flex items-center gap-1"
              >
                {copiedKey === 'payNum' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-green-700" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <form onSubmit={handleSubmitPayment} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    আপনার {method === 'bkash' ? 'bKash' : 'Nagad'} নম্বর (Sender)
                  </label>
                  <div className="relative">
                    <Smartphone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={senderNumber}
                      onChange={(e) => setSenderNumber(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm font-mono-tabular font-semibold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                        senderNumber.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    Transaction ID (TrxID)
                  </label>
                  <input
                    type="text"
                    required
                    value={trxId}
                    onChange={(e) => setTrxId(e.target.value)}
                    placeholder="যেমন: BKA8X92K10"
                    className={`w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular font-bold uppercase border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                      trxId.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                    }`}
                  />
                </div>
              </div>

              {payFeedback && (
                <div
                  className={`p-3 rounded-lg border text-xs font-bold ${
                    payFeedback.type === 'ok'
                      ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                      : 'bg-red-100 border-red-400 text-red-800'
                  }`}
                >
                  {payFeedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] bg-[#EA580C] hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-extrabold rounded-lg shadow-sm flex items-center justify-center gap-2 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    চালু হচ্ছে...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    BUY {activePackage.title.toUpperCase()} — ৳{activePackage.price} (ACTIVATE NOW)
                  </>
                )}
              </button>
            </form>
          </section>
        )}

        {/* User Payment History */}
        <section className="bg-white border-2 border-slate-300 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
            <Clock className="w-4 h-4 text-green-700" />
            পেমেন্ট ও প্যাকেজ হিস্ট্রি ({myPayments.length})
          </h3>

          {myPayments.length === 0 ? (
            <p className="text-xs font-semibold text-slate-500">
              এখনো কোনো প্যাকেজ কেনা হয়নি।
            </p>
          ) : (
            <div className="space-y-2">
              {myPayments.map((pay) => (
                <div
                  key={pay.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 border border-slate-200 rounded-lg bg-slate-50 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-slate-900">
                      {pay.packageLabel} · ৳{pay.amountTk} ({pay.method.toUpperCase()})
                    </div>
                    <div className="font-mono-tabular text-slate-600">
                      TrxID: {pay.trxId} · From: {pay.senderNumber}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-extrabold uppercase text-[10px]">
                      {pay.status}
                    </span>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {new Date(pay.createdAtMs).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
