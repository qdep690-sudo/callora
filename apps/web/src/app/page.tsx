'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BadgeCheck,
  Coins,
  Compass,
  ShieldCheck,
  Sparkles,
  Star,
  Video,
  Wallet,
  Zap,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { InfluencerCard, InfluencerCardData } from '@/components/influencer-card';
import {
  InfluencerTour,
  LANDING_INFLUENCER_TOUR_STEPS,
  TOUR_EVENT_NAME,
} from '@/components/influencer-tour';
import { useAuth } from '@/components/providers';

interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  _count?: { influencers: number };
}

interface RechargePkg {
  id: string;
  name: string;
  priceInr: number;
  baseCoins: number;
  bonusCoins: number;
  totalCoins: number;
  promoTag?: string | null;
  isPopular?: boolean;
}

export default function HomePage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [featured, setFeatured] = useState<InfluencerCardData[]>([]);
  const [trending, setTrending] = useState<InfluencerCardData[]>([]);
  const [onlineNow, setOnlineNow] = useState<InfluencerCardData[]>([]);
  const [newest, setNewest] = useState<InfluencerCardData[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [packages, setPackages] = useState<RechargePkg[]>([]);
  const [loading, setLoading] = useState(true);
  const [tourOpen, setTourOpen] = useState(false);

  // Send logged-in influencers straight to Creator Hub
  useEffect(() => {
    if (!authLoading && user?.role === 'INFLUENCER') {
      router.replace('/dashboard/influencer');
    }
  }, [authLoading, user?.role, router]);

  useEffect(() => {
    const openTour = () => setTourOpen(true);
    window.addEventListener(TOUR_EVENT_NAME, openTour);
    return () => window.removeEventListener(TOUR_EVENT_NAME, openTour);
  }, []);

  useEffect(() => {
    Promise.all([
      apiFetch('/influencers?featured=true&limit=4', { skipAuth: true }),
      apiFetch('/influencers?trending=true&limit=4', { skipAuth: true }),
      apiFetch('/influencers?onlineOnly=true&limit=4', { skipAuth: true }),
      apiFetch('/influencers?sort=newest&limit=4', { skipAuth: true }),
      apiFetch('/influencers/categories', { skipAuth: true }),
      apiFetch('/wallet/packages', { skipAuth: true }),
    ])
      .then(([feat, trend, online, rec, cats, pkgs]) => {
        setFeatured(feat?.items || []);
        setTrending(trend?.items || []);
        setOnlineNow(online?.items || []);
        setNewest(rec?.items || []);
        setCategories(cats || []);
        setPackages(pkgs || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const testimonials = [
    {
      name: 'Riya Patel',
      role: 'Startup Founder',
      text: 'I booked a 10-minute pitch teardown with Priya at 100 coins/min. That single call saved us months of mistakes.',
      rating: 5,
    },
    {
      name: 'Aman Verma',
      role: 'Fitness Enthusiast',
      text: 'Ananya charges 15 coins/min and fixed my deadlift form live over video. Prepaid coins keep spending totally predictable.',
      rating: 5,
    },
    {
      name: 'Karan Mehta',
      role: 'Gaming Creator',
      text: 'Every creator sets their own transparent rate—no hidden subscriptions. Wallet deductions match the timer down to the coin.',
      rating: 5,
    },
  ];

  const heroCards = (onlineNow.length ? onlineNow : featured).slice(0, 3);

  return (
    <div className="overflow-x-clip">
      {/* HERO SECTION */}
      <section className="hero-gradient relative border-b border-[rgb(var(--border))]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="lg:col-span-7"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                <Sparkles className="h-3.5 w-3.5" /> Live 1-to-1 Video Calls · Creator-Set Coin Pricing
              </div>
              <h1 className="mt-5 text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
                Connect With Your Favourite Influencers.{' '}
                <span className="bg-gradient-to-r from-indigo-500 via-violet-500 to-amber-500 bg-clip-text text-transparent">
                  One Call Away.
                </span>
              </h1>
              <p className="mt-5 text-lg text-[rgb(var(--fg-muted))] max-w-xl leading-relaxed">
                Discover creators, start personal conversations, and connect through live video calls. Recharge prepaid coins once and pay only the exact per-minute rate set by each creator.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/register?role=INFLUENCER"
                  data-tour="join-influencer"
                  className="btn-primary !px-6 !py-3.5 text-base shadow-glow"
                >
                  Join as Influencer <ArrowRight className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={() => setTourOpen(true)}
                  className="btn-secondary !px-6 !py-3.5 text-base"
                >
                  <Compass className="h-4 w-4 text-indigo-500" /> How It Works
                </button>
              </div>

              <div className="mt-9 flex flex-wrap items-center gap-6 text-sm text-[rgb(var(--fg-muted))]">
                <span className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-indigo-500" /> Admin-verified creators
                </span>
                <span className="flex items-center gap-2">
                  <Coins className="h-4 w-4 text-amber-500" /> Rates from 10 to 100+ coins/min
                </span>
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" /> Server-verified billing
                </span>
              </div>
            </motion.div>

            {/* Floating Live Creator Stack */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="lg:col-span-5 relative"
            >
              <div className="grid grid-cols-2 gap-4">
                {heroCards.slice(0, 2).map((inf, idx) => (
                  <Link
                    key={inf.id}
                    href={`/influencers/${inf.username}`}
                    className={`card overflow-hidden group shadow-xl hover:border-indigo-500/50 ${
                      idx === 1 ? 'mt-8' : ''
                    }`}
                  >
                    <div className="relative aspect-[3/4]">
                      <img
                        src={inf.profile?.avatarUrl || ''}
                        alt={inf.profile?.stageName || inf.username}
                        className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                      <div className="absolute top-3 left-3 flex items-center gap-1 rounded-full bg-emerald-500/90 px-2 py-0.5 text-[10px] font-bold text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" /> LIVE
                      </div>
                      <div className="absolute bottom-3 left-3 right-3 text-white">
                        <p className="font-bold text-sm truncate">{inf.profile?.stageName}</p>
                        <div className="mt-1 flex items-center justify-between text-xs">
                          <span className="text-amber-300 font-semibold flex items-center gap-1">
                            <Coins className="h-3 w-3" /> {inf.coinsPerMinute}/min
                          </span>
                          <span className="flex items-center gap-0.5">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {Number(inf.averageRating).toFixed(1)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
                {loading &&
                  [0, 1].map((i) => (
                    <div key={i} className={`card aspect-[3/4] animate-pulse bg-[rgb(var(--surface-muted))] ${i === 1 ? 'mt-8' : ''}`} />
                  ))}
              </div>
              {/* Floating pricing indicator */}
              <div
                data-tour="creator-rates"
                className="hidden sm:flex absolute -bottom-4 -left-4 card px-4 py-2.5 shadow-xl items-center gap-2.5"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
                  <Video className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[11px] text-[rgb(var(--fg-muted))]">Dynamic Per-Creator Pricing</p>
                  <p className="text-xs font-bold">10 · 25 · 50 · 100 coins/min</p>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-20 py-16">
        {/* 1. ONLINE NOW */}
        <div data-tour="online-creators">
          <Section
            title="Currently Online Influencers"
            subtitle="Jump into a live 1-to-1 video call right now"
            href="/explore?onlineOnly=true"
            badge="LIVE"
          >
            <CreatorGrid items={onlineNow} loading={loading} />
          </Section>
        </div>

        {/* 2. FEATURED */}
        <Section
          title="Featured Influencers"
          subtitle="Handpicked top creators verified by Star Call"
          href="/explore?sort=popularity"
        >
          <CreatorGrid items={featured} loading={loading} />
        </Section>

        {/* 3. BROWSE BY CATEGORIES */}
        <section id="categories">
          <div className="flex items-end justify-between mb-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Browse by Category</h2>
              <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">
                From startup mentoring to gaming coaching & styling
              </p>
            </div>
            <Link href="/explore" className="text-sm font-semibold text-indigo-500 hover:underline flex items-center gap-1">
              All creators <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/explore?category=${cat.slug}`}
                className="card p-4 text-center hover:border-indigo-500/50 hover:-translate-y-0.5 transition"
              >
                <p className="font-semibold text-sm">{cat.name}</p>
                <p className="text-[11px] text-[rgb(var(--fg-muted))] mt-1">
                  {cat._count?.influencers ?? 0} creators
                </p>
              </Link>
            ))}
          </div>
        </section>

        {/* 4. TRENDING & POPULAR */}
        <Section
          title="Trending & Popular Creators"
          subtitle="Most booked creators this week across Star Call"
          href="/explore?sort=calls"
        >
          <CreatorGrid items={trending} loading={loading} />
        </Section>

        {/* 5. HOW IT WORKS */}
        <section id="how-it-works" data-tour="how-it-works" className="card p-8 sm:p-12 hero-gradient">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">How Star Call Works for Influencers</h2>
            <p className="mt-2 text-sm text-[rgb(var(--fg-muted))]">
              Start monetizing your time with private, high-definition 1-to-1 video calls in three simple steps.
            </p>
            <button
              type="button"
              onClick={() => setTourOpen(true)}
              className="btn-primary mt-5 !px-5 !py-2.5 text-xs shadow-glow"
            >
              <Compass className="h-4 w-4" /> Start Guided Tooltip Tour
            </button>
          </div>
          <div className="mt-10 grid md:grid-cols-3 gap-6">
            {[
              {
                icon: Wallet,
                step: '01',
                title: 'Recharge Prepaid Coins',
                desc: 'Pick a coin package starting at ₹99. Payments are verified securely via Razorpay with instant wallet credits.',
              },
              {
                icon: Coins,
                step: '02',
                title: 'Check Creator Rate',
                desc: 'Every influencer independently sets their own rate (10, 25, 50, or 100+ coins/min). Preview your estimated call time before calling.',
              },
              {
                icon: Video,
                step: '03',
                title: 'Connect Live 1-to-1',
                desc: 'Billing starts only after video connects. Server-side atomic deductions keep your wallet transparent and protected.',
              },
            ].map((item) => (
              <div key={item.step} className="card p-6 bg-[rgb(var(--surface))]/80">
                <div className="flex items-center justify-between mb-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-extrabold text-[rgb(var(--fg-muted))]">{item.step}</span>
                </div>
                <h3 className="font-bold text-lg">{item.title}</h3>
                <p className="mt-2 text-sm text-[rgb(var(--fg-muted))] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 6. COIN RECHARGE PREVIEW */}
        <section data-tour="recharge-section">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-6 gap-2">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">How Coin Recharge Works</h2>
              <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">
                One wallet works with every creator. Spend coins at each creator&apos;s own per-minute rate.
              </p>
            </div>
            <Link href="/wallet" className="btn-primary">
              <Zap className="h-4 w-4" /> Recharge Wallet
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {packages.map((pkg) => (
              <Link
                key={pkg.id}
                href={`/wallet?package=${pkg.id}`}
                className={`card p-5 relative hover:-translate-y-0.5 hover:border-amber-500/50 transition ${
                  pkg.isPopular ? 'border-amber-500/60 ring-2 ring-amber-500/20' : ''
                }`}
              >
                {pkg.promoTag && (
                  <span className="absolute -top-2.5 right-3 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold text-slate-950">
                    {pkg.promoTag}
                  </span>
                )}
                <p className="font-bold text-base">{pkg.name}</p>
                <p className="mt-2 text-2xl font-extrabold">{formatInr(pkg.priceInr)}</p>
                <div className="mt-3 flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-bold text-sm">
                  <Coins className="h-4 w-4" /> {pkg.totalCoins.toLocaleString()} Coins
                </div>
                {pkg.bonusCoins > 0 && (
                  <p className="text-[11px] text-emerald-500 font-medium mt-1">
                    Includes {pkg.bonusCoins} bonus coins
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>

        {/* 7. RECENTLY JOINED */}
        <Section
          title="Recently Joined Influencers"
          subtitle="Fresh voices now live on the Star Call marketplace"
          href="/explore?sort=newest"
        >
          <CreatorGrid items={newest} loading={loading} />
        </Section>

        {/* 8. TESTIMONIALS */}
        <section>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-center mb-8">
            Loved by Fans & Creators
          </h2>
          <div className="grid md:grid-cols-3 gap-6">
            {testimonials.map((t) => (
              <div key={t.name} className="card p-6">
                <div className="flex gap-0.5 text-amber-400 mb-3">
                  {Array.from({ length: t.rating }).map((_, i) => (
                    <Star key={i} className="h-4 w-4 fill-amber-400" />
                  ))}
                </div>
                <p className="text-sm leading-relaxed text-[rgb(var(--fg))]">&ldquo;{t.text}&rdquo;</p>
                <div className="mt-4 pt-4 border-t border-[rgb(var(--border))]">
                  <p className="font-semibold text-sm">{t.name}</p>
                  <p className="text-xs text-[rgb(var(--fg-muted))]">{t.role}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Guided Influencer Tooltip Flow */}
      <InfluencerTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        steps={LANDING_INFLUENCER_TOUR_STEPS}
      />
    </div>
  );
}

function Section({
  title,
  subtitle,
  href,
  badge,
  children,
}: {
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex items-end justify-between mb-6 gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h2>
            {badge && (
              <span className="badge bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-[10px] font-bold">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> {badge}
              </span>
            )}
          </div>
          <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">{subtitle}</p>
        </div>
        <Link href={href} className="text-sm font-semibold text-indigo-500 hover:underline flex items-center gap-1 shrink-0">
          See all <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      {children}
    </section>
  );
}

function CreatorGrid({ items, loading }: { items: InfluencerCardData[]; loading: boolean }) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card h-80 animate-pulse bg-[rgb(var(--surface-muted))]" />
        ))}
      </div>
    );
  }
  if (!items.length) {
    return <div className="card p-10 text-center text-sm text-[rgb(var(--fg-muted))]">No creators found right now.</div>;
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {items.map((inf) => (
        <InfluencerCard key={inf.id} inf={inf} />
      ))}
    </div>
  );
}
