'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Bell,
  Coins,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from './providers';
import { triggerInfluencerTour } from './influencer-tour';
import { cn } from '@/lib/api';

export function Navbar() {
  const { user, unreadNotifications, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isLanding = pathname === '/';
  const isInfluencer = user?.role === 'INFLUENCER';

  const navLinks = [
    { href: '/', label: 'Home' },
    { href: '/explore', label: 'Explore Influencers' },
    { href: '/explore#categories', label: 'Categories' },
    { href: '/#how-it-works', label: 'How It Works' },
  ];

  const dashboardHref =
    user?.role === 'ADMIN'
      ? '/dashboard/admin'
      : user?.role === 'INFLUENCER'
      ? '/dashboard/influencer'
      : '/calls';

  return (
    <header className="sticky top-0 z-40 glass-nav border-b border-[rgb(var(--border))]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <Link href={isInfluencer ? '/dashboard/influencer' : '/'} className="flex items-center gap-2 font-extrabold tracking-tight text-lg">
          <img
            src="/star-call-icon.png"
            alt="Star Call"
            className="h-9 w-9 object-contain drop-shadow-sm"
          />
          <span className="tracking-tight">
            <span className="text-blue-700 dark:text-sky-400">Star</span>{' '}
            <span className="text-violet-700 dark:text-violet-400">Call</span>
          </span>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1">
          {isInfluencer ? (
            <Link
              href="/dashboard/influencer"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-500/10"
            >
              <LayoutDashboard className="h-4 w-4" /> Creator Hub
            </Link>
          ) : isLanding ? (
            <button
              type="button"
              onClick={triggerInfluencerTour}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 transition"
            >
              <Compass className="h-4 w-4" /> How It Works
            </button>
          ) : (
            navLinks.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  'rounded-lg px-3 py-2 text-sm font-medium transition',
                  pathname === l.href
                    ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10'
                    : 'text-[rgb(var(--fg-muted))] hover:text-[rgb(var(--fg))] hover:bg-[rgb(var(--surface-muted))]',
                )}
              >
                {l.label}
              </Link>
            ))
          )}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="btn-ghost !p-2"
            aria-label="Toggle theme"
          >
            <Sun className="h-4 w-4 hidden dark:block" />
            <Moon className="h-4 w-4 block dark:hidden" />
          </button>

          {user ? (
            <>
              {!isInfluencer && (
                <Link
                  href="/wallet"
                  className="coin-pill hover:bg-amber-500/20 transition cursor-pointer"
                  title="View Wallet & Recharge"
                >
                  <Coins className="h-3.5 w-3.5" />
                  <span>{user.wallet?.balanceCoins?.toLocaleString() ?? 0}</span>
                </Link>
              )}

              <Link href="/notifications" className="btn-ghost !p-2 relative" aria-label="Notifications">
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                )}
              </Link>

              <Link
                href={dashboardHref}
                className="hidden sm:inline-flex btn-secondary !py-1.5 !px-3 text-xs"
              >
                {user.role === 'ADMIN' ? (
                  <Shield className="h-3.5 w-3.5 text-indigo-500" />
                ) : user.role === 'INFLUENCER' ? (
                  <LayoutDashboard className="h-3.5 w-3.5 text-violet-500" />
                ) : (
                  <PhoneCall className="h-3.5 w-3.5 text-emerald-500" />
                )}
                <span>
                  {user.role === 'ADMIN'
                    ? 'Admin'
                    : user.role === 'INFLUENCER'
                    ? 'Creator Hub'
                    : 'My Calls'}
                </span>
              </Link>

              <button onClick={logout} className="hidden sm:inline-flex btn-ghost !p-2" title="Logout">
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link href="/login" className="btn-ghost">
                Log in
              </Link>
              <Link href={isLanding ? '/register?role=INFLUENCER' : '/register'} className="btn-primary !py-2 !px-4">
                {isLanding ? 'Join as Influencer' : 'Get Started'}
              </Link>
            </div>
          )}

          <button onClick={() => setOpen((o) => !o)} className="md:hidden btn-ghost !p-2" aria-label="Menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="md:hidden border-t border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-4 py-3 space-y-1">
          {isInfluencer ? (
            <Link
              href="/dashboard/influencer"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-500 bg-indigo-500/10"
            >
              <LayoutDashboard className="h-4 w-4" /> Creator Hub
            </Link>
          ) : isLanding ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                triggerInfluencerTour();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-500 hover:bg-indigo-500/10"
            >
              <Compass className="h-4 w-4" /> How It Works (Guided Tour)
            </button>
          ) : (
            navLinks.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-[rgb(var(--surface-muted))]"
              >
                {l.label}
              </Link>
            ))
          )}
          {user ? (
            <>
              {!isInfluencer && (
                <Link href="/wallet" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-medium">
                  Wallet ({user.wallet?.balanceCoins ?? 0} coins)
                </Link>
              )}
              <Link href={dashboardHref} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-sm font-medium">
                Dashboard
              </Link>
              <button onClick={() => { setOpen(false); logout(); }} className="block w-full text-left rounded-lg px-3 py-2 text-sm font-medium text-rose-500">
                Logout
              </button>
            </>
          ) : (
            <div className="pt-2 flex gap-2">
              <Link href="/login" onClick={() => setOpen(false)} className="btn-secondary flex-1">
                Log in
              </Link>
              <Link
                href={isLanding ? '/register?role=INFLUENCER' : '/register'}
                onClick={() => setOpen(false)}
                className="btn-primary flex-1"
              >
                {isLanding ? 'Join as Creator' : 'Register'}
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
