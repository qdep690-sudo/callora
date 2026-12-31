'use client';

import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/providers';

export default function SupportPage() {
  const { user, toast } = useAuth();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [complaints, setComplaints] = useState<any[]>([]);

  const load = async () => {
    if (!user) return;
    const res = await apiFetch('/complaints/mine').catch(() => []);
    setComplaints(res || []);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/complaints', { method: 'POST', body: JSON.stringify({ subject, description }) });
      setSubject('');
      setDescription('');
      toast({ title: 'Complaint submitted', message: 'Our support team will review shortly.', variant: 'success' });
      load();
    } catch (err: any) {
      toast({ title: 'Error', message: err.message, variant: 'error' });
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold">Help, Safety & Disputes</h1>
        <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">Report billing issues, inappropriate behaviour, or payment concerns.</p>
      </div>
      {user ? (
        <form onSubmit={submit} className="card p-6 space-y-4">
          <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="input-field" />
          <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your issue clearly..." className="input-field" />
          <button type="submit" className="btn-primary">Submit Ticket</button>
        </form>
      ) : (
        <div className="card p-6 text-sm text-[rgb(var(--fg-muted))]">Please sign in to submit or track a dispute ticket.</div>
      )}
      {complaints.length > 0 && (
        <div className="card divide-y divide-[rgb(var(--border))]">
          {complaints.map((c) => (
            <div key={c.id} className="p-4 flex justify-between items-start gap-4">
              <div>
                <p className="font-semibold text-sm">{c.subject}</p>
                <p className="text-xs text-[rgb(var(--fg-muted))] mt-1">{c.description}</p>
              </div>
              <span className="badge bg-indigo-500/15 text-indigo-400">{c.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
