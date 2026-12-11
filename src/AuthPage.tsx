import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Phone,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { apiLogin, apiSignup } from './api';
import type { AuthResponse } from './api';

export default function AuthPage({
  onAuthenticated,
  onOpenAdminLogin,
}: {
  onAuthenticated: (res: AuthResponse) => void;
  onOpenAdminLogin: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res =
        mode === 'signup'
          ? await apiSignup({ name, mobile, password })
          : await apiLogin({ mobile, password });
      onAuthenticated(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'কোনো সমস্যা হয়েছে। আবার চেষ্টা করুন।'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-emerald-50 text-slate-900 flex flex-col">
      {/* Factory Green Header */}
      <header className="bg-green-700 text-white border-b-2 border-green-900 px-4 py-3.5 shadow-sm">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="garments packing list"
              className="w-10 h-10 rounded-lg border border-green-300 bg-white shrink-0"
            />
            <div>
              <h1 className="text-base font-extrabold tracking-wide leading-tight">
                garments packing list
              </h1>
              <p className="text-[11px] font-semibold text-green-100">
                গার্মেন্টস প্যাকিং লিস্ট ও স্টোর এন্ট্রি
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAdminLogin}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-green-800 hover:bg-green-900 border border-green-500 text-xs font-bold text-white transition-colors"
            title="Admin Panel"
          >
            <ShieldCheck className="w-4 h-4 text-amber-300" />
            Admin
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-md bg-white border-2 border-green-700 rounded-xl shadow-sm overflow-hidden">
          {/* Login / Signup Switch Tabs */}
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`min-h-[48px] flex items-center justify-center gap-2 text-sm font-extrabold transition-colors ${
                mode === 'login'
                  ? 'bg-green-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LogIn className="w-4 h-4" />
              Login / লগইন
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
              }}
              className={`min-h-[48px] flex items-center justify-center gap-2 text-sm font-extrabold transition-colors ${
                mode === 'signup'
                  ? 'bg-green-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              Sign Up / নতুন একাউন্ট
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {mode === 'signup' && (
              <div className="bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 text-xs font-bold text-emerald-900">
                Sign Up করলেই সাথে সাথে <span className="text-green-700">৭ দিন ফ্রি ট্রায়াল</span> চালু হবে (কোনো OTP লাগবে না)।
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  Name / আপনার নাম
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="যেমন: Rahim Mia"
                    className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                      name.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                    }`}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                Mobile Number / মোবাইল নম্বর
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className={`w-full min-h-[44px] pl-9 pr-3 py-2 text-sm font-mono-tabular font-semibold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                    mobile.trim() === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                Password / পাসওয়ার্ড
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="কমপক্ষে ৪ অক্ষর"
                  className={`w-full min-h-[44px] pl-9 pr-11 py-2 text-sm font-semibold border border-slate-300 rounded-lg outline-none focus:border-green-700 ${
                    password === '' ? 'bg-[#FEF9C3]' : 'bg-white'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs font-bold text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] bg-[#EA580C] hover:bg-orange-700 disabled:opacity-60 text-white font-extrabold text-sm rounded-lg shadow-sm flex items-center justify-center gap-2 transition-colors"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  অপেক্ষা করুন...
                </>
              ) : mode === 'signup' ? (
                <>
                  <UserPlus className="w-4 h-4" />
                  CREATE ACCOUNT (৭ দিন ফ্রি ট্রায়াল)
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  LOGIN / প্রবেশ করুন
                </>
              )}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
