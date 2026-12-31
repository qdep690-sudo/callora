'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [target, setTarget] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devOtp, setDevOtp] = useState('');
  const [error, setError] = useState('');

  const requestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const channel = target.includes('@') ? 'EMAIL' : 'PHONE';
      const res = await apiFetch('/auth/forgot-password', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ target, channel, purpose: 'PASSWORD_RESET' }),
      });
      if (res.devOtp) setDevOtp(res.devOtp);
      setStep('reset');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ target, code, newPassword }),
      });
      setStep('done');
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card p-7">
        <h1 className="text-xl font-bold mb-1">Reset Password</h1>
        <p className="text-xs text-[rgb(var(--fg-muted))] mb-6">Verify with OTP to set a new password.</p>
        {step === 'request' && (
          <form onSubmit={requestOtp} className="space-y-4">
            <input required value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Email or mobile number" className="input-field" />
            {error && <p className="text-xs text-rose-500">{error}</p>}
            <button type="submit" className="btn-primary w-full">Send OTP</button>
          </form>
        )}
        {step === 'reset' && (
          <form onSubmit={reset} className="space-y-4">
            {devOtp && <p className="text-xs bg-amber-500/10 text-amber-500 rounded-lg p-2">Dev OTP: <b>{devOtp}</b></p>}
            <input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit OTP" className="input-field" />
            <input required minLength={8} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password" className="input-field" />
            {error && <p className="text-xs text-rose-500">{error}</p>}
            <button type="submit" className="btn-primary w-full">Reset Password</button>
          </form>
        )}
        {step === 'done' && (
          <div className="text-center space-y-4">
            <p className="text-sm text-emerald-500 font-semibold">Password updated successfully!</p>
            <Link href="/login" className="btn-primary w-full">Go to Login</Link>
          </div>
        )}
      </div>
    </div>
  );
}
