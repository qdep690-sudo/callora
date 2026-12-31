'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BadgeCheck,
  Banknote,
  Coins,
  Download,
  IndianRupee,
  Lock,
  PhoneCall,
  Settings,
  Shield,
  Unlock,
  Users,
} from 'lucide-react';
import { API_URL, apiFetch, formatDuration, formatInr, getAccessToken } from '@/lib/api';
import { useAuth } from '@/components/providers';

export default function AdminDashboardPage() {
  const { user, toast } = useAuth();
  const [tab, setTab] = useState<'overview' | 'influencers' | 'users' | 'finance' | 'payouts' | 'packages' | 'calls' | 'settings'>('overview');
  const [dash, setDash] = useState<any>(null);
  const [influencers, setInfluencers] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [finance, setFinance] = useState<any>(null);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [packages, setPackages] = useState<any[]>([]);
  const [calls, setCalls] = useState<any[]>([]);
  const [settings, setSettings] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [globalCommission, setGlobalCommission] = useState(30);
  const [newPkg, setNewPkg] = useState({ name: '', priceInr: 299, baseCoins: 300, bonusCoins: 50, promoTag: '' });

  const loadAll = useCallback(async () => {
    if (!user || user.role !== 'ADMIN') return;
    try {
      const [d, infs, us, fin, pay, pkgs, cls, sets, logs] = await Promise.all([
        apiFetch('/admin/dashboard'),
        apiFetch('/admin/influencers'),
        apiFetch('/admin/users'),
        apiFetch('/admin/transactions'),
        apiFetch('/admin/payouts'),
        apiFetch('/admin/packages'),
        apiFetch('/admin/calls'),
        apiFetch('/admin/settings'),
        apiFetch('/admin/audit-logs'),
      ]);
      setDash(d);
      setInfluencers(infs || []);
      setUsers(us || []);
      setFinance(fin);
      setPayouts(pay || []);
      setPackages(pkgs || []);
      setCalls(cls || []);
      setSettings(sets || []);
      setAuditLogs(logs || []);
      const comm = sets?.find((s: any) => s.key === 'default_platform_commission_pct');
      if (comm) setGlobalCommission(Number(comm.value));
    } catch (e: any) {
      toast({ title: 'Admin load error', message: e.message, variant: 'error' });
    }
  }, [user, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const approveInf = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    await apiFetch(`/admin/influencers/${id}/approve`, { method: 'PUT', body: JSON.stringify({ status, isVerified: status === 'APPROVED' }) });
    toast({ title: `Influencer ${status}`, variant: 'success' });
    loadAll();
  };

  const toggleLock = async (inf: any) => {
    await apiFetch(`/admin/influencers/${inf.id}/override`, { method: 'PUT', body: JSON.stringify({ pricingLocked: !inf.pricingLocked }) });
    toast({ title: `Pricing ${inf.pricingLocked ? 'unlocked' : 'locked'}`, variant: 'success' });
    loadAll();
  };

  const overrideRate = async (inf: any) => {
    const val = window.prompt(`Override calling rate for ${inf.username} (coins/min):`, String(inf.coinsPerMinute));
    if (!val) return;
    await apiFetch(`/admin/influencers/${inf.id}/override`, { method: 'PUT', body: JSON.stringify({ coinsPerMinute: Number(val), reason: 'Admin rate override' }) });
    toast({ title: 'Rate overridden', variant: 'success' });
    loadAll();
  };

  const toggleUserStatus = async (u: any) => {
    const next = u.status === 'BLOCKED' ? 'ACTIVE' : 'BLOCKED';
    await apiFetch(`/admin/users/${u.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    toast({ title: `User set to ${next}`, variant: 'success' });
    loadAll();
  };

  const updatePayout = async (id: string, status: 'APPROVED' | 'PAID' | 'REJECTED') => {
    await apiFetch(`/admin/payouts/${id}/approve`, { method: 'PUT', body: JSON.stringify({ status, referenceNumber: status === 'PAID' ? `UTR-${Date.now()}` : undefined }) });
    toast({ title: `Payout marked ${status}`, variant: 'success' });
    loadAll();
  };

  const saveGlobalCommission = async () => {
    await apiFetch('/admin/commission', { method: 'PUT', body: JSON.stringify({ globalCommissionPct: Number(globalCommission) }) });
    toast({ title: `Global commission set to ${globalCommission}%`, variant: 'success' });
    loadAll();
  };

  const createPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/packages', { method: 'POST', body: JSON.stringify({ ...newPkg, priceInr: Number(newPkg.priceInr), baseCoins: Number(newPkg.baseCoins), bonusCoins: Number(newPkg.bonusCoins) }) });
    setNewPkg({ name: '', priceInr: 299, baseCoins: 300, bonusCoins: 50, promoTag: '' });
    toast({ title: 'Package created!', variant: 'success' });
    loadAll();
  };

  const downloadCsv = async () => {
    const token = getAccessToken();
    const res = await fetch(`${API_URL}/admin/transactions/export`, { headers: { Authorization: `Bearer ${token}` } });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'callora-transactions.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <Shield className="mx-auto h-12 w-12 text-indigo-500 mb-3" />
        <h1 className="text-2xl font-bold">Super Admin Console</h1>
        <p className="text-sm text-[rgb(var(--fg-muted))] mt-2">Admin access required.</p>
        <Link href="/login" className="btn-primary mt-6">Sign In</Link>
      </div>
    );
  }

  const k = dash?.kpis;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold flex items-center gap-2"><Shield className="h-7 w-7 text-indigo-500" /> Super Admin Dashboard</h1>
          <p className="text-xs text-[rgb(var(--fg-muted))] mt-1">Manage creators, approvals, commissions, pricing limits, payments, payouts & analytics.</p>
        </div>
        <button onClick={downloadCsv} className="btn-secondary text-xs">
          <Download className="h-4 w-4" /> Export CSV Report
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[rgb(var(--border))]">
        {[
          { key: 'overview', label: 'Analytics' },
          { key: 'influencers', label: `Influencers (${influencers.length})` },
          { key: 'users', label: `Users (${users.length})` },
          { key: 'finance', label: 'Finance & Ledger' },
          { key: 'payouts', label: `Payouts (${payouts.filter((p) => p.status === 'PENDING').length})` },
          { key: 'packages', label: 'Recharge Packages' },
          { key: 'calls', label: 'Call Monitor' },
          { key: 'settings', label: 'Settings & Logs' },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as any)}
            className={`shrink-0 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
              tab === t.key ? 'border-indigo-500 text-indigo-500 bg-indigo-500/5' : 'border-transparent text-[rgb(var(--fg-muted))]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW + CHARTS */}
      {tab === 'overview' && k && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat title="Recharge Revenue" value={formatInr(k.totalRechargeRevenueInr)} sub={`Net cash: ${formatInr(k.netCashRevenueInr)}`} icon={IndianRupee} />
            <Stat title="Coins Sold / Consumed" value={`${k.totalCoinsSold} / ${k.totalCoinsConsumed}`} sub={`Platform cut: ${k.totalPlatformCommissionCoins} coins`} icon={Coins} />
            <Stat title="Creators / Online" value={`${k.totalInfluencers} / ${k.onlineInfluencers}`} sub={`${k.pendingInfluencers} awaiting approval`} icon={Users} />
            <Stat title="Pending Payouts" value={formatInr(k.pendingPayoutsInr)} sub={`${k.pendingPayoutsCount} request(s)`} icon={Banknote} />
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h3 className="font-bold text-sm mb-4">Daily Recharge Revenue (INR)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dash.trends}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="revenueInr" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="font-bold text-sm mb-4">Daily Call Volume & Coins Consumed</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dash.trends}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="coinsSpent" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INFLUENCERS */}
      {tab === 'influencers' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
              <tr>
                <th className="p-3 text-left">Creator</th>
                <th className="p-3 text-right">Rate</th>
                <th className="p-3 text-center">Approval</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--border))]">
              {influencers.map((inf) => (
                <tr key={inf.id}>
                  <td className="p-3">
                    <div className="flex items-center gap-2 font-semibold">
                      {inf.profile?.stageName || inf.username}
                      {inf.isVerified && <BadgeCheck className="h-4 w-4 text-indigo-500" />}
                    </div>
                    <p className="text-xs text-[rgb(var(--fg-muted))]">@{inf.username} · {inf.user?.email}</p>
                  </td>
                  <td className="p-3 text-right font-bold text-amber-500">{inf.coinsPerMinute} coins/min</td>
                  <td className="p-3 text-center">
                    <span className={`badge ${inf.approvalStatus === 'APPROVED' ? 'bg-emerald-500/15 text-emerald-500' : inf.approvalStatus === 'PENDING' ? 'bg-amber-500/15 text-amber-500' : 'bg-rose-500/15 text-rose-500'}`}>
                      {inf.approvalStatus}
                    </span>
                  </td>
                  <td className="p-3 text-center text-xs">{inf.isOnline ? '🟢 Online' : '⚫ Offline'}</td>
                  <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                    {inf.approvalStatus !== 'APPROVED' && (
                      <button onClick={() => approveInf(inf.id, 'APPROVED')} className="btn-primary !py-1 !px-2.5 text-xs">Approve</button>
                    )}
                    {inf.approvalStatus === 'PENDING' && (
                      <button onClick={() => approveInf(inf.id, 'REJECTED')} className="btn-secondary !py-1 !px-2.5 text-xs text-rose-500">Reject</button>
                    )}
                    <button onClick={() => overrideRate(inf)} className="btn-secondary !py-1 !px-2.5 text-xs">Rate</button>
                    <button onClick={() => toggleLock(inf)} className="btn-ghost !p-1.5" title="Lock/Unlock pricing">
                      {inf.pricingLocked ? <Lock className="h-3.5 w-3.5 text-rose-500" /> : <Unlock className="h-3.5 w-3.5" />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* USERS */}
      {tab === 'users' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
              <tr>
                <th className="p-3 text-left">User</th>
                <th className="p-3 text-center">Role</th>
                <th className="p-3 text-right">Wallet</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--border))]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3">
                    <p className="font-semibold">{u.profile?.fullName || 'User'}</p>
                    <p className="text-xs text-[rgb(var(--fg-muted))]">{u.email || u.phone}</p>
                  </td>
                  <td className="p-3 text-center"><span className="badge bg-indigo-500/15 text-indigo-400">{u.role}</span></td>
                  <td className="p-3 text-right font-bold text-amber-500">{u.wallet?.balanceCoins ?? 0}</td>
                  <td className="p-3 text-center"><span className={`badge ${u.status === 'ACTIVE' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'}`}>{u.status}</span></td>
                  <td className="p-3 text-right">
                    {u.role !== 'ADMIN' && (
                      <button onClick={() => toggleUserStatus(u)} className="btn-secondary !py-1 !px-2.5 text-xs">
                        {u.status === 'BLOCKED' ? 'Unblock' : 'Block'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* FINANCE */}
      {tab === 'finance' && finance && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
              <tr>
                <th className="p-3 text-left">Receipt</th>
                <th className="p-3 text-left">Customer</th>
                <th className="p-3 text-right">Gross INR</th>
                <th className="p-3 text-right">GST</th>
                <th className="p-3 text-right">Fee</th>
                <th className="p-3 text-right">Net Cash</th>
                <th className="p-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--border))]">
              {finance.paymentOrders.map((o: any) => (
                <tr key={o.id}>
                  <td className="p-3 font-mono text-xs">{o.receiptNumber}</td>
                  <td className="p-3">{o.user?.email}</td>
                  <td className="p-3 text-right font-semibold">{formatInr(o.amountInr)}</td>
                  <td className="p-3 text-right text-xs">{formatInr(o.taxInr)}</td>
                  <td className="p-3 text-right text-xs">{formatInr(o.gatewayFeeInr)}</td>
                  <td className="p-3 text-right font-bold text-emerald-500">{formatInr(o.netCashInr)}</td>
                  <td className="p-3 text-center"><span className="badge bg-emerald-500/15 text-emerald-500">{o.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* PAYOUTS */}
      {tab === 'payouts' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
              <tr>
                <th className="p-3 text-left">Influencer</th>
                <th className="p-3 text-right">Coins</th>
                <th className="p-3 text-right">Net Payout</th>
                <th className="p-3 text-left">Bank</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--border))]">
              {payouts.map((p) => (
                <tr key={p.id}>
                  <td className="p-3 font-semibold">{p.influencer?.profile?.stageName || p.influencer?.username}</td>
                  <td className="p-3 text-right">{p.coinsRequested}</td>
                  <td className="p-3 text-right font-bold">{formatInr(p.netPayoutInr)}</td>
                  <td className="p-3 text-xs">{p.bankAccount?.bankName} ••••{p.bankAccount?.accountNumberLast4}</td>
                  <td className="p-3 text-center"><span className="badge bg-amber-500/15 text-amber-500">{p.status}</span></td>
                  <td className="p-3 text-right space-x-1.5">
                    {p.status === 'PENDING' && (
                      <>
                        <button onClick={() => updatePayout(p.id, 'PAID')} className="btn-primary !py-1 !px-2.5 text-xs">Mark Paid</button>
                        <button onClick={() => updatePayout(p.id, 'REJECTED')} className="btn-secondary !py-1 !px-2.5 text-xs text-rose-500">Reject</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* PACKAGES */}
      {tab === 'packages' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
                <tr>
                  <th className="p-3 text-left">Name</th>
                  <th className="p-3 text-right">Price</th>
                  <th className="p-3 text-right">Base + Bonus</th>
                  <th className="p-3 text-center">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--border))]">
                {packages.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-semibold">{p.name}</td>
                    <td className="p-3 text-right">{formatInr(p.priceInr)}</td>
                    <td className="p-3 text-right">{p.baseCoins} + {p.bonusCoins}</td>
                    <td className="p-3 text-center">{p.isActive ? '✅' : '⛔'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form onSubmit={createPackage} className="card p-5 space-y-3">
            <h3 className="font-bold">Create Recharge Package</h3>
            <input required value={newPkg.name} onChange={(e) => setNewPkg({ ...newPkg, name: e.target.value })} placeholder="Package Name" className="input-field" />
            <input type="number" required value={newPkg.priceInr} onChange={(e) => setNewPkg({ ...newPkg, priceInr: Number(e.target.value) })} placeholder="Price INR" className="input-field" />
            <input type="number" required value={newPkg.baseCoins} onChange={(e) => setNewPkg({ ...newPkg, baseCoins: Number(e.target.value) })} placeholder="Base Coins" className="input-field" />
            <input type="number" value={newPkg.bonusCoins} onChange={(e) => setNewPkg({ ...newPkg, bonusCoins: Number(e.target.value) })} placeholder="Bonus Coins" className="input-field" />
            <input value={newPkg.promoTag} onChange={(e) => setNewPkg({ ...newPkg, promoTag: e.target.value })} placeholder="Promo Tag (optional)" className="input-field" />
            <button type="submit" className="btn-primary w-full">Create Package</button>
          </form>
        </div>
      )}

      {/* CALL MONITOR */}
      {tab === 'calls' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
              <tr>
                <th className="p-3 text-left">User</th>
                <th className="p-3 text-left">Influencer</th>
                <th className="p-3 text-right">Rate</th>
                <th className="p-3 text-right">Duration</th>
                <th className="p-3 text-right">Coins</th>
                <th className="p-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--border))]">
              {calls.map((c) => (
                <tr key={c.id}>
                  <td className="p-3">{c.user?.profile?.fullName || c.user?.email}</td>
                  <td className="p-3 font-medium">{c.influencer?.profile?.stageName || c.influencer?.username}</td>
                  <td className="p-3 text-right">{c.agreedCoinsPerMinute}/min</td>
                  <td className="p-3 text-right font-mono text-xs">{formatDuration(c.billableSeconds)}</td>
                  <td className="p-3 text-right font-bold text-amber-500">{c.totalCoinsCharged}</td>
                  <td className="p-3 text-center"><span className="badge bg-slate-500/15">{c.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SETTINGS & AUDIT LOGS */}
      {tab === 'settings' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="card p-6 space-y-4">
            <h3 className="font-bold flex items-center gap-2"><Settings className="h-4 w-4 text-indigo-500" /> Platform Commission & Controls</h3>
            <div className="flex gap-2">
              <input type="number" min={0} max={90} value={globalCommission} onChange={(e) => setGlobalCommission(Number(e.target.value))} className="input-field" />
              <button onClick={saveGlobalCommission} className="btn-primary shrink-0">Save %</button>
            </div>
            <div className="divide-y divide-[rgb(var(--border))] text-xs">
              {settings.map((s) => (
                <div key={s.id} className="py-2.5 flex justify-between gap-4">
                  <span className="font-mono text-[rgb(var(--fg-muted))]">{s.key}</span>
                  <span className="font-bold">{String(s.value)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-6">
            <h3 className="font-bold mb-3">Recent Audit Logs</h3>
            <div className="divide-y divide-[rgb(var(--border))] text-xs max-h-96 overflow-y-auto">
              {auditLogs.map((l) => (
                <div key={l.id} className="py-2.5">
                  <p className="font-semibold">{l.action} <span className="text-[rgb(var(--fg-muted))] font-normal">({l.entityType})</span></p>
                  <p className="text-[rgb(var(--fg-muted))]">{l.actor?.email || 'system'} · {new Date(l.createdAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ title, value, sub, icon: Icon }: any) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between text-xs text-[rgb(var(--fg-muted))]">
        <span>{title}</span>
        <Icon className="h-4 w-4 text-indigo-500" />
      </div>
      <p className="mt-2 text-2xl font-extrabold">{value}</p>
      <p className="text-[11px] text-[rgb(var(--fg-muted))] mt-0.5">{sub}</p>
    </div>
  );
}
