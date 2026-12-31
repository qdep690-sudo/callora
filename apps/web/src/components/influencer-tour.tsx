'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, type MotionStyle } from 'framer-motion';
import { ArrowLeft, ArrowRight, Compass, Sparkles, X } from 'lucide-react';

export interface TourStep {
  target: string; // matches [data-tour="..."]
  badge: string;
  title: string;
  description: string;
  tip?: string;
}

export const TOUR_EVENT_NAME = 'callora:start-influencer-tour';

export function triggerInfluencerTour() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TOUR_EVENT_NAME));
  }
}

export const LANDING_INFLUENCER_TOUR_STEPS: TourStep[] = [
  {
    target: 'join-influencer',
    badge: 'Step 1 · Onboarding',
    title: 'Apply as an Influencer',
    description:
      'Create your creator profile in under a minute with your bio, languages, categories, and initial calling rate. Admins verify accounts before paid calls go live.',
    tip: 'Pick your handle carefully—fans will find you at /influencers/yourhandle.',
  },
  {
    target: 'creator-rates',
    badge: 'Step 2 · Dynamic Pricing',
    title: 'Set Your Own Coin Rate',
    description:
      'You independently control what you charge—10, 25, 50, or 100+ coins per minute. Ongoing calls always keep their agreed rate, and edits apply to new calls only.',
    tip: 'Many creators start around 15–25 coins/min to earn their first 5★ reviews.',
  },
  {
    target: 'online-creators',
    badge: 'Step 3 · Go Live',
    title: 'Go Online & Receive Calls',
    description:
      'Toggle Online whenever you are free. Fans see your live green status badge immediately and can request a private 1-to-1 video call straight from your profile.',
    tip: 'Stay on your Creator Hub tab—incoming calls pop up in real time with Accept/Decline.',
  },
  {
    target: 'how-it-works',
    badge: 'Step 4 · Automated Billing',
    title: 'Earn 70% Automatically',
    description:
      'Billing starts only after video connects. Our server-side billing engine deducts coins atomically every minute and credits your 70% creator share instantly.',
    tip: 'No chasing invoices—your call duration and net earnings are always server-verified.',
  },
  {
    target: 'recharge-section',
    badge: 'Step 5 · Payouts',
    title: 'Secure Bank & UPI Payouts',
    description:
      'Fans recharge prepaid coins once via Razorpay and spend them with any creator. Whenever you reach the minimum threshold, request a payout straight to your encrypted bank/UPI account.',
    tip: 'Track every payout status (Pending → Paid) inside your Creator Hub.',
  },
];

export const DASHBOARD_INFLUENCER_TOUR_STEPS: TourStep[] = [
  {
    target: 'inf-online-toggle',
    badge: 'Step 1 · Presence',
    title: 'Control Your Live Status',
    description:
      'Switch Online when you are ready to take calls, or pause incoming requests anytime without logging out.',
  },
  {
    target: 'inf-tabs',
    badge: 'Step 2 · Navigation',
    title: 'Manage Everything Here',
    description:
      'Jump between Overview, Dynamic Pricing, Profile, Availability, Earnings, and Bank & Payouts.',
  },
  {
    target: 'inf-tab-pricing',
    badge: 'Step 3 · Your Rate',
    title: 'Update Your Coins / Minute',
    description:
      'Change your per-minute rate and min/max call durations anytime. Edits only affect new calls—active calls stay locked.',
  },
  {
    target: 'inf-tab-earnings',
    badge: 'Step 4 · Revenue',
    title: 'Track Gross, Fee & Net Coins',
    description:
      'See every completed call with exact server-verified platform commission and your net creator share.',
  },
  {
    target: 'inf-tab-payouts',
    badge: 'Step 5 · Withdraw',
    title: 'Add Bank / UPI & Cash Out',
    description:
      'Save your payout details (encrypted with AES-256-GCM) and submit payout requests for admin approval.',
  },
];

interface InfluencerTourProps {
  open: boolean;
  onClose: () => void;
  steps: TourStep[];
  ctaHref?: string;
  ctaLabel?: string;
}

export function InfluencerTour({
  open,
  onClose,
  steps,
  ctaHref = '/register?role=INFLUENCER',
  ctaLabel = 'Join as Influencer',
}: InfluencerTourProps) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [viewport, setViewport] = useState({ w: 1200, h: 800 });

  const step = steps[index];

  const updateRect = useCallback(() => {
    if (!open || !step) return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
    });
  }, [open, step]);

  useEffect(() => {
    if (!open) {
      setIndex(0);
      setRect(null);
      return;
    }
    const el = document.querySelector(`[data-tour="${steps[index]?.target}"]`) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const t1 = setTimeout(updateRect, 120);
    const t2 = setTimeout(updateRect, 420);
    window.addEventListener('scroll', updateRect, true);
    window.addEventListener('resize', updateRect);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('scroll', updateRect, true);
      window.removeEventListener('resize', updateRect);
    };
  }, [open, index, steps, updateRect]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(steps.length - 1, i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, steps.length, onClose]);

  const isLast = index === steps.length - 1;
  const isMobile = viewport.w < 640;

  // Smart tooltip card placement (never overflows viewport)
  let cardStyle: MotionStyle = { bottom: 20, left: '50%', transform: 'translateX(-50%)', width: 'min(92vw, 380px)' };
  if (rect && !isMobile) {
    const pad = 16;
    const cardWidth = 370;
    const estimatedCardHeight = 235;
    const spaceBelow = viewport.h - (rect.top + rect.height);
    const placeBelow = spaceBelow >= estimatedCardHeight + pad || rect.top < estimatedCardHeight;
    const rawTop = placeBelow ? rect.top + rect.height + pad : Math.max(16, rect.top - estimatedCardHeight - pad);
    const clampedTop = Math.min(Math.max(16, rawTop), Math.max(16, viewport.h - estimatedCardHeight - 16));
    const centeredLeft = rect.left + rect.width / 2 - cardWidth / 2;
    const clampedLeft = Math.min(Math.max(16, centeredLeft), Math.max(16, viewport.w - cardWidth - 16));
    cardStyle = {
      top: clampedTop,
      left: clampedLeft,
      width: cardWidth,
    };
  }

  return (
    <AnimatePresence>
      {open && step && (
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Influencer guided tour">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
          />

          {/* Spotlight Ring */}
          {rect && (
            <motion.div
              key={step.target}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{
                opacity: 1,
                scale: 1,
                top: Math.max(4, rect.top - 6),
                left: Math.max(4, rect.left - 6),
                width: Math.min(viewport.w - 8, rect.width + 12),
                height: Math.min(viewport.h - 8, rect.height + 12),
              }}
              transition={{ type: 'spring', stiffness: 280, damping: 28 }}
              className="fixed pointer-events-none rounded-2xl ring-4 ring-indigo-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] z-[71]"
            />
          )}

          {/* Floating Tooltip Card */}
          <motion.div
            key={`card-${index}`}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            style={cardStyle}
            className="fixed z-[72] card p-5 shadow-2xl border-indigo-500/40 bg-[rgb(var(--surface))]"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 border border-indigo-500/25 px-2.5 py-0.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                <Compass className="h-3 w-3" /> {step.badge}
              </span>
              <button
                onClick={onClose}
                className="btn-ghost !p-1 -mt-1 -mr-1"
                aria-label="Close tour"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h3 className="mt-3 text-lg font-extrabold tracking-tight">{step.title}</h3>
            <p className="mt-1.5 text-sm text-[rgb(var(--fg-muted))] leading-relaxed">{step.description}</p>

            {step.tip && (
              <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{step.tip}</span>
              </p>
            )}

            {/* Progress Dots */}
            <div className="mt-4 flex items-center justify-between gap-3 pt-3 border-t border-[rgb(var(--border))]">
              <div className="flex items-center gap-1.5">
                {steps.map((s, i) => (
                  <button
                    key={s.target}
                    onClick={() => setIndex(i)}
                    aria-label={`Go to step ${i + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      i === index ? 'w-5 bg-indigo-500' : 'w-1.5 bg-[rgb(var(--border))] hover:bg-indigo-400/60'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                {index > 0 ? (
                  <button onClick={() => setIndex((i) => i - 1)} className="btn-secondary !py-1.5 !px-3 text-xs">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                ) : (
                  <button onClick={onClose} className="btn-ghost !py-1.5 !px-2.5 text-xs">
                    Skip
                  </button>
                )}

                {isLast ? (
                  ctaHref ? (
                    <Link href={ctaHref} onClick={onClose} className="btn-primary !py-1.5 !px-3.5 text-xs">
                      {ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <button onClick={onClose} className="btn-primary !py-1.5 !px-3.5 text-xs">
                      {ctaLabel}
                    </button>
                  )
                ) : (
                  <button onClick={() => setIndex((i) => i + 1)} className="btn-primary !py-1.5 !px-3.5 text-xs">
                    Next <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
