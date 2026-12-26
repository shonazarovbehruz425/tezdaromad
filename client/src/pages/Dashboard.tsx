import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Check,
  LogOut,
  Users,
  Wallet,
  Award,
  ArrowUpCircle,
  Clock,
  CheckCircle2,
  XCircle,
  Network,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest, formatUzs } from '../lib/api';
import { MatrixNode, MatrixTree } from '../components/MatrixTree';

interface DashboardProps {
  onLogout: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onLogout }) => {
  const [data, setData] = useState<any>(null);
  const [matrix, setMatrix] = useState<{
    nodes: MatrixNode[];
    depthCounts: Record<number, { count: number; capacity: number }>;
  } | null>(null);
  const [tab, setTab] = useState<'levels' | 'matrix' | 'payouts'>('levels');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);

  // Order modal state
  const [buyLevel, setBuyLevel] = useState<any>(null);
  const [paymentNote, setPaymentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [dash, mat] = await Promise.all([
        apiRequest('/api/user/dashboard', { tokenType: 'user' }),
        apiRequest('/api/user/matrix', { tokenType: 'user' }),
      ]);
      setData(dash);
      setMatrix(mat);
      setError('');
    } catch (err: any) {
      setError(err.message);
      if (err.message.includes('Sessiya') || err.message.includes('Avtorizatsiya')) {
        onLogout();
      }
    } finally {
      setLoading(false);
    }
  }, [onLogout]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyLevel) return;
    setSubmitting(true);
    setError('');
    try {
      await apiRequest('/api/user/orders', {
        method: 'POST',
        tokenType: 'user',
        body: JSON.stringify({
          targetLevel: buyLevel.level,
          paymentNote,
        }),
      });
      setBuyLevel(null);
      setPaymentNote('');
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        Kabinet yuklanmoqda...
      </div>
    );
  }

  if (!data) return null;

  const { user, directCurator, directPartners, levelTargets, orders, payouts, settings, inviteLinks, matrixSummary } = data;
  const hasPendingOrder = orders.some((o: any) => o.status === 'pending');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90 sticky top-0 z-20 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 font-extrabold flex items-center justify-center">
              3×5
            </div>
            <div>
              <div className="font-bold text-white text-sm sm:text-base">{user.full_name}</div>
              <div className="text-xs text-slate-400">
                {user.phone} • Kod: <span className="font-mono text-emerald-400">{user.referral_code}</span>
              </div>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
          >
            <LogOut className="w-3.5 h-3.5" /> Chiqish
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Joriy daraja</span>
              <Award className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-white">{user.current_level} / 5</div>
            <p className="text-[11px] text-slate-400 mt-1">
              {user.current_level === 0 ? 'Hali 1-daraja olinmagan' : 'Faol ishtirokchi'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>1-qator hamkorlar</span>
              <Users className="w-4 h-4 text-sky-400" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-white">{user.direct_count} / 3</div>
            <p className="text-[11px] text-slate-400 mt-1">
              Bo'sh joy: {Math.max(0, 3 - user.direct_count)} ta
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Jami jamoa (5 pog'ona)</span>
              <Network className="w-4 h-4 text-purple-400" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-white">
              {matrixSummary.totalTeam} <span className="text-sm font-normal text-slate-500">/ 363</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Kurator: {directCurator ? directCurator.full_name : 'Bosh Admin'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Jami daromad</span>
              <Wallet className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-2 text-xl sm:text-2xl font-extrabold text-emerald-400">
              {formatUzs(user.total_earned)}
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Xarajat: {formatUzs(user.total_spent)}
            </p>
          </div>
        </div>

        {/* Referral Invite Box */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="font-bold text-white text-sm sm:text-base">
              Taklif havolalaringiz (1-qator cheklovi: {user.direct_count}/3)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {user.direct_count >= 3
                ? "Sizning 1-qatoringizdagi 3 ta joy to'lgan. Yangi hamkorlar qo'shish uchun pastki qator a'zolarining kodidan foydalaning."
                : `Yana ${3 - user.direct_count} nafar hamkorni to'g'ridan-to'g'ri 1-qatoringizga taklif qilishingiz mumkin.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {inviteLinks.telegram && (
              <button
                onClick={() => copyText(inviteLinks.telegram, 'tg')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 border border-sky-500/30 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/30 transition"
              >
                {copied === 'tg' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Telegram havolani nusxalash
              </button>
            )}
            <button
              onClick={() => copyText(user.referral_code, 'code')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition font-mono"
            >
              {copied === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {user.referral_code}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-2 border-b border-slate-800 pb-2">
          {[
            { id: 'levels', label: 'Darajalar & To‘lov' },
            { id: 'matrix', label: '3×5 Matritsa Daraxti' },
            { id: 'payouts', label: 'Daromadlar & Buyurtmalar' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
                tab === t.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'levels' && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {levelTargets.map((item: any) => {
                const isOwned = user.current_level >= item.level;
                const isNext = user.current_level + 1 === item.level;
                return (
                  <div
                    key={item.level}
                    className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                      isOwned
                        ? 'border-emerald-500/40 bg-emerald-500/5'
                        : isNext
                        ? 'border-amber-500/50 bg-slate-900'
                        : 'border-slate-800 bg-slate-900/50 opacity-75'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          {item.name}
                        </span>
                        {isOwned && (
                          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                            Sotib olingan
                          </span>
                        )}
                      </div>
                      <div className="mt-2 text-2xl font-extrabold text-white">
                        {formatUzs(item.priceUzs)}
                      </div>
                      <div className="mt-3 rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-xs space-y-1">
                        <div className="text-slate-400">To'lov oluvchi kurator ({item.level}-pog'ona):</div>
                        <div className="font-semibold text-white">
                          {item.recipient.full_name}
                          {item.routedToAdmin && (
                            <span className="ml-1.5 text-[11px] text-amber-400">(Bosh Admin)</span>
                          )}
                        </div>
                        <div className="text-slate-400 font-mono">{item.recipient.phone}</div>
                      </div>
                    </div>

                    {isNext ? (
                      <button
                        disabled={hasPendingOrder}
                        onClick={() => setBuyLevel(item)}
                        className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition flex items-center justify-center gap-1.5"
                      >
                        <ArrowUpCircle className="w-4 h-4" />
                        {hasPendingOrder ? 'Tasdiqlash kutilmoqda...' : `${item.level}-darajani sotib olish`}
                      </button>
                    ) : isOwned ? (
                      <div className="text-xs text-emerald-400 font-medium flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> Faollashtirilgan
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500">
                        Avval {item.level - 1}-darajani sotib oling
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Direct 1st line partners */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="font-bold text-white text-sm mb-3">
                1-qator hamkorlaringiz ({directPartners.length} / 3)
              </h3>
              {directPartners.length === 0 ? (
                <p className="text-xs text-slate-400">Hozircha 1-qatoringizda hamkorlar yo'q.</p>
              ) : (
                <div className="grid sm:grid-cols-3 gap-3">
                  {directPartners.map((p: any) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-xs space-y-1"
                    >
                      <div className="font-semibold text-white">{p.full_name}</div>
                      <div className="text-slate-400 font-mono">{p.phone}</div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-emerald-400 font-semibold">{p.current_level}-daraja</span>
                        <span className="text-slate-400">1-qator: {p.direct_count}/3</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'matrix' && matrix && (
          <MatrixTree nodes={matrix.nodes} depthCounts={matrix.depthCounts} />
        )}

        {tab === 'payouts' && (
          <div className="grid lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="font-bold text-white text-sm mb-3">Mening buyurtmalarim</h3>
              {orders.length === 0 ? (
                <p className="text-xs text-slate-400">Buyurtmalar mavjud emas.</p>
              ) : (
                <div className="space-y-2.5">
                  {orders.map((o: any) => (
                    <div
                      key={o.id}
                      className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">
                          {o.target_level}-daraja • {formatUzs(o.amount_uzs)}
                        </div>
                        <div className="text-slate-400">
                          Oluvchi: {o.recipient_name} {o.routed_to_admin ? '(Bosh Admin)' : ''}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
                          o.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : o.status === 'rejected'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {o.status === 'approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {o.status === 'rejected' && <XCircle className="w-3.5 h-3.5" />}
                        {o.status === 'pending' && <Clock className="w-3.5 h-3.5" />}
                        {o.status === 'approved'
                          ? 'Tasdiqlangan'
                          : o.status === 'rejected'
                          ? 'Rad etilgan'
                          : 'Kutilmoqda'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="font-bold text-white text-sm mb-3">Mengacha kelgan to'lovlar</h3>
              {payouts.length === 0 ? (
                <p className="text-xs text-slate-400">Hozircha kiruvchi to'lovlar yo'q.</p>
              ) : (
                <div className="space-y-2.5">
                  {payouts.map((t: any) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">
                          {t.from_name} ({t.from_code})
                        </div>
                        <div className="text-slate-400">{t.level}-daraja to'lovi</div>
                      </div>
                      <span className="font-bold text-emerald-400">
                        +{formatUzs(t.amount_uzs)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Level Purchase Modal */}
      {buyLevel && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">
              {buyLevel.level}-darajani sotib olish
            </h3>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Summa:</span>
                <span className="font-bold text-emerald-400">{formatUzs(buyLevel.priceUzs)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Oluvchi kurator:</span>
                <span className="font-semibold text-white">
                  {buyLevel.recipient.full_name}
                  {buyLevel.routedToAdmin ? ' (Bosh Admin)' : ''}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-800 space-y-1">
                <div className="text-slate-400">To'lov kartasi:</div>
                <div className="font-mono text-sm font-bold text-white">
                  {settings.payment_card_number || '8600 0000 0000 0000'}
                </div>
                <div className="text-slate-300">{settings.payment_card_holder || 'BOSH ADMIN'}</div>
                <p className="text-slate-400 pt-1">{settings.payment_instructions}</p>
              </div>
            </div>

            <form onSubmit={handleOrderSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  To'lov cheki / izoh (karta oxirgi 4 raqami yoki vaqti)
                </label>
                <input
                  type="text"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="Masalan: 8600**1234 dan 19:25 da o'tkazdim"
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBuyLevel(null)}
                  className="flex-1 rounded-xl border border-slate-700 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {submitting ? 'Yuborilmoqda...' : 'Buyurtma yuborish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
