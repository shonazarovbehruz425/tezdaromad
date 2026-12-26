import React, { useEffect, useState } from 'react';
import {
  Send,
  Shield,
  Users,
  Layers,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { apiRequest, formatUzs } from '../lib/api';

interface LandingAuthProps {
  onAuthenticated: (token: string) => void;
  onGoAdmin: () => void;
}

const LEVELS_INFO = [
  { level: 1, price: 200_000, target: '1-kurator (sizni taklif qilgan)' },
  { level: 2, price: 300_000, target: "2-pog'ona yuqoridagi kurator" },
  { level: 3, price: 1_300_000, target: "3-pog'ona yuqoridagi kurator" },
  { level: 4, price: 17_000_000, target: "4-pog'ona yuqoridagi kurator" },
  { level: 5, price: 70_000_000, target: "5-pog'ona yuqoridagi kurator" },
];

export const LandingAuth: React.FC<LandingAuthProps> = ({
  onAuthenticated,
  onGoAdmin,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [referralCode, setReferralCode] = useState('');
  const [inviterInfo, setInviterInfo] = useState<{
    full_name: string;
    slots_remaining: number;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [botLink, setBotLink] = useState<string | null>(null);
  const [pollingToken, setPollingToken] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) {
      setReferralCode(ref.toUpperCase());
      setMode('register');
    }
  }, []);

  // Poll Telegram auth session
  useEffect(() => {
    if (!pollingToken) return;
    const interval = setInterval(async () => {
      try {
        const res = await apiRequest<{ status: string; jwtToken?: string }>(
          `/api/auth/telegram/session/${pollingToken}`
        );
        if (res.status === 'completed' && res.jwtToken) {
          clearInterval(interval);
          localStorage.setItem('mlm_user_token', res.jwtToken);
          onAuthenticated(res.jwtToken);
        } else if (res.status === 'expired') {
          clearInterval(interval);
          setPollingToken(null);
          setBotLink(null);
          setError("Sessiya muddati tugadi. Qaytadan urinib ko'ring.");
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [pollingToken, onAuthenticated]);

  const handleCheckReferral = async (code: string) => {
    setError('');
    setInviterInfo(null);
    if (!code.trim()) return;
    try {
      const res = await apiRequest<{
        valid: boolean;
        inviter: { full_name: string; slots_remaining: number };
      }>(`/api/auth/referral/${encodeURIComponent(code.trim())}`);
      if (res.valid) {
        setInviterInfo(res.inviter);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const startTelegramAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<{
        token: string;
        botLink: string | null;
        startPayload: string;
      }>('/api/auth/telegram/session', {
        method: 'POST',
        body: JSON.stringify({
          action: mode,
          referralCode: mode === 'register' ? referralCode.trim() : undefined,
        }),
      });

      if (!data.botLink) {
        throw new Error(
          "TELEGRAM_BOT_USERNAME sozlanmagan. Railway env o'zgaruvchilarini tekshiring."
        );
      }

      setBotLink(data.botLink);
      setPollingToken(data.token);
      window.open(data.botLink, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center font-extrabold text-slate-950">
              3×5
            </div>
            <div>
              <h1 className="font-bold text-white leading-none">Matrix MLM</h1>
              <p className="text-[11px] text-slate-400">3 → 9 → 27 → 81 → 243 Tizimi</p>
            </div>
          </div>

          <button
            onClick={onGoAdmin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white transition"
          >
            <Shield className="w-3.5 h-3.5 text-amber-400" />
            Admin Panel
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-10 grid lg:grid-cols-12 gap-8 items-start">
        {/* Left: System Explanation */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <Layers className="w-3.5 h-3.5" />
            3×5 Matritsali Tarmoqli Tizim
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Shaffof 5 pog'onali <span className="text-emerald-400">Matritsa</span> va
            to'g'ridan-to'g'ri kurator to'lovlari
          </h2>

          <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
            Har bir ishtirokchi 1-qatoriga ko'pi bilan <strong className="text-white">3 nafar</strong> hamkor
            taklif qila oladi. Tarmoq 5 pog'ona chuqurlikda kengayadi (3 → 9 → 27 → 81 → 243).
            Ro'yxatdan o'tish faqat mavjud a'zoning taklif havolasi va Telegram bot orqali telefon
            raqamni tasdiqlash bilan amalga oshiriladi.
          </p>

          {/* 5 Levels Table */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">5 ta ketma-ket daraja</span>
              <span className="text-xs text-slate-400">Sakrab o'tish mumkin emas</span>
            </div>
            <div className="divide-y divide-slate-800/80">
              {LEVELS_INFO.map((l) => (
                <div
                  key={l.level}
                  className="px-4 py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <div>
                    <span className="font-semibold text-white">{l.level}-daraja</span>
                    <p className="text-xs text-slate-400">{l.target}</p>
                  </div>
                  <span className="font-bold text-emerald-400 whitespace-nowrap">
                    {formatUzs(l.price)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs text-slate-300">
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5 flex gap-2.5">
              <Users className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong>3 kishilik cheklov:</strong> Har bir a'zoning 1-qatorida ko'pi bilan 3 ta
                joy mavjud.
              </span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5 flex gap-2.5">
              <Shield className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Zanjir himoyasi:</strong> Yuqori kuratorlar zanjiri tugab qolsa, to'lov
                avtomatik Bosh Adminga yo'naltiriladi.
              </span>
            </div>
          </div>
        </div>

        {/* Right: Telegram Registration & Login Card */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl">
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setBotLink(null);
                  setPollingToken(null);
                }}
                className={`py-2 rounded-lg text-sm font-semibold transition ${
                  mode === 'register'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Ro'yxatdan o'tish
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setBotLink(null);
                  setPollingToken(null);
                }}
                className={`py-2 rounded-lg text-sm font-semibold transition ${
                  mode === 'login'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Kirish
              </button>
            </div>

            <form onSubmit={startTelegramAuth} className="space-y-4">
              {mode === 'register' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Taklif kodi (Referal kod) *
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={referralCode}
                        onChange={(e) => {
                          setReferralCode(e.target.value.toUpperCase());
                          setInviterInfo(null);
                        }}
                        placeholder="Masalan: ADMIN01"
                        className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none uppercase font-mono"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => handleCheckReferral(referralCode)}
                        className="rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
                      >
                        Tekshirish
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      Botga shunchaki /start bosib ro'yxatdan o'tib bo'lmaydi — albatta mavjud
                      a'zoning kodi kerak.
                    </p>
                  </div>

                  {inviterInfo && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center gap-2 text-xs text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Taklif egasi: <strong>{inviterInfo.full_name}</strong> (Bo'sh joy:{' '}
                        {inviterInfo.slots_remaining}/3)
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300 leading-relaxed">
                  Avval Telegram bot orqali ro'yxatdan o'tgan bo'lsangiz, quyidagi tugmani bosing.
                  Telegram botga kirib <strong>Start</strong> bosganingizdan so'ng kabinetingiz
                  avtomatik ochiladi.
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-start gap-2 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-3 px-4 font-bold text-slate-950 text-sm flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 transition"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {mode === 'register'
                  ? 'Telegram bot orqali ro‘yxatdan o‘tish'
                  : 'Telegram orqali kirish'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {botLink && pollingToken && (
              <div className="mt-5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Telegram botda tasdiqlash kutilmoqda...
                </div>
                <p className="text-xs text-slate-300">
                  {mode === 'register'
                    ? "Botda Start bosing va «📱 Telefon raqamni yuborish» tugmasini bosing."
                    : 'Botda Start bosing — sayt avtomatik yangilanadi.'}
                </p>
                <a
                  href={botLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:underline"
                >
                  Telegram botni ochish <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
