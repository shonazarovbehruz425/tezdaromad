import React, { useCallback, useEffect, useState } from 'react';
import {
  Shield,
  CheckCircle2,
  XCircle,
  Users,
  Wallet,
  Clock,
  Search,
  Network,
  Ban,
  Unlock,
  Trash2,
  Settings,
  LogOut,
} from 'lucide-react';
import { apiRequest, formatUzs } from '../lib/api';
import { MatrixNode, MatrixTree } from '../components/MatrixTree';
import { VisualOrgTree } from '../components/VisualOrgTree';

interface AdminPanelProps {
  onBack: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onBack }) => {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    localStorage.getItem('mlm_admin_token')
  );
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState<'orders' | 'users' | 'tree' | 'transactions' | 'settings'>('orders');
  const [fullTreeNodes, setFullTreeNodes] = useState<MatrixNode[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [orderFilter, setOrderFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [users, setUsers] = useState<any[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [transactions, setTransactions] = useState<any[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [inspectMatrix, setInspectMatrix] = useState<{
    user: any;
    nodes: MatrixNode[];
    depthCounts: Record<number, { count: number; capacity: number }>;
  } | null>(null);

  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!adminToken) return;
    try {
      const [st, ord, usr, tx, cfg, treeRes] = await Promise.all([
        apiRequest('/api/admin/stats', { tokenType: 'admin' }),
        apiRequest(`/api/admin/orders?status=${orderFilter}`, { tokenType: 'admin' }),
        apiRequest(`/api/admin/users?q=${encodeURIComponent(searchQ)}`, { tokenType: 'admin' }),
        apiRequest('/api/admin/transactions', { tokenType: 'admin' }),
        apiRequest('/api/admin/settings', { tokenType: 'admin' }),
        apiRequest('/api/admin/matrix/full', { tokenType: 'admin' }),
      ]);
      setStats(st);
      setOrders(ord.orders);
      setUsers(usr.users);
      setTransactions(tx.transactions);
      setSettings(cfg.settings);
      setFullTreeNodes(treeRes.nodes || []);
      setError('');
    } catch (err: any) {
      setError(err.message);
      if (err.message.includes('Admin')) {
        localStorage.removeItem('mlm_admin_token');
        setAdminToken(null);
      }
    }
  }, [adminToken, orderFilter, searchQ]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      localStorage.setItem('mlm_admin_token', res.token);
      setAdminToken(res.token);
      setPassword('');
    } catch (err: any) {
      setLoginError(err.message);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await apiRequest(`/api/admin/orders/${id}/approve`, {
        method: 'POST',
        tokenType: 'admin',
        body: JSON.stringify({ adminNote: 'Tasdiqlandi' }),
      });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleReject = async (id: string) => {
    try {
      await apiRequest(`/api/admin/orders/${id}/reject`, {
        method: 'POST',
        tokenType: 'admin',
        body: JSON.stringify({ adminNote: 'To‘lov tasdiqlanmadi' }),
      });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleBlock = async (user: any) => {
    try {
      await apiRequest(`/api/admin/users/${user.id}/block`, {
        method: 'PATCH',
        tokenType: 'admin',
        body: JSON.stringify({ is_blocked: !user.is_blocked }),
      });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteUser = async (user: any) => {
    if (!window.confirm(`${user.full_name} (${user.referral_code}) ni o'chirmoqchimisiz?`)) {
      return;
    }
    try {
      await apiRequest(`/api/admin/users/${user.id}`, {
        method: 'DELETE',
        tokenType: 'admin',
      });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleInspectMatrix = async (user: any) => {
    try {
      const mat = await apiRequest(`/api/admin/users/${user.id}/matrix`, {
        tokenType: 'admin',
      });
      setInspectMatrix({ user, ...mat });
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsSaved(false);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        tokenType: 'admin',
        body: JSON.stringify({ settings }),
      });
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (!adminToken) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-sm w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-amber-400" />
              <h2 className="font-bold text-white">Admin Panelga Kirish</h2>
            </div>
            <button onClick={onBack} className="text-xs text-slate-400 hover:text-white">
              Ortga
            </button>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Admin paroli (`ADMIN_PASSWORD`)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            {loginError && <p className="text-xs text-rose-400">{loginError}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300 transition"
            >
              Kirish
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90 sticky top-0 z-20 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="font-bold text-white flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-amber-400" /> Boshqaruv Paneli
              </h1>
              <p className="text-xs text-slate-400">TezVaHalolDaromad Admin</p>
            </div>
          </div>

          <button
            onClick={() => {
              localStorage.removeItem('mlm_admin_token');
              setAdminToken(null);
            }}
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

        {/* Stats */}
        {stats && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Jami a'zolar</span>
                <Users className="w-4 h-4 text-sky-400" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-white">
                {stats.users.total_users}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Faol (1+ daraja): {stats.users.active_users}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Kutilayotgan to'lovlar</span>
                <Clock className="w-4 h-4 text-amber-400" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-amber-400">
                {stats.orders.pending_orders}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Tasdiqlangan: {stats.orders.approved_orders}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Umumiy aylanma</span>
                <Wallet className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-xl font-extrabold text-emerald-400">
                {formatUzs(stats.transactions.total_volume_uzs)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Bosh Adminga tushgan</span>
                <Shield className="w-4 h-4 text-purple-400" />
              </div>
              <div className="mt-2 text-xl font-extrabold text-white">
                {formatUzs(stats.transactions.admin_routed_uzs)}
              </div>
              {stats.rootAdmin && (
                <p className="text-[11px] text-slate-400 mt-1">
                  Kod: {stats.rootAdmin.referral_code} ({stats.rootAdmin.direct_count}/3)
                </p>
              )}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-800 pb-2 overflow-x-auto whitespace-nowrap">
          {[
            { id: 'orders', label: 'To‘lov buyurtmalari' },
            { id: 'users', label: 'Ishtirokchilar' },
            { id: 'tree', label: 'To‘liq daraxt' },
            { id: 'transactions', label: 'Tranzaksiyalar' },
            { id: 'settings', label: 'Sozlamalar' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
                tab === t.id
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Orders Tab */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="flex gap-2">
              {(['pending', 'approved', 'rejected'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setOrderFilter(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    orderFilter === s
                      ? 'border-amber-400 bg-amber-400/10 text-amber-300'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  {s === 'pending' ? 'Kutilmoqda' : s === 'approved' ? 'Tasdiqlangan' : 'Rad etilgan'}
                </button>
              ))}
            </div>

            {orders.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
                Ushbu bo'limda buyurtmalar yo'q.
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{o.buyer_name}</span>
                        <span className="font-mono text-slate-400">({o.buyer_code})</span>
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300 font-semibold">
                          {o.target_level}-daraja • {formatUzs(o.amount_uzs)}
                        </span>
                      </div>
                      <div className="text-slate-300">
                        Oluvchi kurator: <strong>{o.recipient_name}</strong> ({o.recipient_code})
                        {o.routed_to_admin && (
                          <span className="ml-1.5 text-amber-400 font-semibold">
                            [Zanjir tugagan → Bosh Adminga]
                          </span>
                        )}
                      </div>
                      {o.payment_note && (
                        <div className="text-slate-400">Izoh: {o.payment_note}</div>
                      )}
                    </div>

                    {o.status === 'pending' && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => handleApprove(o.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Tasdiqlash
                        </button>
                        <button
                          onClick={() => handleReject(o.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                        >
                          <XCircle className="w-4 h-4" /> Rad etish
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Users Tab */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Ism, telefon yoki taklif kodi bo'yicha qidirish..."
                className="w-full rounded-xl border border-slate-800 bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="p-3.5">A'zo</th>
                    <th className="p-3.5">Telefon</th>
                    <th className="p-3.5">Kod / Kurator</th>
                    <th className="p-3.5">Daraja</th>
                    <th className="p-3.5">1-qator</th>
                    <th className="p-3.5">Daromad</th>
                    <th className="p-3.5 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-900">
                      <td className="p-3.5">
                        <div className="font-semibold text-white">{u.full_name}</div>
                        {u.is_root_admin && (
                          <span className="text-[10px] text-amber-400 font-semibold">Bosh Admin</span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-slate-300">{u.phone}</td>
                      <td className="p-3.5">
                        <div className="font-mono text-emerald-400">{u.referral_code}</div>
                        <div className="text-slate-500">
                          {u.curator_name ? `← ${u.curator_name}` : 'Root'}
                        </div>
                      </td>
                      <td className="p-3.5 font-semibold">{u.current_level}-daraja</td>
                      <td className="p-3.5">{u.direct_count} / 3</td>
                      <td className="p-3.5 font-semibold text-emerald-400">
                        {formatUzs(u.total_earned)}
                      </td>
                      <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => handleInspectMatrix(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700"
                        >
                          <Network className="w-3.5 h-3.5" /> Daraxt
                        </button>
                        {!u.is_root_admin && (
                          <>
                            <button
                              onClick={() => handleToggleBlock(u)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                                u.is_blocked
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {u.is_blocked ? (
                                <>
                                  <Unlock className="w-3.5 h-3.5" /> Ochish
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3.5 h-3.5" /> Bloklash
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => handleDeleteUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 text-rose-300 hover:bg-rose-500/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> O'chirish
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Full Visual Tree Tab */}
        {tab === 'tree' && <VisualOrgTree nodes={fullTreeNodes} />}

        {/* Transactions Tab */}
        {tab === 'transactions' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="p-3.5">Kimdan</th>
                  <th className="p-3.5">Kimga</th>
                  <th className="p-3.5">Daraja</th>
                  <th className="p-3.5">Summa</th>
                  <th className="p-3.5">Sana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="p-3.5">
                      {t.from_name} <span className="font-mono text-slate-500">({t.from_code})</span>
                    </td>
                    <td className="p-3.5">
                      {t.to_name} <span className="font-mono text-slate-500">({t.to_code})</span>
                      {t.routed_to_admin && (
                        <span className="ml-1.5 text-amber-400">(Admin zanjir)</span>
                      )}
                    </td>
                    <td className="p-3.5">{t.level}-daraja</td>
                    <td className="p-3.5 font-bold text-emerald-400">{formatUzs(t.amount_uzs)}</td>
                    <td className="p-3.5 text-slate-400">
                      {new Date(t.created_at).toLocaleString('uz-UZ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Settings Tab */}
        {tab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            className="max-w-lg rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-4"
          >
            <h3 className="font-bold text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-amber-400" /> To'lov rekvizitlari
            </h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Karta raqami</label>
              <input
                type="text"
                value={settings.payment_card_number || ''}
                onChange={(e) =>
                  setSettings({ ...settings, payment_card_number: e.target.value })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Karta egasi</label>
              <input
                type="text"
                value={settings.payment_card_holder || ''}
                onChange={(e) =>
                  setSettings({ ...settings, payment_card_holder: e.target.value })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">To'lov yo'riqnomasi</label>
              <textarea
                rows={3}
                value={settings.payment_instructions || ''}
                onChange={(e) =>
                  setSettings({ ...settings, payment_instructions: e.target.value })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300"
              >
                Saqlash
              </button>
              {settingsSaved && (
                <span className="text-xs text-emerald-400">Sozlamalar saqlandi!</span>
              )}
            </div>
          </form>
        )}
      </main>

      {/* Matrix Inspector Modal */}
      {inspectMatrix && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-4xl w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-scale-in">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white">
                  {inspectMatrix.user.full_name} ({inspectMatrix.user.referral_code}) — Jamoa daraxti
                </h3>
              </div>
              <button
                onClick={() => setInspectMatrix(null)}
                className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800"
              >
                Yopish
              </button>
            </div>
            <MatrixTree nodes={inspectMatrix.nodes} depthCounts={inspectMatrix.depthCounts} />
          </div>
        </div>
      )}
    </div>
  );
};
