'use client';

import Link from 'next/link';
import { BadgeCheck, Coins, Globe, Star, Video } from 'lucide-react';

export interface InfluencerCardData {
  id: string;
  username: string;
  coinsPerMinute: number;
  isOnline: boolean;
  isAvailable: boolean;
  inCall?: boolean;
  isVerified: boolean;
  averageRating: number;
  totalReviews?: number;
  totalCalls?: number;
  profile?: {
    stageName: string;
    tagline?: string | null;
    bio?: string | null;
    avatarUrl?: string | null;
    languages?: string[];
  } | null;
  categories?: Array<{ name: string; slug: string }>;
}

export function InfluencerCard({ inf }: { inf: InfluencerCardData }) {
  const stageName = inf.profile?.stageName || inf.username;
  const primaryCategory = inf.categories?.[0]?.name || 'Creator';
  const langs = inf.profile?.languages?.slice(0, 2).join(', ') || 'English';
  const canCall = inf.isOnline && inf.isAvailable && !inf.inCall;

  return (
    <div className="card group overflow-hidden hover:border-indigo-500/40 hover:shadow-xl hover:shadow-indigo-500/5 flex flex-col">
      {/* Media */}
      <Link href={`/influencers/${inf.username}`} className="relative aspect-[4/3] overflow-hidden bg-[rgb(var(--surface-muted))]">
        <img
          src={
            inf.profile?.avatarUrl ||
            `https://ui-avatars.com/api/?name=${encodeURIComponent(stageName)}&background=6366f1&color=fff&size=400`
          }
          alt={stageName}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

        {/* Online pill */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-md px-2.5 py-1 text-[11px] font-semibold text-white">
          <span
            className={`h-2 w-2 rounded-full ${
              inf.inCall
                ? 'bg-amber-400 animate-pulse'
                : canCall
                ? 'bg-emerald-400 animate-pulse'
                : 'bg-slate-400'
            }`}
          />
          {inf.inCall ? 'In Call' : canCall ? 'Online' : 'Offline'}
        </div>

        {/* Rate pill */}
        <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-amber-500 text-slate-950 px-2.5 py-1 text-xs font-bold shadow">
          <Coins className="h-3.5 w-3.5" />
          {inf.coinsPerMinute}/min
        </div>

        {/* Bottom overlay meta */}
        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between text-white">
          <div>
            <span className="inline-block rounded-md bg-white/15 backdrop-blur px-2 py-0.5 text-[11px] font-medium">
              {primaryCategory}
            </span>
          </div>
          <div className="flex items-center gap-1 rounded-md bg-black/50 backdrop-blur px-2 py-0.5 text-xs font-semibold">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {Number(inf.averageRating || 0).toFixed(1)}
          </div>
        </div>
      </Link>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-center gap-1.5">
          <Link href={`/influencers/${inf.username}`} className="font-bold text-base truncate hover:text-indigo-500 transition">
            {stageName}
          </Link>
          {inf.isVerified && <BadgeCheck className="h-4 w-4 text-indigo-500 shrink-0" />}
        </div>
        <p className="mt-1 text-xs text-[rgb(var(--fg-muted))] line-clamp-2 min-h-[2rem]">
          {inf.profile?.tagline || inf.profile?.bio || 'Available for live 1-to-1 video conversations.'}
        </p>

        <div className="mt-3 flex items-center justify-between text-xs text-[rgb(var(--fg-muted))]">
          <span className="inline-flex items-center gap-1 truncate">
            <Globe className="h-3.5 w-3.5 shrink-0" /> {langs}
          </span>
          <span className="shrink-0 font-medium text-amber-600 dark:text-amber-400">
            {inf.coinsPerMinute} coins/min
          </span>
        </div>

        <div className="mt-4 pt-3 border-t border-[rgb(var(--border))] grid grid-cols-2 gap-2">
          <Link href={`/influencers/${inf.username}`} className="btn-secondary !py-2 !px-3 text-xs">
            View Profile
          </Link>
          <Link
            href={`/influencers/${inf.username}?call=1`}
            className={`btn-primary !py-2 !px-3 text-xs ${!canCall ? 'opacity-60' : ''}`}
          >
            <Video className="h-3.5 w-3.5" /> Video Call
          </Link>
        </div>
      </div>
    </div>
  );
}
