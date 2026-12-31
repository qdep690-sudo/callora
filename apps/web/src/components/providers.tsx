'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ThemeProvider } from 'next-themes';
import { io, Socket } from 'socket.io-client';
import { useRouter } from 'next/navigation';
import { apiFetch, clearTokens, getAccessToken, setTokens, WS_URL } from '@/lib/api';
import { Phone, PhoneOff, Coins } from 'lucide-react';

export interface UserSession {
  id: string;
  email?: string | null;
  phone?: string | null;
  role: 'USER' | 'INFLUENCER' | 'ADMIN';
  referralCode: string;
  profile?: {
    fullName: string;
    displayName?: string | null;
    avatarUrl?: string | null;
    bio?: string | null;
    city?: string | null;
    language?: string | null;
  } | null;
  wallet?: {
    balanceCoins: number;
    totalCoinsPurchased: number;
    totalBonusCoins: number;
    totalCoinsSpent: number;
    totalCoinsRefunded: number;
  } | null;
  influencer?: {
    id: string;
    username: string;
    approvalStatus: string;
    coinsPerMinute: number;
    isOnline: boolean;
    isAvailable: boolean;
    isVerified: boolean;
    profile?: any;
  } | null;
}

interface IncomingCall {
  callId: string;
  roomName: string;
  caller: { id: string; profile?: { fullName: string; avatarUrl?: string | null } };
  agreedCoinsPerMinute: number;
  estimatedMaxMinutes: number;
}

interface ToastMsg {
  id: string;
  title: string;
  message?: string;
  variant?: 'default' | 'success' | 'error' | 'warning';
}

interface AuthContextValue {
  user: UserSession | null;
  loading: boolean;
  socket: Socket | null;
  unreadNotifications: number;
  refreshUser: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  loginWithTokens: (accessToken: string, refreshToken: string, user: UserSession) => void;
  logout: () => Promise<void>;
  toast: (t: Omit<ToastMsg, 'id'>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside Providers');
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UserSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const toast = useCallback((t: Omit<ToastMsg, 'id'>) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { ...t, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await apiFetch('/notifications?unread=true');
      setUnreadNotifications(data?.unreadCount || 0);
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<UserSession>('/auth/me');
      setUser(me);
      refreshNotifications();
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const token = getAccessToken();
    if (!user || !token) {
      socket?.disconnect();
      setSocket(null);
      return;
    }

    const s = io(`${WS_URL}/ws`, {
      auth: { token },
      transports: ['polling', 'websocket'],
      extraHeaders: { 'ngrok-skip-browser-warning': 'true' },
    });

    s.on('notification', (notif: any) => {
      setUnreadNotifications((c) => c + 1);
      toast({ title: notif.title, message: notif.message, variant: notif.type?.includes('FAILED') ? 'error' : 'default' });
      if (notif.type === 'RECHARGE_SUCCESS' || notif.type === 'CALL_COMPLETED') {
        refreshUser();
      }
    });

    s.on('call:incoming', (payload: IncomingCall) => {
      setIncomingCall(payload);
    });

    s.on('call:cancelled', (payload: { callId: string }) => {
      setIncomingCall((prev) => (prev?.callId === payload.callId ? null : prev));
    });

    s.on('call:low_balance', (payload: { remainingBalance: number }) => {
      toast({
        title: 'Low Coin Balance',
        message: `Only ${payload.remainingBalance} coins left in your wallet.`,
        variant: 'warning',
      });
    });

    setSocket(s);
    return () => {
      s.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const loginWithTokens = useCallback(
    (accessToken: string, refreshToken: string, u: UserSession) => {
      setTokens(accessToken, refreshToken);
      setUser(u);
      refreshNotifications();
    },
    [refreshNotifications],
  );

  const logout = useCallback(async () => {
    try {
      const refreshToken = typeof window !== 'undefined' ? localStorage.getItem('callora_refresh_token') : undefined;
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    } catch {
      // ignore
    }
    clearTokens();
    socket?.disconnect();
    setSocket(null);
    setUser(null);
    setUnreadNotifications(0);
    router.push('/');
  }, [router, socket]);

  const handleAcceptIncoming = async () => {
    if (!incomingCall) return;
    try {
      await apiFetch(`/calls/${incomingCall.callId}/accept`, { method: 'POST' });
      const id = incomingCall.callId;
      setIncomingCall(null);
      router.push(`/calls/${id}`);
    } catch (e: any) {
      toast({ title: 'Could not accept call', message: e.message, variant: 'error' });
      setIncomingCall(null);
    }
  };

  const handleRejectIncoming = async () => {
    if (!incomingCall) return;
    try {
      await apiFetch(`/calls/${incomingCall.callId}/reject`, { method: 'POST' });
    } catch {
      // ignore
    }
    setIncomingCall(null);
  };

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <AuthContext.Provider
        value={{ user, loading, socket, unreadNotifications, refreshUser, refreshNotifications, loginWithTokens, logout, toast }}
      >
        {children}

        {/* Global Incoming Call Modal for Influencers */}
        {incomingCall && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="card w-full max-w-sm p-6 text-center shadow-2xl border-indigo-500/50 animate-in zoom-in-95">
              <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-indigo-500/20 ring-4 ring-indigo-500/30 animate-pulse">
                <Phone className="h-9 w-9 text-indigo-400" />
              </div>
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Incoming Live Call</p>
              <h3 className="mt-1 text-xl font-bold">{incomingCall.caller?.profile?.fullName || 'Caller'}</h3>
              <div className="mt-3 flex justify-center">
                <span className="coin-pill">
                  <Coins className="h-3.5 w-3.5" /> {incomingCall.agreedCoinsPerMinute} coins/min
                </span>
              </div>
              <p className="mt-2 text-xs text-[rgb(var(--fg-muted))]">
                Estimated affordable time: ~{incomingCall.estimatedMaxMinutes} min
              </p>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <button
                  onClick={handleRejectIncoming}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white hover:bg-rose-500 transition"
                >
                  <PhoneOff className="h-4 w-4" /> Decline
                </button>
                <button
                  onClick={handleAcceptIncoming}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-500 transition"
                >
                  <Phone className="h-4 w-4" /> Accept
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast Stack */}
        <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto card p-3.5 shadow-lg border-l-4 ${
                t.variant === 'error'
                  ? 'border-l-rose-500'
                  : t.variant === 'success'
                  ? 'border-l-emerald-500'
                  : t.variant === 'warning'
                  ? 'border-l-amber-500'
                  : 'border-l-indigo-500'
              }`}
            >
              <p className="text-sm font-semibold">{t.title}</p>
              {t.message && <p className="text-xs text-[rgb(var(--fg-muted))] mt-0.5">{t.message}</p>}
            </div>
          ))}
        </div>
      </AuthContext.Provider>
    </ThemeProvider>
  );
}
