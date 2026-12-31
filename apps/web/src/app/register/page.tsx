'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Coins, UserPlus } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/providers';

function RegisterForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const { loginWithTokens, toast } = useAuth();
  const [role, setRole] = useState<'USER' | 'INFLUENCER'>(sp.get('role') === 'INFLUENCER' ? 'INFLUENCER' : 'USER');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState(sp.get('ref') || '');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [coinsPerMinute, setCoinsPerMinute] = useState(25);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [categories, setCategories] = useState<Array<{ name: string; slug: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/influencers/categories', { skipAuth: true })
      .then((c) => setCategories(c || []))
      .catch(() => {});
  }, []);

  const toggleCat = (slug: string) => {
    setSelectedCategories((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload: any = {
        fullName,
        email: email || undefined,
        phone: phone || undefined,
        password,
        role,
        referralCode: referralCode || undefined,
      };
      if (role === 'INFLUENCER') {
        payload.username = username || undefined;
        payload.bio = bio || undefined;
        payload.coinsPerMinute = Number(coinsPerMinute);
        payload.categorySlugs = selectedCategories;
      }
      const data = await apiFetch('/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify(payload),
      });
      loginWithTokens(data.accessToken, data.refreshToken, data.user);
      toast({
        title: role === 'INFLUENCER' ? 'Creator application submitted!' : 'Account created!',
        message:
          role === 'INFLUENCER'
            ? 'You can set up your profile while awaiting admin approval.'
            : 'Recharge coins to start your first live video call.',
        variant: 'success',
      });
      router.push(role === 'INFLUENCER' ? '/dashboard/influencer' : '/wallet');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <div className="card p-7 shadow-xl">
        <div className="text-center mb-6">
          <img
            src="/star-call-icon.png"
            alt="Star Call"
            className="mx-auto h-14 w-14 object-contain mb-3 drop-shadow"
          />
          <h1 className="text-2xl font-extrabold">
            Create your <span className="text-blue-700 dark:text-sky-400">Star</span>{' '}
            <span className="text-violet-700 dark:text-violet-400">Call</span> account
          </h1>
          <p className="text-xs text-[rgb(var(--fg-muted))] mt-1">Join as a fan or monetize your time as an influencer</p>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[rgb(var(--surface-muted))] mb-6">
          <button
            type="button"
            onClick={() => setRole('USER')}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              role === 'USER' ? 'bg-[rgb(var(--surface))] shadow text-indigo-500' : 'text-[rgb(var(--fg-muted))]'
            }`}
          >
            User / Fan
          </button>
          <button
            type="button"
            onClick={() => setRole('INFLUENCER')}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              role === 'INFLUENCER' ? 'bg-[rgb(var(--surface))] shadow text-violet-500' : 'text-[rgb(var(--fg-muted))]'
            }`}
          >
            Influencer / Creator
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold mb-1 block">Full Name</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" className="input-field" />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold mb-1 block">Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="input-field" />
            </div>
            <div>
              <label className="text-xs font-semibold mb-1 block">Mobile Number</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" className="input-field" />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold mb-1 block">Password (min 8 chars)</label>
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Strong password" className="input-field" />
          </div>

          {role === 'INFLUENCER' && (
            <div className="space-y-4 pt-3 border-t border-[rgb(var(--border))]">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold mb-1 block">Creator Handle</label>
                  <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="yourhandle" className="input-field" />
                </div>
                <div>
                  <label className="text-xs font-semibold mb-1 block flex items-center gap-1">
                    <Coins className="h-3.5 w-3.5 text-amber-500" /> Your Rate (Coins / Min)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    required
                    value={coinsPerMinute}
                    onChange={(e) => setCoinsPerMinute(Number(e.target.value))}
                    className="input-field"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold mb-1 block">Short Bio</label>
                <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell fans what you can help with on a live call..." className="input-field" />
              </div>
              <div>
                <label className="text-xs font-semibold mb-1.5 block">Categories</label>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((c) => (
                    <button
                      type="button"
                      key={c.slug}
                      onClick={() => toggleCat(c.slug)}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium border transition ${
                        selectedCategories.includes(c.slug)
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'border-[rgb(var(--border))]'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 rounded-lg p-2.5">
                Creator accounts require admin approval before accepting paid video calls.
              </p>
            </div>
          )}

          {role === 'USER' && (
            <div>
              <label className="text-xs font-semibold mb-1 block">Referral Code (optional)</label>
              <input value={referralCode} onChange={(e) => setReferralCode(e.target.value.toUpperCase())} placeholder="e.g. ARJUN50" className="input-field" />
            </div>
          )}

          {error && <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-lg p-2.5">{error}</p>}

          <button type="submit" disabled={loading} className="btn-primary w-full !py-3">
            <UserPlus className="h-4 w-4" /> {loading ? 'Creating account...' : role === 'INFLUENCER' ? 'Apply as Creator' : 'Create Account'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[rgb(var(--fg-muted))]">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-indigo-500 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm">Loading...</div>}>
      <RegisterForm />
    </Suspense>
  );
}
