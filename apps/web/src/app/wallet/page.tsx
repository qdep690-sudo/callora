'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  Copy,
  Gift,
  Printer,
  Receipt,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { useAuth } from '@/components/providers';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

export default function WalletPage() {
  const { user, refreshUser, toast } = useAuth();
  const [walletData, setWalletData] = useState<any>(null);
  const [packages, setPackages] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [txFilter, setTxFilter] = useState('');
  const [referrals, setReferrals] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [processingPkgId, setProcessingPkgId] = useState<string | null>(null);
  const [simOrder, setSimOrder] = useState<any>(null);
  const [receipt, setReceipt] = useState<any>(null);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [w, p, tx, ref] = await Promise.all([
        apiFetch('/wallet'),
        apiFetch('/wallet/packages', { skipAuth: true }),
        apiFetch(`/wallet/transactions${txFilter ? `?type=${txFilter}` : ''}`),
        apiFetch('/referrals/me').catch(() => null),
      ]);
      setWalletData(w);
      setPackages(p || []);
      setTransactions(tx?.items || []);
      setReferrals(ref);
    } catch (e: any) {
      toast({ title: 'Could not load wallet', message: e.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [user, txFilter, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadRazorpayScript = () =>
    new Promise<boolean>((resolve) => {
      if (window.Razorpay) return resolve(true);
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });

  const startRecharge = async (pkg: any) => {
    setProcessingPkgId(pkg.id);
    try {
      const order = await apiFetch('/wallet/recharge', {
        method: 'POST',
        body: JSON.stringify({ packageId: pkg.id }),
      });

      if (order.isSimulated) {
        setSimOrder(order);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast({ title: 'Razorpay SDK failed to load', variant: 'error' });
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'Star Call',
        description: `${order.package.name} (${order.package.totalCoins} coins)`,
        order_id: order.providerOrderId,
        handler: async (resp: any) => {
          try {
            await apiFetch('/payments/verify', {
              method: 'POST',
              body: JSON.stringify({
                providerOrderId: resp.razorpay_order_id,
                providerPaymentId: resp.razorpay_payment_id,
                signature: resp.razorpay_signature,
              }),
            });
            toast({ title: 'Coins credited!', message: `${order.package.totalCoins} coins added to your wallet.`, variant: 'success' });
            await refreshUser();
            await loadAll();
          } catch (e: any) {
            toast({ title: 'Verification failed', message: e.message, variant: 'error' });
          }
        },
        prefill: {
          name: user?.profile?.fullName || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        theme: { color: '#6366f1' },
      });
      rzp.open();
    } catch (e: any) {
      toast({ title: 'Recharge failed', message: e.message, variant: 'error' });
    } finally {
      setProcessingPkgId(null);
    }
  };

  const confirmSimulatedPayment = async () => {
    if (!simOrder) return;
    try {
      await apiFetch('/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          providerOrderId: simOrder.providerOrderId,
          providerPaymentId: `pay_sim_${Date.now()}`,
          signature: 'simulated_dev_signature',
          method: 'simulated_upi',
        }),
      });
      toast({
        title: 'Recharge Successful!',
        message: `${simOrder.package.totalCoins} coins credited to your wallet.`,
        variant: 'success',
      });
      setSimOrder(null);
      await refreshUser();
      await loadAll();
    } catch (e: any) {
      toast({ title: 'Payment error', message: e.message, variant: 'error' });
    }
  };

  const openReceipt = async (orderId: string) => {
    try {
      const r = await apiFetch(`/wallet/orders/${orderId}/receipt`);
      setReceipt(r);
    } catch (e: any) {
      toast({ title: 'Could not load receipt', message: e.message, variant: 'error' });
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <Wallet className="mx-auto h-12 w-12 text-amber-500 mb-3" />
        <h1 className="text-2xl font-bold">Sign in to view your wallet</h1>
        <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">Recharge coins and track all your transactions.</p>
        <Link href="/login?next=/wallet" className="btn-primary mt-6">Sign In</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Coin Wallet</h1>
          <p className="text-sm text-[rgb(var(--fg-muted))] mt-1">
            Prepaid coins for live 1-to-1 creator video calls. Server-verified ledger.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-500 font-medium">
          <ShieldCheck className="h-4 w-4" /> Protected by Razorpay HMAC verification & idempotency
        </span>
      </div>

      {/* Balance Hero + Referral */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 card p-6 sm:p-8 bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 text-white border-0 shadow-glow">
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">Available Coin Balance</p>
          <div className="mt-2 flex items-center gap-3">
            <Coins className="h-10 w-10 text-amber-300" />
            <span className="text-4xl sm:text-5xl font-extrabold">
              {(walletData?.balanceCoins ?? user.wallet?.balanceCoins ?? 0).toLocaleString()}
            </span>
            <span className="text-sm text-indigo-100 font-medium">coins</span>
          </div>
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-white/15 text-xs">
            <div>
              <p className="text-indigo-200">Purchased</p>
              <p className="font-bold text-base mt-0.5">{(walletData?.totalCoinsPurchased ?? 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-indigo-200">Bonus Earned</p>
              <p className="font-bold text-base mt-0.5 text-amber-300">{(walletData?.totalBonusCoins ?? 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-indigo-200">Spent on Calls</p>
              <p className="font-bold text-base mt-0.5">{(walletData?.totalCoinsSpent ?? 0).toLocaleString()}</p>
            </div>
            <div>
              <p className="text-indigo-200">Refunded</p>
              <p className="font-bold text-base mt-0.5 text-emerald-300">{(walletData?.totalCoinsRefunded ?? 0).toLocaleString()}</p>
            </div>
          </div>
        </div>

        {/* Referral Card */}
        <div className="card p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-indigo-500 font-bold text-sm">
              <Gift className="h-4 w-4" /> Refer & Earn Coins
            </div>
            <p className="mt-2 text-xs text-[rgb(var(--fg-muted))] leading-relaxed">
              Share your code with friends. When they complete their first recharge, you both earn bonus coins automatically.
            </p>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-[rgb(var(--surface-muted))] p-3 border border-[rgb(var(--border))]">
              <code className="font-mono font-bold text-sm flex-1 tracking-wider">
                {referrals?.referralCode || user.referralCode}
              </code>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(referrals?.referralCode || user.referralCode);
                  toast({ title: 'Referral code copied!', variant: 'success' });
                }}
                className="btn-ghost !p-1.5"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[rgb(var(--border))] flex justify-between text-xs">
            <span className="text-[rgb(var(--fg-muted))]">Referred: <b>{referrals?.totalReferred ?? 0}</b></span>
            <span className="text-emerald-500 font-semibold">+{referrals?.totalBonusEarned ?? 0} bonus</span>
          </div>
        </div>
      </div>

      {/* Recharge Packages */}
      <section>
        <h2 className="text-xl font-bold mb-4">Recharge Packages</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {packages.map((pkg) => (
            <div
              key={pkg.id}
              className={`card p-5 relative flex flex-col justify-between ${
                pkg.isPopular ? 'border-amber-500 ring-2 ring-amber-500/20' : ''
              }`}
            >
              {pkg.promoTag && (
                <span className="absolute -top-2.5 right-3 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold text-slate-950">
                  {pkg.promoTag}
                </span>
              )}
              <div>
                <h3 className="font-bold text-base">{pkg.name}</h3>
                <p className="text-xs text-[rgb(var(--fg-muted))] mt-1 min-h-[2rem]">{pkg.description}</p>
                <p className="mt-3 text-2xl font-extrabold">{formatInr(pkg.priceInr)}</p>
                <div className="mt-2 coin-pill">
                  <Coins className="h-3.5 w-3.5" /> {pkg.totalCoins.toLocaleString()} Coins
                </div>
                <p className="text-[11px] text-[rgb(var(--fg-muted))] mt-2">
                  {pkg.baseCoins} base {pkg.bonusCoins > 0 ? `+ ${pkg.bonusCoins} bonus` : ''}
                </p>
              </div>
              <button
                onClick={() => startRecharge(pkg)}
                disabled={processingPkgId === pkg.id}
                className="btn-primary w-full mt-5 !py-2.5 text-xs"
              >
                {processingPkgId === pkg.id ? 'Creating order...' : `Buy for ${formatInr(pkg.priceInr)}`}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Orders + Receipts */}
      {walletData?.recentOrders?.length > 0 && (
        <section>
          <h2 className="text-xl font-bold mb-4">Recharge Orders & Receipts</h2>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[rgb(var(--surface-muted))] text-xs text-[rgb(var(--fg-muted))] uppercase">
                <tr>
                  <th className="p-3 text-left">Receipt</th>
                  <th className="p-3 text-left">Package</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-right">Coins</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgb(var(--border))]">
                {walletData.recentOrders.map((o: any) => (
                  <tr key={o.id}>
                    <td className="p-3 font-mono text-xs">{o.receiptNumber}</td>
                    <td className="p-3 font-medium">{o.package?.name}</td>
                    <td className="p-3 text-right">{formatInr(o.amountInr)}</td>
                    <td className="p-3 text-right font-semibold text-amber-500">+{o.totalCoins}</td>
                    <td className="p-3 text-center">
                      <span
                        className={`badge ${
                          o.status === 'SUCCESS'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : o.status === 'FAILED'
                            ? 'bg-rose-500/15 text-rose-500'
                            : 'bg-amber-500/15 text-amber-500'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button onClick={() => openReceipt(o.id)} className="btn-ghost !py-1 !px-2 text-xs">
                        <Receipt className="h-3.5 w-3.5" /> Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Immutable Wallet Transaction Ledger */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-xl font-bold">Wallet Transaction Ledger</h2>
          <select value={txFilter} onChange={(e) => setTxFilter(e.target.value)} className="input-field !w-auto !py-1.5 text-xs">
            <option value="">All Transactions</option>
            <option value="RECHARGE">Recharges</option>
            <option value="CALL_DEBIT">Call Deductions</option>
            <option value="REFUND">Refunds</option>
            <option value="REFERRAL_BONUS">Referral Bonus</option>
            <option value="BONUS">Bonus Coins</option>
          </select>
        </div>

        <div className="card divide-y divide-[rgb(var(--border))]">
          {loading ? (
            <div className="p-8 text-center text-sm text-[rgb(var(--fg-muted))]">Loading ledger...</div>
          ) : transactions.length === 0 ? (
            <div className="p-10 text-center text-sm text-[rgb(var(--fg-muted))]">No transactions yet.</div>
          ) : (
            transactions.map((tx) => (
              <div key={tx.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      tx.direction === 'CREDIT' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'
                    }`}
                  >
                    {tx.direction === 'CREDIT' ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                  </span>
                  <div>
                    <p className="font-semibold text-sm">{tx.description}</p>
                    <p className="text-xs text-[rgb(var(--fg-muted))]">
                      {tx.type} · {new Date(tx.createdAt).toLocaleString()} · Balance after: {tx.balanceAfter}
                    </p>
                  </div>
                </div>
                <span className={`font-bold text-sm shrink-0 ${tx.direction === 'CREDIT' ? 'text-emerald-500' : 'text-rose-500'}`}>
                  {tx.direction === 'CREDIT' ? '+' : '-'}
                  {tx.amountCoins} coins
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Simulated Dev Razorpay Checkout Modal */}
      {simOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="card w-full max-w-sm p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-[11px] font-bold uppercase text-amber-500">Dev Simulation Checkout</p>
                <h3 className="text-lg font-bold">Star Call Coins</h3>
              </div>
              <button onClick={() => setSimOrder(null)} className="btn-ghost !p-1"><X className="h-4 w-4" /></button>
            </div>
            <div className="rounded-xl bg-[rgb(var(--surface-muted))] p-4 space-y-2 text-sm">
              <div className="flex justify-between"><span>Package</span><b>{simOrder.package.name}</b></div>
              <div className="flex justify-between"><span>Base + Bonus</span><b>{simOrder.package.baseCoins} + {simOrder.package.bonusCoins}</b></div>
              <div className="flex justify-between"><span>Total Coins</span><b className="text-amber-500">{simOrder.package.totalCoins}</b></div>
              <div className="flex justify-between pt-2 border-t border-[rgb(var(--border))]"><span>Payable</span><b className="text-lg">{formatInr(simOrder.amountInr)}</b></div>
            </div>
            <p className="text-[11px] text-[rgb(var(--fg-muted))] mt-3">
              Razorpay live keys are not set in this environment. Confirming sends a simulated order through the exact backend verification pipeline.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button onClick={() => setSimOrder(null)} className="btn-secondary">Cancel</button>
              <button onClick={confirmSimulatedPayment} className="btn-primary">Pay & Credit</button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="card w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg">Payment Receipt</h3>
              <button onClick={() => setReceipt(null)} className="btn-ghost !p-1"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2 text-xs border-y border-[rgb(var(--border))] py-4">
              <div className="flex justify-between"><span className="text-[rgb(var(--fg-muted))]">Receipt #</span><span className="font-mono font-bold">{receipt.receiptNumber}</span></div>
              <div className="flex justify-between"><span className="text-[rgb(var(--fg-muted))]">Order ID</span><span className="font-mono">{receipt.providerOrderId}</span></div>
              <div className="flex justify-between"><span className="text-[rgb(var(--fg-muted))]">Package</span><span>{receipt.packageName}</span></div>
              <div className="flex justify-between"><span className="text-[rgb(var(--fg-muted))]">Coins Credited</span><span className="font-bold">{receipt.totalCoins} ({receipt.baseCoins} + {receipt.bonusCoins} bonus)</span></div>
              <div className="flex justify-between"><span className="text-[rgb(var(--fg-muted))]">GST (included)</span><span>{formatInr(receipt.taxInr)}</span></div>
              <div className="flex justify-between font-bold text-sm pt-2 border-t border-[rgb(var(--border))]"><span>Total Paid</span><span>{formatInr(receipt.amountInr)}</span></div>
            </div>
            <div className="mt-4 flex gap-3">
              <button onClick={() => window.print()} className="btn-primary flex-1 text-xs">
                <Printer className="h-4 w-4" /> Print / Save PDF
              </button>
              <button onClick={() => setReceipt(null)} className="btn-secondary text-xs">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
