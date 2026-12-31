'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './providers';

export function Footer() {
  const pathname = usePathname();
  const { user } = useAuth();
  const isInfluencer = user?.role === 'INFLUENCER';

  // Logo-only footer on the landing page and for logged-in influencers
  if (pathname === '/' || isInfluencer) {
    return (
      <footer className="border-t border-[rgb(var(--border))] bg-[rgb(var(--surface))] mt-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 flex items-center justify-center">
          <Link href={isInfluencer ? '/dashboard/influencer' : '/'} className="flex items-center gap-2 font-extrabold text-lg">
            <img
              src="/star-call-icon.png"
              alt="Star Call"
              className="h-8 w-8 object-contain"
            />
            <span className="tracking-tight">
              <span className="text-blue-700 dark:text-sky-400">Star</span>{' '}
              <span className="text-violet-700 dark:text-violet-400">Call</span>
            </span>
          </Link>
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
              <img
                src="/star-call-icon.png"
                alt="Star Call"
                className="h-8 w-8 object-contain"
              />
              <span className="tracking-tight">
                <span className="text-blue-700 dark:text-sky-400">Star</span>{' '}
                <span className="text-violet-700 dark:text-violet-400">Call</span>
              </span>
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
          <span>© {new Date().getFullYear()} Star Call. All rights reserved.</span>
          <span>Built for authentic 1-to-1 creator conversations.</span>
        </div>
      </div>
    </footer>
  );
}
