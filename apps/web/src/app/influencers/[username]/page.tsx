'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  BadgeCheck,
  Calendar,
  Coins,
  Globe,
  PhoneCall,
  Star,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/providers';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function InfluencerProfilePage() {
  const { username } = useParams<{ username: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const { user, toast, refreshUser } = useAuth();
  const [inf, setInf] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [calling, setCalling] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch(`/influencers/${username}`, { skipAuth: true })
      .then((data) => {
        setInf(data);
        if (sp.get('call') === '1' && data?.isOnline && data?.isAvailable && !data?.inCall) {
          setConfirmOpen(true);
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [username, sp]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="card h-96 animate-pulse bg-[rgb(var(--surface-muted))]" />
      </div>
    );
  }

  if (error || !inf) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <p className="text-xl font-bold">Creator not found</p>
        <p className="text-sm text-[rgb(var(--fg-muted))] mt-2">{error}</p>
        <Link href="/explore" className="btn-primary mt-6">
          Back to Marketplace
        </Link>
      </div>
    );
  }

  const stageName = inf.profile?.stageName || inf.username;
  const userBalance = user?.wallet?.balanceCoins ?? 0;
  const rate = inf.coinsPerMinute;
  const estTotalSeconds = rate > 0 ? Math.floor((userBalance / rate) * 60) : 0;
  const estMinutes = Math.floor(estTotalSeconds / 60);
  const estRemSeconds = estTotalSeconds % 60;
  const estTimeLabel =
    estTotalSeconds <= 0
      ? '0 sec'
      : estMinutes > 0 && estRemSeconds > 0
      ? `${estMinutes} min ${estRemSeconds} sec`
      : estMinutes > 0
      ? `${estMinutes} min`
      : `${estRemSeconds} sec`;
  const canAfford = userBalance > 0;
  const canCall = inf.isOnline && inf.isAvailable && !inf.inCall;

  const handleOpenCallConfirm = () => {
    if (!user) {
      router.push(`/login?next=/influencers/${inf.username}?call=1`);
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmCall = async () => {
    if (!user) return;
    setCalling(true);
    try {
      const call = await apiFetch('/calls/request', {
        method: 'POST',
        body: JSON.stringify({ influencerId: inf.id }),
      });
      await refreshUser();
      setConfirmOpen(false);
      router.push(`/calls/${call.id}`);
    } catch (e: any) {
      toast({ title: 'Unable to start call', message: e.message, variant: 'error' });
    } finally {
      setCalling(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8">
      {/* Cover + Profile Header */}
      <div className="card overflow-hidden">
        <div className="relative h-48 sm:h-64 bg-gradient-to-r from-indigo-600 to-violet-700">
          {inf.profile?.coverUrl && (
            <img src={inf.profile.coverUrl} alt={stageName} className="h-full w-full object-cover" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur px-3 py-1.5 text-xs font-semibold text-white">
              <span className={`h-2 w-2 rounded-full ${canCall ? 'bg-emerald-400 animate-pulse' : inf.inCall ? 'bg-amber-400' : 'bg-slate-400'}`} />
              {inf.inCall ? 'Currently In Call' : canCall ? 'Online Now' : 'Offline'}
            </span>
          </div>
        </div>

        <div className="p-6 sm:p-8 flex flex-col lg:flex-row gap-6 items-start lg:items-end -mt-16 relative">
          <img
            src={inf.profile?.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(stageName)}&background=6366f1&color=fff&size=256`}
            alt={stageName}
            className="h-28 w-28 sm:h-32 sm:w-32 rounded-2xl object-cover border-4 border-[rgb(var(--surface))] shadow-xl bg-[rgb(var(--surface-muted))]"
          />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold">{stageName}</h1>
              {inf.isVerified && <BadgeCheck className="h-6 w-6 text-indigo-500" />}
            </div>
            <p className="text-sm text-[rgb(var(--fg-muted))]">@{inf.username} · {inf.profile?.city || 'India'}</p>
            <p className="mt-2 text-sm font-medium">{inf.profile?.tagline}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> {Number(inf.averageRating || 0).toFixed(1)} ({inf.totalReviews} reviews)
              </span>
              <span className="inline-flex items-center gap-1 text-[rgb(var(--fg-muted))]">
                <PhoneCall className="h-3.5 w-3.5" /> {inf.totalCalls} calls
              </span>
              <span className="inline-flex items-center gap-1 text-[rgb(var(--fg-muted))]">
                <Globe className="h-3.5 w-3.5" /> {(inf.profile?.languages || ['English']).join(', ')}
              </span>
            </div>
          </div>

          {/* Pricing & Call CTA Card */}
          <div className="card p-4 bg-[rgb(var(--surface-muted))] w-full lg:w-72 shrink-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[rgb(var(--fg-muted))]">
              Calling Rate
            </p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <Coins className="h-5 w-5 text-amber-500" />
              <span className="text-2xl font-extrabold">{rate} Coins</span>
              <span className="text-xs text-[rgb(var(--fg-muted))]">/ Minute</span>
            </div>
            <button
              onClick={handleOpenCallConfirm}
              disabled={!canCall}
              className="btn-primary w-full mt-3 !py-3 shadow-glow"
            >
              <Video className="h-4 w-4" /> {canCall ? 'Start Video Call' : inf.inCall ? 'Busy in Call' : 'Currently Offline'}
            </button>
            <p className="text-[11px] text-[rgb(var(--fg-muted))] mt-2 text-center">
              Min {inf.minCallMinutes} min · Max {inf.maxCallMinutes} min · Billed only once connected
            </p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="mt-8 grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card p-6">
            <h2 className="font-bold text-lg mb-2">About {stageName}</h2>
            <p className="text-sm text-[rgb(var(--fg-muted))] leading-relaxed">{inf.profile?.bio}</p>
            {inf.profile?.description && (
              <p className="mt-3 text-sm text-[rgb(var(--fg-muted))] leading-relaxed">{inf.profile.description}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {(inf.categories || []).map((c: any) => (
                <Link
                  key={c.id}
                  href={`/explore?category=${c.slug}`}
                  className="badge bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20"
                >
                  {c.name}
                </Link>
              ))}
            </div>
          </div>

          {/* Gallery */}
          {inf.media?.length > 0 && (
            <div className="card p-6">
              <h2 className="font-bold text-lg mb-4">Gallery & Videos</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {inf.media.map((m: any) => (
                  <div key={m.id} className="relative aspect-square rounded-xl overflow-hidden bg-[rgb(var(--surface-muted))]">
                    {m.type === 'VIDEO' ? (
                      <video src={m.url} controls className="h-full w-full object-cover" />
                    ) : (
                      <img src={m.url} alt={m.caption || ''} className="h-full w-full object-cover" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reviews */}
          <div className="card p-6">
            <h2 className="font-bold text-lg mb-4">Ratings & Reviews ({inf.reviews?.length || 0})</h2>
            {!inf.reviews?.length ? (
              <p className="text-sm text-[rgb(var(--fg-muted))]">No reviews yet. Be the first to rate after a call!</p>
            ) : (
              <div className="space-y-4">
                {inf.reviews.map((r: any) => (
                  <div key={r.id} className="pb-4 border-b border-[rgb(var(--border))] last:border-0 last:pb-0">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{r.user?.profile?.fullName || 'Verified Caller'}</span>
                      <span className="flex items-center gap-0.5 text-amber-400 text-xs font-bold">
                        <Star className="h-3.5 w-3.5 fill-amber-400" /> {r.rating}.0
                      </span>
                    </div>
                    {r.comment && <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">{r.comment}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <div className="card p-6">
            <h3 className="font-bold text-base flex items-center gap-2 mb-3">
              <Calendar className="h-4 w-4 text-indigo-500" /> Weekly Availability
            </h3>
            {!inf.availability?.length ? (
              <p className="text-xs text-[rgb(var(--fg-muted))]">Check live online status above.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {inf.availability.map((slot: any) => (
                  <div key={slot.id} className="flex justify-between py-1 border-b border-[rgb(var(--border))] last:border-0">
                    <span className="font-semibold">{DAYS[slot.dayOfWeek]}</span>
                    <span className="text-[rgb(var(--fg-muted))]">{slot.startTime} – {slot.endTime}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card p-6">
            <h3 className="font-bold text-base mb-2">Call Cost Estimator</h3>
            <div className="space-y-2 text-xs">
              {[1, 5, 10, 20].map((m) => (
                <div key={m} className="flex justify-between py-1 border-b border-[rgb(var(--border))] last:border-0">
                  <span>{m} minute{m > 1 ? 's' : ''}</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">{m * rate} coins</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* PRE-CALL CONFIRMATION MODAL */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="card w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-500">Confirm Video Call</p>
                <h3 className="text-xl font-bold mt-0.5">{stageName}</h3>
              </div>
              <button onClick={() => setConfirmOpen(false)} className="btn-ghost !p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3 rounded-xl bg-[rgb(var(--surface-muted))] p-4 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-[rgb(var(--fg-muted))]">Your wallet balance</span>
                <span className="font-bold flex items-center gap-1">
                  <Wallet className="h-4 w-4 text-amber-500" /> {userBalance.toLocaleString()} coins
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[rgb(var(--fg-muted))]">Influencer rate</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">{rate} coins / minute</span>
              </div>
              <div className="pt-2 border-t border-[rgb(var(--border))] flex justify-between items-center">
                <span className="font-semibold">Estimated available call time</span>
                <span className="text-lg font-extrabold text-emerald-500">{estTimeLabel}</span>
              </div>
            </div>

            <p className="mt-3 text-[11px] text-[rgb(var(--fg-muted))] leading-relaxed">
              This rate ({rate} coins/min) is locked when your call starts. You can talk until your coin balance reaches <b>0</b>—the call ends automatically when your coins run out.
            </p>

            {!user && (
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 p-3 text-xs text-indigo-500">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Sign in or create a free fan account to start your call with {stageName}.</span>
              </div>
            )}

            {user && !canAfford && (
              <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-500">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Your wallet has 0 coins. Recharge any package to start talking with {stageName}!
                </span>
              </div>
            )}

            <div className="mt-6 flex gap-3">
              {!user ? (
                <>
                  <Link href={`/login?next=/influencers/${inf.username}?call=1`} className="btn-secondary flex-1">
                    Log in
                  </Link>
                  <Link href={`/register?next=/influencers/${inf.username}?call=1`} className="btn-primary flex-1">
                    Sign up & Call
                  </Link>
                </>
              ) : canAfford ? (
                <>
                  <button onClick={() => setConfirmOpen(false)} className="btn-secondary flex-1">
                    Cancel
                  </button>
                  <button onClick={handleConfirmCall} disabled={calling} className="btn-primary flex-1">
                    <Video className="h-4 w-4" /> {calling ? 'Calling...' : 'Confirm & Call'}
                  </button>
                </>
              ) : (
                <>
                  <button onClick={() => setConfirmOpen(false)} className="btn-secondary flex-1">
                    Close
                  </button>
                  <Link href="/wallet" className="btn-primary flex-1">
                    Recharge Coins
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
