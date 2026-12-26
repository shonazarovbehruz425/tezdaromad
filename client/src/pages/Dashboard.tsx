import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Check,
  LogOut,
  ArrowUpCircle,
  Clock,
  CheckCircle2,
  XCircle,
  CreditCard,
  UserPlus,
  MessageCircle,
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

  // Payout card state
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardSaved, setCardSaved] = useState(false);

  // Team requests state ("Yangi jamoa topish")
  const [teamRequests, setTeamRequests] = useState<{ incoming: any[]; outgoing: any[] }>({
    incoming: [],
    outgoing: [],
  });
  const [findingTeam, setFindingTeam] = useState(false);

  // Order modal state
  const [buyLevel, setBuyLevel] = useState<any>(null);
  const [paymentNote, setPaymentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [dash, mat, reqs] = await Promise.all([
        apiRequest('/api/user/dashboard', { tokenType: 'user' }),
        apiRequest('/api/user/matrix', { tokenType: 'user' }),
        apiRequest('/api/user/team-requests', { tokenType: 'user' }),
      ]);
      setData(dash);
      setMatrix(mat);
      setTeamRequests(reqs);
      setCardNumber(dash.user.payout_card || '');
      setCardHolder(dash.user.payout_card_holder || '');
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
    setTimeout(() => setCopied(null), 1800);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCardSaved(false);
    try {
      await apiRequest('/api/user/payout-card', {
        method: 'PUT',
        tokenType: 'user',
        body: JSON.stringify({ payout_card: cardNumber, payout_card_holder: cardHolder }),
      });
      setCardSaved(true);
      setTimeout(() => setCardSaved(false), 2000);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleFindTeam = async () => {
    setFindingTeam(true);
    setError('');
    try {
      await apiRequest('/api/user/team-requests/find', {
        method: 'POST',
        tokenType: 'user',
      });
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setFindingTeam(false);
    }
  };

  const handleAcceptTeamRequest = async (id: string) => {
    setError('');
    try {
      await apiRequest(`/api/user/team-requests/${id}/accept`, {
        method: 'POST',
        tokenType: 'user',
      });
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRejectTeamRequest = async (id: string) => {
    setError('');
    try {
      await apiRequest(`/api/user/team-requests/${id}/reject`, {
        method: 'POST',
        tokenType: 'user',
      });
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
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
        body: JSON.stringify({ targetLevel: buyLevel.level, paymentNote }),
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
      <div className="min-h-screen bg-[#090d16] flex items-center justify-center text-sm text-slate-400">
        Yuklanmoqda...
      </div>
    );
  }

  if (!data) return null;

  const { user, directPartners, levelTargets, orders, payouts, settings, inviteLinks, matrixSummary } = data;
  const hasPendingOrder = orders.some((o: any) => o.status === 'pending');

  const getRecipientCard = (item: any) => {
    if (item.recipient.payout_card) {
      return {
        number: item.recipient.payout_card,
        holder: item.recipient.payout_card_holder || item.recipient.full_name,
      };
    }
    return {
      number: settings.payment_card_number || '8600 0000 0000 0000',
      holder: settings.payment_card_holder || 'BOSH ADMIN',
    };
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      <header className="border-b border-white/5 bg-[#090d16]/90 sticky top-0 z-20 backdrop-blur">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.svg" alt="TezVaHalolDaromad" className="w-9 h-9 rounded-xl shadow-md" />
            <div>
              <div className="font-bold text-white text-sm">{user.full_name}</div>
              <div className="text-[11px] text-slate-400 font-mono">
                {user.phone} • {user.referral_code}
              </div>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Chiqish
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-5 py-5 sm:py-7 space-y-5 sm:space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* 4 Clean KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-fade-up">
          <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 hover:border-emerald-500/30 hover:-translate-y-0.5 transition">
            <div className="text-xs text-slate-400">Daraja</div>
            <div className="mt-1.5 text-2xl font-extrabold text-white">{user.current_level} / 5</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 hover:border-emerald-500/30 hover:-translate-y-0.5 transition">
            <div className="text-xs text-slate-400">1-qator</div>
            <div className="mt-1.5 text-2xl font-extrabold text-white">{user.direct_count} / 3</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 hover:border-emerald-500/30 hover:-translate-y-0.5 transition">
            <div className="text-xs text-slate-400">Jamoa</div>
            <div className="mt-1.5 text-2xl font-extrabold text-white">
              {matrixSummary.totalTeam} <span className="text-xs font-normal text-slate-500">/ 363</span>
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 hover:border-emerald-500/30 hover:-translate-y-0.5 transition">
            <div className="text-xs text-slate-400">Daromad</div>
            <div className="mt-1.5 text-xl font-extrabold text-emerald-400 tabular-nums">
              {formatUzs(user.total_earned)}
            </div>
          </div>
        </div>

        {/* Invite + Payout Card Row */}
        <div className="grid md:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-slate-400">Taklif kodingiz ({user.direct_count}/3)</div>
              <div className="font-mono font-bold text-white text-sm mt-0.5">{user.referral_code}</div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                onClick={() =>
                  copyText(
                    `${window.location.origin}/?ref=${user.referral_code}`,
                    'web'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition"
              >
                {copied === 'web' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Taklif havola
              </button>
              <button
                onClick={() => copyText(user.referral_code, 'code')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 transition"
              >
                {copied === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Kod
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSaveCard}
            className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 flex flex-col sm:flex-row sm:items-center gap-2"
          >
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />
              <input
                type="text"
                value={cardNumber}
                onChange={(e) => setCardNumber(e.target.value)}
                placeholder="Kartangiz: 8600 ...."
                className="flex-1 min-w-0 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-xs text-white font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={cardHolder}
                onChange={(e) => setCardHolder(e.target.value)}
                placeholder="Karta egasi"
                className="flex-1 sm:w-28 min-w-0 rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 shrink-0"
              >
                {cardSaved ? '✓' : 'Saqlash'}
              </button>
            </div>
          </form>
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-white/5 pb-2 overflow-x-auto">
          {[
            { id: 'levels', label: 'Darajalar' },
            { id: 'matrix', label: 'Jamoam' },
            { id: 'payouts', label: 'Tarix' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
                tab === t.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'levels' && (
          <div key="levels" className="space-y-5 animate-fade-up">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {levelTargets.map((item: any) => {
                const isOwned = user.current_level >= item.level;
                const isNext = user.current_level + 1 === item.level;
                return (
                  <div
                    key={item.level}
                    className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${
                      isOwned
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : isNext
                        ? 'border-amber-400/40 bg-[#0f1623]'
                        : 'border-white/5 bg-[#0f1623]/50 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{item.level}-daraja</span>
                        {isOwned && <span className="text-emerald-400 font-semibold">Faol</span>}
                      </div>
                      <div className="mt-1.5 text-xl font-extrabold text-white tabular-nums">
                        {formatUzs(item.priceUzs)}
                      </div>
                      <div className="mt-2.5 text-xs text-slate-400">
                        Kurator:{' '}
                        <span className="text-slate-200 font-medium">
                          {item.recipient.full_name}
                          {item.routedToAdmin ? ' (Admin)' : ''}
                        </span>
                      </div>
                    </div>

                    {isNext ? (
                      <button
                        disabled={hasPendingOrder}
                        onClick={() => setBuyLevel(item)}
                        className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition flex items-center justify-center gap-1.5"
                      >
                        <ArrowUpCircle className="w-4 h-4" />
                        {hasPendingOrder ? 'Kutilmoqda...' : 'Sotib olish'}
                      </button>
                    ) : isOwned ? (
                      <div className="text-xs text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ochilgan
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500">Yopiq</div>
                    )}
                  </div>
                );
              })}
            </div>

            {directPartners.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4">
                <div className="text-xs font-semibold text-slate-400 mb-3">
                  1-qator hamkorlar ({directPartners.length}/3)
                </div>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  {directPartners.map((p: any) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-white/5 bg-black/25 p-3 text-xs flex items-center justify-between"
                    >
                      <div>
                        <div className="font-semibold text-white">{p.full_name}</div>
                        <div className="text-slate-400 font-mono text-[11px]">{p.phone}</div>
                      </div>
                      <span className="text-emerald-400 font-semibold">{p.current_level}-d</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'matrix' && matrix && (
          <div key="matrix" className="space-y-5 animate-fade-up">
            {/* Find New Team Action Bar */}
            <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-white">Yangi jamoa topish</div>
                <div className="text-xs text-slate-400">
                  Bo‘sh joyi bor hamkorga so‘rov yuboring va Telegramda bog‘laning
                </div>
              </div>
              <button
                type="button"
                disabled={findingTeam}
                onClick={handleFindTeam}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                {findingTeam ? 'Qidirilmoqda...' : 'Yangi jamoa topish'}
              </button>
            </div>

            {/* Incoming Requests (People wanting to join me) */}
            {teamRequests.incoming.filter((r) => r.status === 'pending').length > 0 && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2.5">
                <div className="text-xs font-semibold text-amber-300">
                  Sizga kelgan jamoa so‘rovlari
                </div>
                {teamRequests.incoming
                  .filter((r) => r.status === 'pending')
                  .map((r) => {
                    const tgLink = r.telegram_username
                      ? `https://t.me/${r.telegram_username}`
                      : r.telegram_id
                      ? `tg://user?id=${r.telegram_id}`
                      : null;
                    return (
                      <div
                        key={r.id}
                        className="rounded-xl border border-white/10 bg-black/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">{r.full_name}</div>
                          <div className="text-slate-400 font-mono">{r.phone}</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {tgLink && (
                            <a
                              href={tgLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-sky-300 hover:bg-sky-500/30"
                            >
                              <MessageCircle className="w-3.5 h-3.5" /> Telegram
                            </a>
                          )}
                          <button
                            onClick={() => handleAcceptTeamRequest(r.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 font-bold text-slate-950 hover:bg-emerald-400"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Qabul qilish
                          </button>
                          <button
                            onClick={() => handleRejectTeamRequest(r.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1.5 font-semibold text-rose-300 hover:bg-rose-500/30"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Rad etish
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* Outgoing Requests (Matched partners I can message on Telegram) */}
            {teamRequests.outgoing.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-400">
                  Yuborilgan so‘rovlar
                </div>
                {teamRequests.outgoing.map((r) => {
                  const tgLink = r.telegram_username
                    ? `https://t.me/${r.telegram_username}`
                    : r.telegram_id
                    ? `tg://user?id=${r.telegram_id}`
                    : null;
                  return (
                    <div
                      key={r.id}
                      className="rounded-xl border border-white/5 bg-black/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-white">
                          {r.full_name}{' '}
                          <span className="text-slate-400 font-normal">({r.direct_count}/3)</span>
                        </div>
                        <div className="text-slate-400">
                          Holat:{' '}
                          {r.status === 'accepted'
                            ? 'Qabul qilindi'
                            : r.status === 'rejected'
                            ? 'Rad etildi'
                            : 'Kutilmoqda'}
                        </div>
                      </div>
                      {tgLink && r.status === 'pending' && (
                        <a
                          href={tgLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 font-semibold text-sky-300 hover:bg-sky-500/30 self-start sm:self-auto"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Telegramda yozish
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <MatrixTree nodes={matrix.nodes} depthCounts={matrix.depthCounts} />
          </div>
        )}

        {tab === 'payouts' && (
          <div key="payouts" className="grid lg:grid-cols-2 gap-4 animate-fade-up">
            <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-400">Buyurtmalar</div>
              {orders.length === 0 ? (
                <p className="text-xs text-slate-500">Bo‘sh</p>
              ) : (
                orders.map((o: any) => (
                  <div
                    key={o.id}
                    className="rounded-xl border border-white/5 bg-black/25 p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {o.target_level}-daraja • {formatUzs(o.amount_uzs)}
                      </div>
                      <div className="text-slate-400">{o.recipient_name}</div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                        o.status === 'approved'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : o.status === 'rejected'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {o.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                      {o.status === 'rejected' && <XCircle className="w-3 h-3" />}
                      {o.status === 'pending' && <Clock className="w-3 h-3" />}
                      {o.status === 'approved'
                        ? 'Tasdiqlandi'
                        : o.status === 'rejected'
                        ? 'Rad etildi'
                        : 'Kutilmoqda'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0f1623] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-slate-400">Tushumlar</div>
              {payouts.length === 0 ? (
                <p className="text-xs text-slate-500">Bo‘sh</p>
              ) : (
                payouts.map((t: any) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-white/5 bg-black/25 p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">{t.from_name}</div>
                      <div className="text-slate-400">{t.level}-daraja</div>
                    </div>
                    <span className="font-bold text-emerald-400">+{formatUzs(t.amount_uzs)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {/* Level Purchase Modal */}
      {buyLevel && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-2xl border border-white/10 bg-[#0f1623] p-6 space-y-4 animate-scale-in">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white">{buyLevel.level}-daraja to‘lovi</h3>
              <span className="font-bold text-emerald-400 text-sm">
                {formatUzs(buyLevel.priceUzs)}
              </span>
            </div>

            {(() => {
              const card = getRecipientCard(buyLevel);
              return (
                <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 text-xs space-y-1.5">
                  <div className="text-slate-400">
                    Oluvchi: <span className="text-white font-semibold">{buyLevel.recipient.full_name}</span>
                  </div>
                  <div className="font-mono text-sm font-bold text-white">{card.number}</div>
                  <div className="text-slate-400">{card.holder}</div>
                </div>
              );
            })()}

            <form onSubmit={handleOrderSubmit} className="space-y-3">
              <input
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="Chek izohi (karta oxirgi 4 raqami)"
                required
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBuyLevel(null)}
                  className="flex-1 rounded-xl border border-white/10 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/5"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {submitting ? 'Yuborilmoqda...' : 'Yuborish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
