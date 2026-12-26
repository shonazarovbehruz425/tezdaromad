import React, { useEffect, useState } from 'react';
import {
  Send,
  Shield,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { apiRequest, formatUzs } from '../lib/api';

interface LandingAuthProps {
  onAuthenticated: (token: string) => void;
  onGoAdmin: () => void;
}

const LEVELS = [
  { level: 1, price: 200_000, upline: '1-kurator' },
  { level: 2, price: 300_000, upline: '2-kurator' },
  { level: 3, price: 1_300_000, upline: '3-kurator' },
  { level: 4, price: 17_000_000, upline: '4-kurator' },
  { level: 5, price: 70_000_000, upline: '5-kurator' },
];

export const LandingAuth: React.FC<LandingAuthProps> = ({
  onAuthenticated,
  onGoAdmin,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [referralCode, setReferralCode] = useState('');
  const [inviterName, setInviterName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [botLink, setBotLink] = useState<string | null>(null);
  const [pollingToken, setPollingToken] = useState<string | null>(null);

  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) {
      setReferralCode(ref.toUpperCase());
      setMode('register');
    }
  }, []);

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
          setError('Sessiya muddati tugadi.');
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [pollingToken, onAuthenticated]);

  const checkReferral = async (code: string) => {
    setError('');
    setInviterName(null);
    if (!code.trim()) return;
    try {
      const res = await apiRequest<{
        valid: boolean;
        inviter: { full_name: string; slots_remaining: number };
      }>(`/api/auth/referral/${encodeURIComponent(code.trim())}`);
      if (res.valid) {
        setInviterName(`${res.inviter.full_name} (${res.inviter.slots_remaining}/3 bo'sh)`);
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
      }>('/api/auth/telegram/session', {
        method: 'POST',
        body: JSON.stringify({
          action: mode,
          referralCode: mode === 'register' ? referralCode.trim() : undefined,
        }),
      });

      if (!data.botLink) {
        throw new Error('TELEGRAM_BOT_USERNAME sozlanmagan.');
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
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col">
      <header className="border-b border-white/5">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center">
              3×5
            </div>
            <span className="font-bold tracking-tight text-white">TezVaHalolDaromad</span>
          </div>

          <button
            onClick={onGoAdmin}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
          >
            <Shield className="w-3.5 h-3.5" /> Admin
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-5 py-6 sm:py-12 grid lg:grid-cols-12 gap-6 lg:gap-10 items-center">
        {/* Left: Clean Summary */}
        <div className="lg:col-span-6 space-y-5 order-last lg:order-first">
          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
              3×5 Matritsali tizim
            </h1>
            <p className="text-sm text-slate-400">
              1-qator — maksimal 3 hamkor. 5 pog‘ona chuqurlik (3 → 9 → 27 → 81 → 243).
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] divide-y divide-white/5">
            {LEVELS.map((l) => (
              <div
                key={l.level}
                className="px-4 py-3 flex items-center justify-between text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-md bg-white/5 text-xs font-bold text-slate-300 flex items-center justify-center">
                    {l.level}
                  </span>
                  <span className="text-slate-300">{l.upline}</span>
                </div>
                <span className="font-semibold text-emerald-400 tabular-nums">
                  {formatUzs(l.price)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Auth Box */}
        <div className="lg:col-span-6 order-first lg:order-last">
          <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-5 sm:p-7 space-y-5 shadow-2xl">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/40">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setBotLink(null);
                  setPollingToken(null);
                }}
                className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
                  mode === 'register'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Ro‘yxatdan o‘tish
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setBotLink(null);
                  setPollingToken(null);
                }}
                className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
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
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1.5">
                    Taklif kodi
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={referralCode}
                      onChange={(e) => {
                        setReferralCode(e.target.value.toUpperCase());
                        setInviterName(null);
                      }}
                      placeholder="ADMIN01"
                      required
                      className="flex-1 min-w-0 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none uppercase font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => checkReferral(referralCode)}
                      className="rounded-xl border border-white/10 bg-white/5 px-3.5 text-xs font-medium text-slate-300 hover:bg-white/10 transition"
                    >
                      Tekshirish
                    </button>
                  </div>
                  {inviterName && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {inviterName}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Telegram bot orqali bir bosishda shaxsiy kabinetga kiring.
                </p>
              )}

              {error && (
                <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 flex items-center gap-2 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-emerald-500 py-3 px-4 font-bold text-slate-950 text-sm flex items-center justify-center gap-2 hover:bg-emerald-400 disabled:opacity-50 transition"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Telegram orqali davom etish
              </button>
            </form>

            {botLink && pollingToken && (
              <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-sky-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>
                    {mode === 'register'
                      ? 'Botda Start va telefon raqamingizni yuboring'
                      : 'Botda Start bosing'}
                  </span>
                </div>
                <a
                  href={botLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:underline shrink-0"
                >
                  Ochish <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
