import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

/**
 * Landing page for Supabase password-recovery emails.
 * Supabase redirects here with a recovery session (hash/query params handled
 * by the client automatically). The user sets a new password, then we sign out
 * so they log in fresh with the new password.
 */
export const ResetPassword: React.FC = () => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setError('Password reset is unavailable: authentication is not configured.');
      return;
    }
    let cancelled = false;
    (async () => {
      // detectSessionInUrl (default) establishes the recovery session.
      const { data } = await supabase.auth.getSession();
      if (!cancelled) {
        if (data.session) setReady(true);
        else setError('This reset link is invalid or has expired. Please request a new one from the Sign In page.');
      }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled && session) setReady(true);
    });
    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setError(error.message);
      return;
    }
    await supabase.auth.signOut();
    setInfo('Password updated! Redirecting to Sign In…');
    setTimeout(() => navigate('/login'), 1200);
  };

  return (
    <main className="container mx-auto min-h-[calc(100vh-12rem)] flex flex-col justify-center items-center px-4 py-8 sm:py-12">
      <form onSubmit={handleSubmit} className="p-5 sm:p-8 bg-slate-100 rounded-lg w-full max-w-md mx-auto mb-8 text-gray-800 shadow-2xl">
        <div className="text-center mb-6">
          <span className="text-2xl font-black text-gray-900">ELITE<span className="text-green-600">WATCH</span></span>
          <p className="text-sm text-gray-500 mt-1">Set a New Password</p>
        </div>
        {error && <div className="text-red-600 text-xs mb-3 text-center font-semibold bg-red-50 border border-red-200 rounded p-2">{error}</div>}
        {info && <div className="text-green-700 text-xs mb-3 text-center font-semibold bg-green-50 border border-green-200 rounded p-2">{info}</div>}
        <div className="flex flex-col mt-4">
          <label htmlFor="new_password" className="mb-1 text-sm font-medium"><span className="font-bold text-gray-600">New Password</span></label>
          <input type="password" id="new_password" required disabled={!ready} value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm disabled:opacity-50" />
        </div>
        <div className="flex flex-col mt-4">
          <label htmlFor="confirm_password" className="mb-1 text-sm font-medium"><span className="font-bold text-gray-600">Confirm Password</span></label>
          <input type="password" id="confirm_password" required disabled={!ready} value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="••••••••" className="rounded-sm outline outline-1 outline-gray-400/40 bg-slate-100 text-black focus:outline-green-500 p-3 text-sm disabled:opacity-50" />
        </div>
        <div className="mt-6">
          <input type="submit" value="Update Password" disabled={!ready || !password} className="w-full bg-green-500 hover:bg-green-600 disabled:opacity-50 text-white font-bold rounded-sm p-3 text-sm cursor-pointer" />
        </div>
      </form>
    </main>
  );
};
