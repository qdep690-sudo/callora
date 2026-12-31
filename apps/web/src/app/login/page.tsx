'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/providers';

function LoginForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const { loginWithTokens, toast } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ identifier, password }),
      });
      loginWithTokens(data.accessToken, data.refreshToken, data.user);
      toast({ title: 'Welcome back!', message: `Signed in as ${data.user.profile?.fullName || data.user.email}`, variant: 'success' });

      const next = sp.get('next');
      if (next) {
        router.push(next);
      } else if (data.user.role === 'ADMIN') {
        router.push('/dashboard/admin');
      } else if (data.user.role === 'INFLUENCER') {
        router.push('/dashboard/influencer');
      } else {
        router.push('/explore');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (email: string, pass: string) => {
    setIdentifier(email);
    setPassword(pass);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="card p-7 shadow-xl">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/star-call-icon.png"
            alt="Star Call"
            className="h-14 w-14 object-contain mb-3 drop-shadow"
          />
          <h1 className="text-2xl font-extrabold">
            Sign in to <span className="text-blue-700 dark:text-sky-400">Star</span>{' '}
            <span className="text-violet-700 dark:text-violet-400">Call</span>
          </h1>
          <p className="text-xs text-[rgb(var(--fg-muted))] mt-1">Email or mobile number login</p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold mb-1.5 block">Email or Mobile Number</label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="arjun@callora.app or +919876543210"
              className="input-field"
            />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-semibold">Password</label>
              <Link href="/forgot-password" className="text-xs text-indigo-500 hover:underline">
                Forgot password?
              </Link>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="input-field"
            />
          </div>

          {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-lg p-2.5">{error}</p>}

          <button type="submit" disabled={loading} className="btn-primary w-full !py-3">
            <LogIn className="h-4 w-4" /> {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {/* Demo Quick Fill Accounts */}
        <div className="mt-6 pt-5 border-t border-[rgb(var(--border))]">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[rgb(var(--fg-muted))] flex items-center gap-1.5 mb-2.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Quick Demo Accounts
          </p>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <button type="button" onClick={() => quickFill('arjun@callora.app', 'Demo@1234')} className="btn-secondary !py-1.5 !px-2 text-[11px]">
              User
            </button>
            <button type="button" onClick={() => quickFill('rahul@callora.app', 'Demo@1234')} className="btn-secondary !py-1.5 !px-2 text-[11px]">
              Influencer
            </button>
            <button type="button" onClick={() => quickFill('admin@callora.app', 'Admin@1234')} className="btn-secondary !py-1.5 !px-2 text-[11px]">
              Admin
            </button>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-[rgb(var(--fg-muted))]">
          New to Star Call?{' '}
          <Link href="/register" className="font-semibold text-indigo-500 hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm">Loading...</div>}>
      <LoginForm />
    </Suspense>
  );
}
