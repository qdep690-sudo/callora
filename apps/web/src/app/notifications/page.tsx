'use client';

import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/components/providers';

export default function NotificationsPage() {
  const { user, refreshNotifications } = useAuth();
  const [items, setItems] = useState<any[]>([]);

  const load = async () => {
    const res = await apiFetch('/notifications');
    setItems(res?.items || []);
    refreshNotifications();
  };

  useEffect(() => {
    if (user) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const markAll = async () => {
    await apiFetch('/notifications/read-all', { method: 'PATCH' });
    load();
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-extrabold flex items-center gap-2"><Bell className="h-6 w-6 text-indigo-500" /> Notifications</h1>
        <button onClick={markAll} className="btn-secondary text-xs"><CheckCheck className="h-4 w-4" /> Mark all read</button>
      </div>
      <div className="card divide-y divide-[rgb(var(--border))]">
        {!items.length ? (
          <div className="p-10 text-center text-sm text-[rgb(var(--fg-muted))]">No notifications yet.</div>
        ) : (
          items.map((n) => (
            <div key={n.id} className={`p-4 ${!n.isRead ? 'bg-indigo-500/5' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-sm">{n.title}</p>
                <span className="text-[11px] text-[rgb(var(--fg-muted))]">{new Date(n.createdAt).toLocaleString()}</span>
              </div>
              <p className="text-xs text-[rgb(var(--fg-muted))] mt-1">{n.message}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
