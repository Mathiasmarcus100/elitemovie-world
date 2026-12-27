import React, { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { requestNotificationPermissionAndSync } from '../../lib/pwa';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

const DISMISS_KEY = 'ew_push_prompt_dismissed_until';

function isSupportedAndDefault(): boolean {
  if (typeof window === 'undefined') return false;
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return false;
  }
  return Notification.permission === 'default';
}

function recentlyDismissed(): boolean {
  try {
    const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

export const PushNotificationPrompt: React.FC = () => {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isSupportedAndDefault() || recentlyDismissed()) return;
    const timer = window.setTimeout(() => {
      if (isSupportedAndDefault() && !recentlyDismissed()) {
        setShow(true);
      }
    }, 3000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!show) return null;

  const dismiss = (days = 7) => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + days * 24 * 3600 * 1000));
    } catch { /* ignore */ }
    setShow(false);
  };

  const handleAllow = async () => {
    setBusy(true);
    try {
      let token: string | undefined;
      if (isSupabaseConfigured()) {
        const { data } = await supabase.auth.getSession();
        token = data?.session?.access_token;
      }
      await requestNotificationPermissionAndSync(token);
      setShow(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-20 left-4 right-4 sm:left-4 sm:right-auto sm:max-w-sm z-[65] rounded-2xl border border-green-500/40 bg-[#060817]/95 backdrop-blur shadow-2xl p-4 text-white">
      <button
        type="button"
        aria-label="Dismiss notification prompt"
        onClick={() => dismiss(7)}
        className="absolute top-2.5 right-2.5 text-gray-400 hover:text-white p-1"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex items-start gap-3 pr-5">
        <div className="w-9 h-9 rounded-full bg-green-500/20 border border-green-500/30 flex items-center justify-center text-green-400 shrink-0 mt-0.5">
          <Bell className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h4 className="text-xs font-black text-white">Enable EliteWatch Alerts</h4>
          <p className="text-[11px] text-gray-300 leading-relaxed">
            Allow notifications to get new movie uploads, live football alerts, and admin updates even when the app is closed.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-3">
        <button
          type="button"
          onClick={() => { void handleAllow(); }}
          disabled={busy}
          className="flex-1 py-2 px-3 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-60 text-white text-xs font-bold transition-colors"
        >
          {busy ? 'Enabling…' : 'Allow Notifications'}
        </button>
        <button
          type="button"
          onClick={() => dismiss(7)}
          className="py-2 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-semibold transition-colors"
        >
          Not Now
        </button>
      </div>
    </div>
  );
};
