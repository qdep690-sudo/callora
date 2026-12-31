'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Coins, PhoneCall, Star, Video } from 'lucide-react';
import { apiFetch, formatDuration } from '@/lib/api';
import { useAuth } from '@/components/providers';

export default function CallHistoryPage() {
  const { user, toast } = useAuth();
  const [calls, setCalls] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewCall, setReviewCall] = useState<any>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/calls/history');
      setCalls(res?.items || []);
    } catch (e: any) {
      toast({ title: 'Could not load history', message: e.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/reviews', {
        method: 'POST',
        body: JSON.stringify({ callId: reviewCall.id, rating, comment }),
      });
      toast({ title: 'Review submitted!', variant: 'success' });
      setReviewCall(null);
      setComment('');
      load();
    } catch (err: any) {
      toast({ title: 'Error', message: err.message, variant: 'error' });
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <PhoneCall className="mx-auto h-12 w-12 text-indigo-500 mb-3" />
        <h1 className="text-2xl font-bold">Sign in to view your calls</h1>
        <Link href="/login?next=/calls" className="btn-primary mt-6">Sign In</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex items-end justify-between mb-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">My Video Calls</h1>
          <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">History, locked per-minute rates, coin usage, and reviews.</p>
        </div>
        <Link href="/explore" className="btn-primary">
          <Video className="h-4 w-4" /> Start New Call
        </Link>
      </div>

      <div className="card overflow-x-auto">
        {loading ? (
          <div className="p-10 text-center text-sm text-[rgb(var(--fg-muted))]">Loading call history...</div>
        ) : calls.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-semibold">No calls yet</p>
            <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">Explore creators and start your first live video call.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-[rgb(var(--surface-muted))] text-xs uppercase text-[rgb(var(--fg-muted))]">
              <tr>
                <th className="p-3.5 text-left">Creator</th>
                <th className="p-3.5 text-left">Date</th>
                <th className="p-3.5 text-right">Rate</th>
                <th className="p-3.5 text-right">Duration</th>
                <th className="p-3.5 text-right">Coins</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgb(var(--border))]">
              {calls.map((c) => (
                <tr key={c.id}>
                  <td className="p-3.5 font-semibold">
                    {user.role === 'INFLUENCER' ? c.user?.profile?.fullName : c.influencer?.profile?.stageName || c.influencer?.username}
                  </td>
                  <td className="p-3.5 text-xs text-[rgb(var(--fg-muted))]">{new Date(c.createdAt).toLocaleString()}</td>
                  <td className="p-3.5 text-right text-xs">{c.agreedCoinsPerMinute}/min</td>
                  <td className="p-3.5 text-right font-mono text-xs">{formatDuration(c.billableSeconds)}</td>
                  <td className="p-3.5 text-right font-bold text-amber-500">
                    <span className="inline-flex items-center gap-1"><Coins className="h-3.5 w-3.5" /> {c.totalCoinsCharged}</span>
                  </td>
                  <td className="p-3.5 text-center">
                    <span className={`badge ${c.status === 'COMPLETED' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-slate-400'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    {['ACTIVE', 'ACCEPTED', 'RINGING'].includes(c.status) ? (
                      <Link href={`/calls/${c.id}`} className="btn-primary !py-1 !px-2.5 text-xs">Join</Link>
                    ) : user.role === 'USER' && c.status === 'COMPLETED' && !c.review ? (
                      <button onClick={() => setReviewCall(c)} className="btn-secondary !py-1 !px-2.5 text-xs">
                        <Star className="h-3 w-3" /> Review
                      </button>
                    ) : c.review ? (
                      <span className="text-xs text-amber-400 font-semibold">★ {c.review.rating}.0</span>
                    ) : (
                      <span className="text-xs text-[rgb(var(--fg-muted))]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {reviewCall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <form onSubmit={submitReview} className="card w-full max-w-sm p-6">
            <h3 className="font-bold text-lg">Rate your call</h3>
            <div className="flex justify-center gap-2 my-4">
              {[1, 2, 3, 4, 5].map((s) => (
                <button key={s} type="button" onClick={() => setRating(s)}>
                  <Star className={`h-7 w-7 ${s <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-500'}`} />
                </button>
              ))}
            </div>
            <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a review..." className="input-field" />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setReviewCall(null)} className="btn-secondary">Cancel</button>
              <button type="submit" className="btn-primary">Submit</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
