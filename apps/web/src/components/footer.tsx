'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, Video } from 'lucide-react';
import { triggerInfluencerTour } from './influencer-tour';

export function Footer() {
  const pathname = usePathname();

  // Simple, focused influencer-only footer on the landing page
  if (pathname === '/') {
    return (
      <footer className="border-t border-[rgb(var(--border))] bg-[rgb(var(--surface))] mt-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
              <Video className="h-3.5 w-3.5" />
            </span>
            <span className="font-bold">Callora</span>
            <span className="text-xs text-[rgb(var(--fg-muted))]">
              · Built for Creators · © {new Date().getFullYear()}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-[rgb(var(--fg-muted))]">
            <button
              type="button"
              onClick={triggerInfluencerTour}
              className="inline-flex items-center gap-1 text-indigo-500 hover:text-indigo-400 font-semibold transition"
            >
              <Compass className="h-3.5 w-3.5" /> How It Works
            </button>
            <Link href="/register?role=INFLUENCER" className="hover:text-[rgb(var(--fg))] transition">
              Join as Influencer
            </Link>
            <Link href="/login" className="hover:text-[rgb(var(--fg))] transition">
              Creator Login
            </Link>
            <Link href="/legal/privacy" className="hover:text-[rgb(var(--fg))] transition">
              Privacy
            </Link>
            <Link href="/legal/terms" className="hover:text-[rgb(var(--fg))] transition">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-[rgb(var(--border))] bg-[rgb(var(--surface))] mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="flex items-center gap-2 font-extrabold text-lg">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
                <Video className="h-4 w-4" />
              </span>
              Callora
            </Link>
            <p className="mt-3 text-sm text-[rgb(var(--fg-muted))] leading-relaxed">
              Live 1-to-1 video calls with verified creators. Transparent per-minute coin pricing set independently by every influencer.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold mb-3">Platform</h4>
            <ul className="space-y-2 text-sm text-[rgb(var(--fg-muted))]">
              <li><Link href="/explore" className="hover:text-[rgb(var(--fg))]">Explore Influencers</Link></li>
              <li><Link href="/wallet" className="hover:text-[rgb(var(--fg))]">Recharge Coins</Link></li>
              <li><Link href="/register?role=INFLUENCER" className="hover:text-[rgb(var(--fg))]">Join as Creator</Link></li>
              <li><Link href="/#how-it-works" className="hover:text-[rgb(var(--fg))]">How It Works</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold mb-3">Trust & Legal</h4>
            <ul className="space-y-2 text-sm text-[rgb(var(--fg-muted))]">
              <li><Link href="/legal/privacy" className="hover:text-[rgb(var(--fg))]">Privacy Policy</Link></li>
              <li><Link href="/legal/terms" className="hover:text-[rgb(var(--fg))]">Terms of Service</Link></li>
              <li><Link href="/support" className="hover:text-[rgb(var(--fg))]">Help & Disputes</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold mb-3">Payments & Safety</h4>
            <p className="text-xs text-[rgb(var(--fg-muted))] leading-relaxed">
              Payments verified server-side via Razorpay. Video rooms secured via LiveKit WebRTC with no default call recording.
            </p>
          </div>
        </div>
        <div className="mt-10 pt-6 border-t border-[rgb(var(--border))] flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-[rgb(var(--fg-muted))]">
          <span>© {new Date().getFullYear()} Callora. All rights reserved.</span>
          <span>Built for authentic 1-to-1 creator conversations.</span>
        </div>
      </div>
    </footer>
  );
}
