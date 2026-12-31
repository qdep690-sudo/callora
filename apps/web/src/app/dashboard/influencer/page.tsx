'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  Banknote,
  Calendar,
  Coins,
  Compass,
  Copy,
  ExternalLink,
  IndianRupee,
  Link2,
  PhoneCall,
  Plus,
  Share2,
  Star,
  TrendingUp,
  User,
  Wallet,
} from 'lucide-react';
import { apiFetch, formatDuration, formatInr } from '@/lib/api';
import { useAuth } from '@/components/providers';
import {
  DASHBOARD_INFLUENCER_TOUR_STEPS,
  InfluencerTour,
} from '@/components/influencer-tour';
import { AvailabilityManager } from '@/components/availability-manager';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function InfluencerDashboardPage() {
  const { user, toast, refreshUser } = useAuth();
  const [tab, setTab] = useState<'overview' | 'pricing' | 'profile' | 'availability' | 'earnings' | 'payouts'>('overview');
  const [dash, setDash] = useState<any>(null);
  const [earnings, setEarnings] = useState<any>(null);
  const [banks, setBanks] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tourOpen, setTourOpen] = useState(false);
  const [shareTag, setShareTag] = useState('');
  const [generatedLink, setGeneratedLink] = useState('');

  // Pricing form
  const [newRate, setNewRate] = useState(25);
  const [minMins, setMinMins] = useState(1);
  const [maxMins, setMaxMins] = useState(60);
  const [rateReason, setRateReason] = useState('');

  // Profile form
  const [stageName, setStageName] = useState('');
  const [tagline, setTagline] = useState('');
  const [bio, setBio] = useState('');
  const [languages, setLanguages] = useState('');

  // Bank & Payout form
  const [bankForm, setBankForm] = useState({ accountHolderName: '', bankName: '', accountNumber: '', ifscCode: '', upiId: '', panNumber: '' });
  const [selectedBankId, setSelectedBankId] = useState('');
  const [payoutCoins, setPayoutCoins] = useState(500);

  const loadAll = useCallback(async () => {
    if (!user || user.role !== 'INFLUENCER') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [d, e, b, p] = await Promise.all([
        apiFetch('/influencers/me/dashboard'),
        apiFetch('/influencer/earnings'),
        apiFetch('/influencer/bank-accounts'),
        apiFetch('/influencer/payouts'),
      ]);
      setDash(d);
      setEarnings(e);
      setBanks(b || []);
      setPayouts(p || []);
      if (b?.length && !selectedBankId) setSelectedBankId(b[0].id);

      setNewRate(d.influencer.coinsPerMinute);
      setMinMins(d.influencer.minCallMinutes);
      setMaxMins(d.influencer.maxCallMinutes);
      setStageName(d.influencer.profile?.stageName || '');
      setTagline(d.influencer.profile?.tagline || '');
      setBio(d.influencer.profile?.bio || '');
      setLanguages((d.influencer.profile?.languages || ['English']).join(', '));
    } catch (err: any) {
      toast({ title: 'Dashboard load error', message: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [user, selectedBankId, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleOnline = async (field: 'isOnline' | 'isAvailable', value: boolean) => {
    try {
      await apiFetch('/influencers/availability', {
        method: 'PUT',
        body: JSON.stringify({ [field]: value }),
      });
      toast({ title: `${field === 'isOnline' ? (value ? 'You are now Online!' : 'You are now Offline') : (value ? 'Available for calls' : 'Paused')}`, variant: 'success' });
      loadAll();
      refreshUser();
    } catch (e: any) {
      toast({ title: 'Update failed', message: e.message, variant: 'error' });
    }
  };

  const savePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/influencers/pricing', {
        method: 'PUT',
        body: JSON.stringify({ coinsPerMinute: Number(newRate), minCallMinutes: Number(minMins), maxCallMinutes: Number(maxMins), reason: rateReason }),
      });
      toast({ title: 'Calling rate updated!', message: res.note, variant: 'success' });
      setRateReason('');
      loadAll();
      refreshUser();
    } catch (err: any) {
      toast({ title: 'Pricing update failed', message: err.message, variant: 'error' });
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/influencers/profile', {
        method: 'PUT',
        body: JSON.stringify({
          stageName,
          tagline,
          bio,
          languages: languages.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      toast({ title: 'Profile updated!', variant: 'success' });
      loadAll();
    } catch (err: any) {
      toast({ title: 'Profile update failed', message: err.message, variant: 'error' });
    }
  };

  const addBank = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch('/influencer/bank-accounts', { method: 'POST', body: JSON.stringify(bankForm) });
      setBankForm({ accountHolderName: '', bankName: '', accountNumber: '', ifscCode: '', upiId: '', panNumber: '' });
      setSelectedBankId(created.id);
      toast({ title: 'Bank account saved securely!', variant: 'success' });
      loadAll();
    } catch (err: any) {
      toast({ title: 'Bank error', message: err.message, variant: 'error' });
    }
  };

  const requestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/influencer/payouts/request', {
        method: 'POST',
        body: JSON.stringify({ bankAccountId: selectedBankId, coinsRequested: Number(payoutCoins) }),
      });
      toast({ title: 'Payout requested!', message: 'Submitted for admin approval.', variant: 'success' });
      loadAll();
    } catch (err: any) {
      toast({ title: 'Payout error', message: err.message, variant: 'error' });
    }
  };

  if (!user || user.role !== 'INFLUENCER') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Creator Dashboard</h1>
        <p className="text-sm text-[rgb(var(--fg-muted))] mt-2">Sign in with an Influencer account to access this dashboard.</p>
        <Link href="/login" className="btn-primary mt-6">Sign In</Link>
      </div>
    );
  }

  if (loading || !dash) {
    return <div className="mx-auto max-w-7xl p-8 text-sm text-[rgb(var(--fg-muted))]">Loading creator studio...</div>;
  }

  const inf = dash.influencer;
  const stats = dash.stats;
  const rules = dash.pricingRules;

  const generateShareLink = (autoCopy = true) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const params = new URLSearchParams({ call: '1', src: 'creator_link' });
    if (shareTag.trim()) {
      params.set('ref', shareTag.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'));
    }
    const url = `${origin}/influencers/${inf.username}?${params.toString()}`;
    setGeneratedLink(url);
    if (autoCopy && typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
      toast({
        title: 'Shareable Call Link Generated & Copied!',
        message: 'Send it to any fan — they can speak until their coins run out.',
        variant: 'success',
      });
    }
  };

  const copyShareLink = () => {
    if (!generatedLink) return;
    navigator.clipboard.writeText(generatedLink).catch(() => {});
    toast({ title: 'Link copied to clipboard!', variant: 'success' });
  };

  const shareOnWhatsApp = () => {
    if (!generatedLink) return;
    const text = `Talk to me live 1-to-1 on Star Call (${inf.coinsPerMinute} coins/min — speak until your coins run out): ${generatedLink}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header + Live Toggle */}
      <div className="card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src={inf.profile?.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(inf.profile?.stageName || inf.username)}&background=6366f1&color=fff`}
            alt={inf.username}
            className="h-14 w-14 rounded-2xl object-cover"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold">{inf.profile?.stageName || inf.username}</h1>
              {inf.isVerified && <BadgeCheck className="h-5 w-5 text-indigo-500" />}
            </div>
            <p className="text-xs text-[rgb(var(--fg-muted))]">
              @{inf.username} · Rate: <b className="text-amber-500">{inf.coinsPerMinute} coins/min</b> · Share: <b>{100 - rules.commissionPct}% creator</b>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setTourOpen(true)}
            className="btn-ghost !py-2 text-xs text-indigo-500 font-semibold"
          >
            <Compass className="h-3.5 w-3.5" /> Creator Guide
          </button>
          <div
            data-tour="inf-online-toggle"
            className={`inline-flex items-center gap-2.5 rounded-xl px-3.5 py-2 border transition ${
              inf.isOnline
                ? 'bg-emerald-500/10 border-emerald-500/35'
                : 'bg-[rgb(var(--surface-muted))] border-[rgb(var(--border))]'
            }`}
          >
            <span className={`text-xs font-semibold ${!inf.isOnline ? 'text-[rgb(var(--fg))]' : 'text-[rgb(var(--fg-muted))]'}`}>
              Offline
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={inf.isOnline}
              aria-label="Toggle online or offline status"
              onClick={() => toggleOnline('isOnline', !inf.isOnline)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 ${
                inf.isOnline ? 'bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.5)]' : 'bg-slate-400/60 dark:bg-slate-600'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
                  inf.isOnline ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
            <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${inf.isOnline ? 'text-emerald-500' : 'text-[rgb(var(--fg-muted))]'}`}>
              {inf.isOnline && <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />}
              Online
            </span>
          </div>
          <button
            onClick={() => toggleOnline('isAvailable', !inf.isAvailable)}
            className="btn-secondary !py-2 text-xs"
          >
            {inf.isAvailable ? 'Accepting Calls' : 'Paused'}
          </button>
          <Link href={`/influencers/${inf.username}`} className="btn-ghost text-xs">
            View Public Profile →
          </Link>
        </div>
      </div>

      {inf.approvalStatus !== 'APPROVED' && (
        <div className="card p-4 border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-sm">
          <b>Approval Status: {inf.approvalStatus}</b> — Your creator account must be approved by an administrator before receiving paid calls. You can still configure your rate and profile now.
        </div>
      )}

      {/* Tabs */}
      <div data-tour="inf-tabs" className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[rgb(var(--border))]">
        {[
          { key: 'overview', label: 'Overview', icon: TrendingUp },
          { key: 'pricing', label: 'Dynamic Pricing', icon: Coins },
          { key: 'profile', label: 'Profile', icon: User },
          { key: 'availability', label: 'Availability', icon: Calendar },
          { key: 'earnings', label: 'Earnings', icon: IndianRupee },
          { key: 'payouts', label: 'Bank & Payouts', icon: Banknote },
        ].map((t) => (
          <button
            key={t.key}
            data-tour={`inf-tab-${t.key}`}
            onClick={() => setTab(t.key as any)}
            className={`shrink-0 inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 transition ${
              tab === t.key
                ? 'border-indigo-500 text-indigo-500 bg-indigo-500/5'
                : 'border-transparent text-[rgb(var(--fg-muted))] hover:text-[rgb(var(--fg))]'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Generate & Share Fan Call Link Card */}
          <div className="card p-6 border-indigo-500/30 bg-gradient-to-br from-indigo-500/5 via-violet-500/5 to-transparent">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="font-bold text-lg flex items-center gap-2">
                  <Link2 className="h-5 w-5 text-indigo-500" /> Shareable Fan Call Link
                </h2>
                <p className="text-xs text-[rgb(var(--fg-muted))] mt-1">
                  Generate a direct call link and send it to fans on WhatsApp, Instagram, or X. Fans can talk using whatever coins they have until their balance hits <b>0</b> (auto-ends cleanly).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={shareTag}
                  onChange={(e) => setShareTag(e.target.value)}
                  placeholder="Optional label (e.g. instagram)"
                  className="input-field !w-52 !py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => generateShareLink(true)}
                  className="btn-primary !py-2 !px-4 text-xs"
                >
                  <Share2 className="h-3.5 w-3.5" /> Generate Call Link
                </button>
              </div>
            </div>

            {generatedLink && (
              <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl bg-[rgb(var(--surface))] border border-[rgb(var(--border))] p-2.5">
                <code className="flex-1 text-xs font-mono px-2 py-1 truncate text-indigo-600 dark:text-indigo-400">
                  {generatedLink}
                </code>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={copyShareLink} className="btn-secondary !py-1.5 !px-3 text-xs">
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </button>
                  <button
                    type="button"
                    onClick={shareOnWhatsApp}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition"
                  >
                    WhatsApp
                  </button>
                  <a
                    href={generatedLink}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-ghost !py-1.5 !px-2 text-xs"
                    title="Open preview"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi label="Total Earnings (Net)" value={formatInr(stats.totalEarningsInr)} sub={`${stats.totalNetCoins} net coins`} icon={IndianRupee} />
            <Kpi label="Today's Earnings" value={formatInr(stats.todayEarningsInr)} sub={`${stats.todayCoins} coins today`} icon={TrendingUp} />
            <Kpi label="Completed / Total Calls" value={`${inf.completedCalls} / ${inf.totalCalls}`} sub={`${inf.missedCalls} missed`} icon={PhoneCall} />
            <Kpi label="Average Rating" value={`${Number(inf.averageRating).toFixed(2)} ★`} sub={`${inf.totalReviews} reviews`} icon={Star} />
          </div>

          <div className="card overflow-x-auto">
            <div className="p-4 border-b border-[rgb(var(--border))] flex justify-between items-center">
              <h2 className="font-bold">Recent Calls</h2>
              <span className="text-xs text-[rgb(var(--fg-muted))]">Pending requests: {stats.pendingIncomingCalls}</span>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
                <tr>
                  <th className="p-3 text-left">Caller</th>
                  <th className="p-3 text-right">Rate</th>
                  <th className="p-3 text-right">Duration</th>
                  <th className="p-3 text-right">Gross Coins</th>
                  <th className="p-3 text-right">Your Share</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--border))]">
                {(dash.recentCalls || []).map((c: any) => (
                  <tr key={c.id}>
                    <td className="p-3 font-medium">{c.user?.profile?.fullName || 'Caller'}</td>
                    <td className="p-3 text-right text-xs">{c.agreedCoinsPerMinute}/min</td>
                    <td className="p-3 text-right font-mono text-xs">{formatDuration(c.billableSeconds)}</td>
                    <td className="p-3 text-right">{c.totalCoinsCharged}</td>
                    <td className="p-3 text-right font-bold text-emerald-500">+{c.influencerCoinsEarned}</td>
                    <td className="p-3 text-center"><span className="badge bg-slate-500/15">{c.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DYNAMIC PRICING */}
      {tab === 'pricing' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={savePricing} className="card p-6 space-y-4">
            <h2 className="font-bold text-lg flex items-center gap-2"><Coins className="h-5 w-5 text-amber-500" /> Set Your Calling Price</h2>
            <p className="text-xs text-[rgb(var(--fg-muted))]">
              You independently control your per-minute video call rate. Platform limits: <b>{rules.minRate}–{rules.maxRate} coins/min</b>. Price changes apply strictly to <b>new calls</b>.
            </p>
            <div>
              <label className="text-xs font-semibold block mb-1">Coins per Minute</label>
              <input
                type="number"
                min={rules.minRate}
                max={rules.maxRate}
                disabled={rules.pricingLocked}
                value={newRate}
                onChange={(e) => setNewRate(Number(e.target.value))}
                className="input-field text-lg font-bold"
              />
              <p className="text-[11px] text-emerald-500 mt-1">
                At {100 - rules.commissionPct}% share, you earn ≈ {formatInr(newRate * ((100 - rules.commissionPct) / 100) * rules.coinAccountingValueInr)} net per minute
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1">Min Duration (min)</label>
                <input type="number" min={1} max={30} value={minMins} onChange={(e) => setMinMins(Number(e.target.value))} className="input-field" />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1">Max Duration (min)</label>
                <input type="number" min={1} max={180} value={maxMins} onChange={(e) => setMaxMins(Number(e.target.value))} className="input-field" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Change Note (optional)</label>
              <input value={rateReason} onChange={(e) => setRateReason(e.target.value)} placeholder="e.g. Weekend coaching rate" className="input-field" />
            </div>
            <button type="submit" disabled={rules.pricingLocked} className="btn-primary w-full">
              {rules.pricingLocked ? 'Pricing Locked by Admin' : 'Update Calling Rate'}
            </button>
          </form>

          <div className="card p-6">
            <h3 className="font-bold text-lg mb-4">Pricing Change History</h3>
            <div className="divide-y divide-[rgb(var(--border))] text-xs">
              {(inf.pricingHistory || []).map((h: any) => (
                <div key={h.id} className="py-3 flex justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {h.previousRate} → <span className="text-amber-500">{h.newRate} coins/min</span>
                      {h.isAdminOverride && <span className="ml-2 badge bg-rose-500/15 text-rose-500 text-[10px]">Admin</span>}
                    </p>
                    <p className="text-[rgb(var(--fg-muted))] mt-0.5">{h.reason}</p>
                  </div>
                  <span className="text-[rgb(var(--fg-muted))] shrink-0">{new Date(h.createdAt).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PROFILE */}
      {tab === 'profile' && (
        <form onSubmit={saveProfile} className="card p-6 max-w-2xl space-y-4">
          <h2 className="font-bold text-lg">Public Creator Profile</h2>
          <div>
            <label className="text-xs font-semibold block mb-1">Stage Name</label>
            <input value={stageName} onChange={(e) => setStageName(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Tagline</label>
            <input value={tagline} onChange={(e) => setTagline(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Bio</label>
            <textarea rows={4} value={bio} onChange={(e) => setBio(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Spoken Languages (comma separated)</label>
            <input value={languages} onChange={(e) => setLanguages(e.target.value)} placeholder="English, Hindi" className="input-field" />
          </div>
          <button type="submit" className="btn-primary">Save Profile</button>
        </form>
      )}

      {/* AVAILABILITY */}
      {tab === 'availability' && (
        <AvailabilityManager
          initialAvailability={inf.availability || []}
          onSaved={loadAll}
          toast={toast}
        />
      )}

      {/* EARNINGS */}
      {tab === 'earnings' && earnings && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi label="Gross Coins" value={earnings.summary.grossCoins} sub={formatInr(earnings.summary.grossAmountInr)} icon={Coins} />
            <Kpi label="Platform Commission" value={earnings.summary.platformCommissionCoins} sub={`${rules.commissionPct}% fee`} icon={Wallet} />
            <Kpi label="Net Creator Coins" value={earnings.summary.netCoinsEarned} sub={formatInr(earnings.summary.netAmountInr)} icon={IndianRupee} />
            <Kpi label="Available for Payout" value={earnings.summary.availableForPayoutCoins} sub={formatInr(earnings.summary.availableForPayoutInr)} icon={Banknote} />
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
                <tr>
                  <th className="p-3 text-left">Caller</th>
                  <th className="p-3 text-right">Gross</th>
                  <th className="p-3 text-right">Fee ({rules.commissionPct}%)</th>
                  <th className="p-3 text-right">Net Coins</th>
                  <th className="p-3 text-right">Net INR</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--border))]">
                {(earnings.entries || []).map((e: any) => (
                  <tr key={e.id}>
                    <td className="p-3 font-medium">{e.call?.user?.profile?.fullName || 'Caller'}</td>
                    <td className="p-3 text-right">{e.grossCoins}</td>
                    <td className="p-3 text-right text-rose-400">-{e.platformCoins}</td>
                    <td className="p-3 text-right font-bold text-emerald-500">+{e.netCoins}</td>
                    <td className="p-3 text-right font-bold">{formatInr(e.netAmountInr)}</td>
                    <td className="p-3 text-center">
                      <span className={`badge ${e.isSettled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'}`}>
                        {e.isSettled ? 'Settled' : 'Pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BANK & PAYOUTS */}
      {tab === 'payouts' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            <form onSubmit={requestPayout} className="card p-6 space-y-4">
              <h2 className="font-bold text-lg">Request Payout</h2>
              <p className="text-xs text-[rgb(var(--fg-muted))]">
                Available: <b>{earnings?.summary?.availableForPayoutCoins ?? 0} coins</b> (≈ {formatInr(earnings?.summary?.availableForPayoutInr ?? 0)}) · Min: {earnings?.summary?.minPayoutCoins ?? 200} coins · TDS: {earnings?.summary?.tdsPercentage ?? 10}%
              </p>
              <select required value={selectedBankId} onChange={(e) => setSelectedBankId(e.target.value)} className="input-field">
                <option value="">Select bank account</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>{b.bankName} ••••{b.accountNumberLast4} ({b.ifscCode})</option>
                ))}
              </select>
              <input type="number" min={100} required value={payoutCoins} onChange={(e) => setPayoutCoins(Number(e.target.value))} className="input-field" placeholder="Coins to withdraw" />
              <button type="submit" disabled={!selectedBankId} className="btn-primary w-full">Submit Payout Request</button>
            </form>

            <form onSubmit={addBank} className="card p-6 space-y-3">
              <h3 className="font-bold text-base flex items-center gap-1.5"><Plus className="h-4 w-4" /> Add Bank Account & KYC</h3>
              <input required value={bankForm.accountHolderName} onChange={(e) => setBankForm({ ...bankForm, accountHolderName: e.target.value })} placeholder="Account Holder Name" className="input-field" />
              <input required value={bankForm.bankName} onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })} placeholder="Bank Name" className="input-field" />
              <div className="grid grid-cols-2 gap-3">
                <input required value={bankForm.accountNumber} onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })} placeholder="Account Number" className="input-field" />
                <input required value={bankForm.ifscCode} onChange={(e) => setBankForm({ ...bankForm, ifscCode: e.target.value })} placeholder="IFSC Code" className="input-field" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input value={bankForm.upiId} onChange={(e) => setBankForm({ ...bankForm, upiId: e.target.value })} placeholder="UPI ID (optional)" className="input-field" />
                <input value={bankForm.panNumber} onChange={(e) => setBankForm({ ...bankForm, panNumber: e.target.value })} placeholder="PAN Number (KYC)" className="input-field" />
              </div>
              <button type="submit" className="btn-secondary w-full">Save Encrypted Bank Details</button>
            </form>
          </div>

          <div className="card p-6">
            <h3 className="font-bold text-lg mb-4">Payout History</h3>
            {!payouts.length ? (
              <p className="text-sm text-[rgb(var(--fg-muted))]">No payouts requested yet.</p>
            ) : (
              <div className="divide-y divide-[rgb(var(--border))] text-xs">
                {payouts.map((p) => (
                  <div key={p.id} className="py-3 flex justify-between items-center">
                    <div>
                      <p className="font-bold text-sm">{formatInr(p.netPayoutInr)} <span className="text-xs font-normal text-[rgb(var(--fg-muted))]">({p.coinsRequested} coins)</span></p>
                      <p className="text-[rgb(var(--fg-muted))]">{p.bankAccount?.bankName} ••••{p.bankAccount?.accountNumberLast4} · TDS {formatInr(p.tdsInr)}</p>
                    </div>
                    <span className={`badge ${p.status === 'PAID' ? 'bg-emerald-500/15 text-emerald-500' : p.status === 'REJECTED' ? 'bg-rose-500/15 text-rose-500' : 'bg-amber-500/15 text-amber-500'}`}>
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <InfluencerTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        steps={DASHBOARD_INFLUENCER_TOUR_STEPS}
        ctaHref=""
        ctaLabel="Got it!"
      />
    </div>
  );
}

function Kpi({ label, value, sub, icon: Icon }: any) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between text-xs text-[rgb(var(--fg-muted))]">
        <span>{label}</span>
        <Icon className="h-4 w-4 text-indigo-500" />
      </div>
      <p className="mt-2 text-2xl font-extrabold">{value}</p>
      <p className="text-[11px] text-[rgb(var(--fg-muted))] mt-0.5">{sub}</p>
    </div>
  );
}
