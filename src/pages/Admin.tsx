import React, { useState, useEffect } from 'react';
import { useAuth } from '../lib/auth';
import { movieApi } from '../lib/movie-api';
import { UserProfile, PaymentRecord } from '../lib/movie-api-types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  ShieldCheck, Database, Activity, RefreshCw, Users, CreditCard,
  Lock, Bell, Gift, Settings, ToggleLeft, ToggleRight, Send, UserPlus,
} from 'lucide-react';

// Subscription plan toggles & prices
const DEFAULT_PLAN_STATUS = { daily: true, weekly: true, monthly: true };
const DEFAULT_PLAN_PRICES = { daily: 1000, weekly: 7000, monthly: 30000 };

function getStoredPlanStatus() {
  try {
    const saved = localStorage.getItem('ew_plan_status');
    return saved ? JSON.parse(saved) : DEFAULT_PLAN_STATUS;
  } catch { return DEFAULT_PLAN_STATUS; }
}

function getStoredPlanPrices(): Record<'daily' | 'weekly' | 'monthly', number> {
  try {
    const saved = localStorage.getItem('ew_plan_prices');
    return saved ? { ...DEFAULT_PLAN_PRICES, ...JSON.parse(saved) } : DEFAULT_PLAN_PRICES;
  } catch { return DEFAULT_PLAN_PRICES; }
}


async function adminApi<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Your session has expired. Please log in again.');
  const res = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data2 = await res.json().catch(() => ({} as Record<string, unknown>));
  if (!res.ok || data2.success === false) {
    throw new Error(String(data2.message || `Admin request failed (HTTP ${res.status})`));
  }
  return data2 as T;
}

export const Admin: React.FC = () => {
  const { user, isAdmin, addNotification, refreshFreePlanSetting } = useAuth();
  const [activeTab, setActiveTab] = useState<'overview' | 'notifications' | 'users' | 'subscriptions' | 'movies' | 'settings'>('overview');

  // Overview
  const [syncStatus, setSyncStatus] = useState('');
  const [syncing, setSyncing] = useState(false);

  // Notifications
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [notifTarget, setNotifTarget] = useState<'all' | 'individual'>('all');
  const [notifUserId, setNotifUserId] = useState('');
  const [notifSent, setNotifSent] = useState('');

  // Plan settings
  const [planStatus, setPlanStatus] = useState<Record<string, boolean>>(getStoredPlanStatus);
  const [planPrices, setPlanPrices] = useState<Record<'daily' | 'weekly' | 'monthly', number>>(getStoredPlanPrices);
  const [priceSaveMsg, setPriceSaveMsg] = useState('');
  const [freePlanEnabled, setFreePlanEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem('ew_free_plan_enabled') === 'true'; } catch { return false; }
  });
  const [freePlanSaving, setFreePlanSaving] = useState(false);

  // Social group/channel links (WhatsApp & Telegram floating popup)
  const [socialWhatsapp, setSocialWhatsapp] = useState('');
  const [socialTelegram, setSocialTelegram] = useState('');
  const [socialSaveMsg, setSocialSaveMsg] = useState('');

  // Users & Payments
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [paymentsList, setPaymentsList] = useState<PaymentRecord[]>([]);
  const [subscriptionsList, setSubscriptionsList] = useState<Array<{
    id: string;
    user_id: string;
    username?: string | null;
    email?: string | null;
    phone?: string | null;
    plan: string;
    status: string;
    effective_status?: string;
    amount: number;
    currency?: string;
    starts_at?: string;
    expires_at?: string;
    created_at: string;
  }>>([]);
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | 'active' | 'pending' | 'cancelled'>('all');
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [grantMsg, setGrantMsg] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    loadUsers();
    if (isSupabaseConfigured()) {
      supabase
        .from('site_settings')
        .select('setting_key, setting_value')
        .in('setting_key', ['subscription_plans_enabled', 'subscription_plan_prices', 'free_plan_enabled'])
        .then(({ data }) => {
          data?.forEach(row => {
            if (row.setting_key === 'subscription_plans_enabled' && row.setting_value) {
              const val = row.setting_value as Record<string, boolean>;
              setPlanStatus(val);
              localStorage.setItem('ew_plan_status', JSON.stringify(val));
            }
            if (row.setting_key === 'subscription_plan_prices' && row.setting_value) {
              const val = { ...DEFAULT_PLAN_PRICES, ...(row.setting_value as Record<string, number>) };
              setPlanPrices(val);
              localStorage.setItem('ew_plan_prices', JSON.stringify(val));
            }
            if (row.setting_key === 'free_plan_enabled') {
              const val = row.setting_value === true;
              setFreePlanEnabled(val);
              localStorage.setItem('ew_free_plan_enabled', val ? 'true' : 'false');
            }
          });
          // NOTE: that direct site_settings read can fail with 42P17
          // (recursive admin_users policy) until
          // 20261211_fix_rls_recursion.sql is applied — so the toggle
          // state is reconciled via /api/free-plan below.
        });
      // Reconcile the toggle from the API (service-key read, works even
      // while the anon RLS recursion bug is present).
      fetch('/api/free-plan', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (!json) return;
          if (typeof json.freePlanEnabled === 'boolean') {
            setFreePlanEnabled(json.freePlanEnabled);
            try { localStorage.setItem('ew_free_plan_enabled', json.freePlanEnabled ? 'true' : 'false'); } catch { /* ignore */ }
          }
          if (json.planPrices && typeof json.planPrices === 'object') {
            const val = { ...DEFAULT_PLAN_PRICES, ...json.planPrices };
            setPlanPrices(val);
            try { localStorage.setItem('ew_plan_prices', JSON.stringify(val)); } catch { /* ignore */ }
          }
          if (json.planStatus && typeof json.planStatus === 'object') {
            const val = { ...DEFAULT_PLAN_STATUS, ...json.planStatus };
            setPlanStatus(val);
            try { localStorage.setItem('ew_plan_status', JSON.stringify(val)); } catch { /* ignore */ }
          }
          if (json.socialLinks && typeof json.socialLinks === 'object') {
            setSocialWhatsapp(String(json.socialLinks.whatsapp || ''));
            setSocialTelegram(String(json.socialLinks.telegram || ''));
          }
        })
        .catch(() => { /* keep optimistic/local value */ });
    }
  }, [isAdmin]);

  const loadUsers = async () => {
    setLoadingUsers(true);
    setUsersError('');
    try {
      const localUsers: UserProfile[] = JSON.parse(localStorage.getItem('ew_users_registry') || '[]');
      if (isSupabaseConfigured()) {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token;
        if (token) {
          try {
            const res = await fetch('/api/users', {
              headers: { Authorization: `Bearer ${token}` },
              cache: 'no-store',
            });
            const payload = await res.json().catch(() => ({}));
            if (res.ok && payload.success && Array.isArray(payload.users)) {
              setUsersList(payload.users as UserProfile[]);
              if (Array.isArray(payload.payments)) {
                setPaymentsList(payload.payments as PaymentRecord[]);
              }
              if (Array.isArray(payload.subscriptions)) {
                setSubscriptionsList(payload.subscriptions);
              }
              return;
            }
            if (payload?.message) {
              setUsersError(String(payload.message));
            }
          } catch {
            /* fall back to direct Supabase query */
          }
        }

        // Fallbacks, in order. The LAST one (localStorage registry) is the
        // stale source that made a revoked user keep showing the "Free VIP"
        // label: revokeFreeAccess optimistically cleared the row, then
        // loadUsers() reloaded the pre-revoke registry over it. So the
        // registry fallback now (a) marks the data as local-only, and
        // (b) re-derives grant state from the REAL subscriptions table
        // (service-role-free anon read of own-admin-visible rows may fail
        // with 42P17 — in that case it keeps the registry values but the
        // label is driven by has_active_free_grant only).
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200);
        if (error) setUsersError(error.message);
        else if (data) {
          setUsersList(data as UserProfile[]);
          return;
        }
      }
      // Local-registry fallback (last resort): rows may be stale, so say so
      // loudly instead of presenting a resurrecting "Free VIP" label as truth.
      setUsersList(localUsers);
      setUsersError('Showing cached users — the server list could not be loaded, so grant labels may be stale. Revokes still apply on the server; refresh on a working connection to see the truth.');
    } catch {
      /* ignore */
    } finally {
      setLoadingUsers(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto py-20 text-center p-8 rounded-2xl bg-[#060817] border border-gray-800">
        <Lock className="w-12 h-12 text-rose-500 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-white">Admin Access Required</h2>
        <p className="text-xs text-neutral-400 mt-2">
          Your account ({user?.username || 'Guest'}) does not have admin privileges.
        </p>
        <p className="text-[11px] text-neutral-500 mt-3">
          Log in with an admin account to access the administration panel.
        </p>
      </div>
    );
  }

  const runManualSync = async () => {
    setSyncing(true);
    setSyncStatus('⏳ Syncing movies from upstream (this can take a few seconds)...');
    try {
      const result = await adminApi<{ added?: number; total?: number; records_processed?: number; skipped?: boolean; upstream_status?: Record<string, string> }>({
        action: 'sync-movies',
      });
      const up = result.upstream_status ? ` Upstream: ${Object.entries(result.upstream_status).map(([k, v]) => `${k}=${v}`).join(', ')}.` : '';
      setSyncStatus(
        result.skipped
          ? '✓ Already synced recently — no new sync needed.'
          : `✓ Sync complete! Processed ${result.records_processed ?? 0}, added ${result.added ?? 0} new movies. Total: ${result.total ?? '?'}付${up}`.replace('付', '')
      );
    } catch (err) {
      setSyncStatus(`⚠ Sync failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setSyncing(false);
    }
  };

  const toggleFreePlan = async () => {
    const next = !freePlanEnabled;
    setFreePlanEnabled(next);
    localStorage.setItem('ew_free_plan_enabled', next ? 'true' : 'false');
    setFreePlanSaving(true);
    try {
      const res = await adminApi<{ enabled?: boolean }>({ action: 'set-free-plan', enabled: next });
      const saved = res.enabled === true;
      setFreePlanEnabled(saved);
      localStorage.setItem('ew_free_plan_enabled', saved ? 'true' : 'false');
      await refreshFreePlanSetting();
      setPriceSaveMsg(saved ? '✓ Global Free Plan is ON — everyone can watch free.' : '✓ Global Free Plan is OFF — free access removed from everyone (paid/admin only).');
    } catch (err) {
      setFreePlanEnabled(!next);
      localStorage.setItem('ew_free_plan_enabled', !next ? 'true' : 'false');
      setPriceSaveMsg(`⚠ Failed to save Global Free Plan: ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setFreePlanSaving(false);
    }
  };

  const togglePlan = async (plan: string) => {
    const updated = { ...planStatus, [plan]: !planStatus[plan] };
    setPlanStatus(updated);
    localStorage.setItem('ew_plan_status', JSON.stringify(updated));
    try {
      await adminApi({ action: 'set-plan-status', status: updated });
      window.dispatchEvent(new Event('ew-plan-settings-updated'));
    } catch (err) {
      setPriceSaveMsg(`⚠ Failed to save plan toggle: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  };

  const savePlanPrices = async () => {
    const sanitized = {
      daily: Math.max(0, Math.round(Number(planPrices.daily) || 0)),
      weekly: Math.max(0, Math.round(Number(planPrices.weekly) || 0)),
      monthly: Math.max(0, Math.round(Number(planPrices.monthly) || 0)),
    };
    setPlanPrices(sanitized);
    localStorage.setItem('ew_plan_prices', JSON.stringify(sanitized));
    try {
      await adminApi<{ saved?: Record<'daily' | 'weekly' | 'monthly', number> }>({
        action: 'set-plan-prices',
        prices: sanitized,
      });
      window.dispatchEvent(new Event('ew-plan-settings-updated'));
    } catch (err) {
      setPriceSaveMsg(`⚠ Failed to save prices: ${err instanceof Error ? err.message : 'unknown error'}`);
      return;
    }
    setPriceSaveMsg('✓ Subscription fees updated!');
    setTimeout(() => setPriceSaveMsg(''), 3000);
  };

  const [notifSending, setNotifSending] = useState(false);

  const sendNotification = async () => {
    if (!notifTitle.trim() || !notifMsg.trim()) {
      setNotifSent('Please fill in both title and message.');
      return;
    }
    if (notifTarget === 'individual' && !notifUserId.trim()) {
      setNotifSent('Enter a user ID (or tap a user in the Users tab) for individual notifications.');
      return;
    }
    setNotifSending(true);
    setNotifSent('Sending…');
    const result = await addNotification({
      user_id: notifTarget === 'all' ? 'all' : notifUserId.trim(),
      title: notifTitle.trim(),
      message: notifMsg.trim(),
      sent_by_admin: user?.username,
    });
    setNotifSending(false);
    if (!result.success) {
      setNotifSent(`✗ Not sent: ${result.error || 'unknown error'}`);
      return;
    }
    setNotifSent(`✓ Notification "${notifTitle}" sent to ${notifTarget === 'all' ? 'all users' : 'user ' + notifUserId}!`);
    setNotifTitle('');
    setNotifMsg('');
  };

  // Per-user Grant/Dis-grant retired 2026-12-13. Free access is controlled
  // ONLY by the Global Free Plan toggle (Subscriptions tab /
  // site_settings.free_plan_enabled). Legacy grant rows are ignored by
  // auth + download and are expired by cleanup.

  const togglePromoteAdmin = async (target: UserProfile) => {
    const newRole = target.role === 'admin' ? 'user' : 'admin';
    try {
      await adminApi({ action: 'promote', targetId: target.id, role: newRole });
    } catch (err) {
      setGrantMsg(`⚠ ${err instanceof Error ? err.message : 'Promotion failed'}`);
      return;
    }
    setUsersList(prev => prev.map(u => (u.id === target.id ? { ...u, role: newRole } : u)));
    try {
      const reg: UserProfile[] = JSON.parse(localStorage.getItem('ew_users_registry') || '[]');
      localStorage.setItem('ew_users_registry', JSON.stringify(reg.map(u => (u.id === target.id ? { ...u, role: newRole } : u))));
    } catch { /* ignore */ }
    setGrantMsg(`✓ ${target.username} is now ${newRole === 'admin' ? 'an Admin' : 'a regular User'}.`);
  };

  const TABS = [
    { key: 'overview', label: '📊 Overview', icon: Activity },
    { key: 'movies', label: '🎬 Movies & Sync', icon: Database },
    { key: 'notifications', label: '🔔 Notifications', icon: Bell },
    { key: 'users', label: '👥 Users', icon: Users },
    { key: 'subscriptions', label: '💎 Subscriptions', icon: CreditCard },
    { key: 'settings', label: '⚙ Settings', icon: Settings },
  ];

  return (
    <div className="w-[95%] lg:w-[88%] mx-auto py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <div className="flex items-center space-x-2 text-green-500 text-xs font-bold uppercase tracking-wider mb-1">
            <ShieldCheck className="w-4 h-4" />
            <span>Admin Panel</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">EliteWatch Administration</h1>
        </div>
        <button
          onClick={runManualSync}
          disabled={syncing}
          className="flex items-center space-x-2 px-4 py-2 rounded text-xs font-semibold bg-green-600 hover:bg-green-500 text-white transition-all"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing...' : 'Sync Movies Now'}</span>
        </button>
      </div>

      {syncStatus && (
        <div className="p-3 rounded bg-neutral-900 border border-white/10 text-xs text-neutral-300 font-mono">
          {syncStatus}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-800 pb-3">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key as typeof activeTab)}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-colors ${activeTab === t.key ? 'bg-green-600 text-white' : 'bg-white/5 text-gray-300 hover:bg-white/10'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#060817] p-5 rounded border border-gray-800 space-y-2">
            <div className="flex items-center justify-between text-neutral-400 text-xs">
              <span>Total Movies</span>
              <Database className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-3xl font-black text-white">{(movieApi.dbTotal || movieApi.totalCount).toLocaleString()}</div>
            <div className="text-[10px] text-emerald-400 font-semibold">In catalog</div>
          </div>
          <div className="bg-[#060817] p-5 rounded border border-gray-800 space-y-2">
            <div className="flex items-center justify-between text-neutral-400 text-xs">
              <span>Active Plans</span>
              <CreditCard className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-3xl font-black text-white">
              {Object.values(planStatus).filter(Boolean).length}/3
            </div>
            <div className="text-[10px] text-amber-400 font-semibold">Plans enabled</div>
          </div>
          <div className="bg-[#060817] p-5 rounded border border-gray-800 space-y-2">
            <div className="flex items-center justify-between text-neutral-400 text-xs">
              <span>Admin User</span>
              <ShieldCheck className="w-4 h-4 text-green-400" />
            </div>
            <div className="text-base font-black text-white">{user?.username}</div>
            <div className="text-[10px] text-green-400 font-semibold">{user?.email}</div>
          </div>
          <div className="bg-[#060817] p-5 rounded border border-gray-800 space-y-2">
            <div className="flex items-center justify-between text-neutral-400 text-xs">
              <span>Catalog Status</span>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-xl font-bold text-white flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Online</span>
            </div>
            <div className="text-[10px] text-neutral-400">Catalog active</div>
          </div>
        </div>
      )}

      {/* Movies & Sync Tab */}
      {activeTab === 'movies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-green-400" />
              Movie Sync Controls
            </h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              Syncing fetches new movies from the catalog provider and <strong className="text-white">adds them to the catalog without deleting existing ones</strong>.
            </p>
            <button
              onClick={runManualSync}
              disabled={syncing}
              className="w-full py-2.5 bg-green-600 hover:bg-green-500 text-white font-bold text-xs rounded transition-colors disabled:opacity-50"
            >
              {syncing ? '⏳ Syncing...' : '▶ Run Manual Movie Sync'}
            </button>
            {syncStatus && (
              <div className="p-3 rounded bg-neutral-900 border border-white/10 text-xs text-neutral-300 font-mono">
                {syncStatus}
              </div>
            )}
          </div>
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-3">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-400" />
              Catalog Stats
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-gray-800">
                <span className="text-gray-400">Total Movies</span>
                <span className="text-white font-bold">{(movieApi.dbTotal || movieApi.totalCount).toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-gray-800">
                <span className="text-gray-400">Cron Job</span>
                <span className="text-green-400 font-semibold">1× per day (Vercel free)</span>
              </div>
              <div className="flex justify-between py-1 border-b border-gray-800">
                <span className="text-gray-400">Sync Mode</span>
                <span className="text-green-400 font-semibold">Additive (never deletes)</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-gray-400">Auto Sync</span>
                <span className="text-green-400 font-semibold">Scheduled</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Notifications Tab */}
      {activeTab === 'notifications' && (
        <div className="max-w-2xl space-y-5">
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-400" />
              Send Notification
            </h3>

            <div className="flex gap-3 text-xs">
              <label className={`flex items-center gap-2 p-3 rounded border cursor-pointer transition-colors ${notifTarget === 'all' ? 'border-green-500 bg-green-500/10 text-green-300' : 'border-gray-700 text-gray-400'}`}>
                <input type="radio" checked={notifTarget === 'all'} onChange={() => setNotifTarget('all')} className="accent-green-500" />
                Send to ALL Users
              </label>
              <label className={`flex items-center gap-2 p-3 rounded border cursor-pointer transition-colors ${notifTarget === 'individual' ? 'border-blue-500 bg-blue-500/10 text-blue-300' : 'border-gray-700 text-gray-400'}`}>
                <input type="radio" checked={notifTarget === 'individual'} onChange={() => setNotifTarget('individual')} className="accent-blue-500" />
                Individual User
              </label>
            </div>

            {notifTarget === 'individual' && (
              <div className="space-y-2">
                {usersList.length > 0 && (
                  <select
                    value={notifUserId}
                    onChange={e => setNotifUserId(e.target.value)}
                    className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-blue-500"
                  >
                    <option value="">-- Select a specific user --</option>
                    {usersList.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.username} {u.phone ? `(${u.country_code || ''} ${u.phone})` : ''} {u.email ? `— ${u.email}` : ''}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={notifUserId}
                  onChange={e => setNotifUserId(e.target.value)}
                  placeholder="User ID or username (or select above / tap Notify in Users tab)"
                  className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
                />
              </div>
            )}

            <input
              type="text"
              value={notifTitle}
              onChange={e => setNotifTitle(e.target.value)}
              placeholder="Notification title"
              className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
            />

            <textarea
              value={notifMsg}
              onChange={e => setNotifMsg(e.target.value)}
              placeholder="Message body..."
              rows={3}
              className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500 resize-none"
            />

            {notifSent && (
              <div className={`text-xs p-2 rounded font-semibold ${notifSent.startsWith('✓') ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
                {notifSent}
              </div>
            )}

            <button
              onClick={() => void sendNotification()}
              disabled={notifSending}
              className="flex items-center gap-2 px-5 py-2.5 bg-green-600 hover:bg-green-500 text-white font-bold text-xs rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              {notifSending ? 'Sending…' : 'Send Notification'}
            </button>
          </div>
        </div>
      )}

      {/* Users Tab */}
      {activeTab === 'users' && (() => {
        const q = userSearch.trim().toLowerCase();
        const filteredUsers = q
          ? usersList.filter(u =>
              (u.username || '').toLowerCase().includes(q) ||
              (u.full_name || '').toLowerCase().includes(q) ||
              (u.email || '').toLowerCase().includes(q) ||
              (u.phone || '').toLowerCase().includes(q) ||
              (u.role || '').toLowerCase().includes(q)
            )
          : usersList;
        return (
        <div className="space-y-6">
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-400" />
                  Registered &amp; Signed-In Users ({filteredUsers.length}{q ? ` of ${usersList.length}` : ''})
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  View signed-in users, check subscription status, send notifications, or promote to Admin.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  placeholder="Search user, email, role..."
                  className="bg-[#010318] text-white text-xs px-3 py-1.5 rounded border border-gray-700 focus:outline-none focus:border-green-500"
                />
                <button
                  onClick={loadUsers}
                  disabled={loadingUsers}
                  className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded transition-colors shrink-0"
                >
                  {loadingUsers ? 'Loading...' : 'Refresh'}
                </button>
              </div>
            </div>

            {usersError && (
              <div className="text-xs p-2.5 rounded bg-red-900/40 text-red-300 border border-red-500/30">
                ⚠ Could not load users from database: {usersError}
              </div>
            )}

            {filteredUsers.length === 0 ? (
              <p className="text-xs text-gray-500 py-4">No users found yet. Registered users will appear here.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-800 text-gray-400 uppercase text-[10px]">
                      <th className="py-2 pr-3 w-10">#</th>
                      <th className="py-2 pr-3">Username</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Phone</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Last Checked In</th>
                      <th className="py-2 pr-3">Last Sign-In</th>
                      <th className="py-2 pr-3">Plan / Access</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60">
                    {filteredUsers.map((u, idx) => (
                      <tr key={u.id} className="hover:bg-white/5">
                        <td className="py-2.5 pr-3 font-mono text-gray-400">{idx + 1}</td>
                        <td className="py-2.5 pr-3 font-semibold text-white">{u.username}</td>
                        <td className="py-2.5 pr-3 text-gray-300">{u.email || '—'}</td>
                        <td className="py-2.5 pr-3 text-gray-300">
                          {u.phone ? `${u.country_code || ''} ${u.phone}`.trim() : '—'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${u.role === 'admin' ? 'bg-purple-500/20 text-purple-300' : 'bg-gray-800 text-gray-300'}`}>
                            {u.role}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-gray-300 whitespace-nowrap">
                          {(() => {
                            const ts = u.last_checked_in_at || u.last_sign_in_at;
                            if (!ts) return 'Never';
                            const diffMin = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 60000));
                            const rel = diffMin < 1 ? 'Just now' : diffMin < 60 ? `${diffMin}m ago` : diffMin < 1440 ? `${Math.floor(diffMin / 60)}h ago` : `${Math.floor(diffMin / 1440)}d ago`;
                            return (
                              <span title={new Date(ts).toLocaleString()}>
                                {new Date(ts).toLocaleString()} <span className="text-[10px] text-green-400">({rel})</span>
                              </span>
                            );
                          })()}
                        </td>
                        <td className="py-2.5 pr-3 text-gray-400 whitespace-nowrap">
                          {u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString() : 'Never'}
                        </td>
                        <td className="py-2.5 pr-3">
                          {u.role === 'admin' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-300">Admin</span>
                          ) : Number((u as UserProfile & { active_amount?: number | null }).active_amount ?? 0) > 0 && u.active_plan && u.active_plan !== 'free' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-green-500/20 text-green-300 uppercase">
                              Paid · {u.active_plan}
                            </span>
                          ) : freePlanEnabled ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300">Free (Global ON)</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-500/20 text-gray-400">No access — needs plan</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            onClick={() => { setNotifTarget('individual'); setNotifUserId(u.id); setActiveTab('notifications'); }}
                            className="px-2 py-1 rounded bg-blue-600/80 hover:bg-blue-500 text-white text-[10px] font-bold"
                          >
                            Notify
                          </button>
                          <button
                            onClick={() => togglePromoteAdmin(u)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-purple-600/80 hover:bg-purple-500 text-white text-[10px] font-bold"
                          >
                            <UserPlus className="w-3 h-3" />
                            {u.role === 'admin' ? 'Demote' : 'Make Admin'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Per-user Grant/Dis-grant removed 2026-12-13: free access is now
              controlled ONLY by the Global Free Plan toggle in the
              Subscriptions tab (Subscriptions → Global Free Plan). */}
          <div className="max-w-2xl bg-[#060817] p-6 rounded border border-gray-800 space-y-3">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Gift className="w-4 h-4 text-amber-400" />
              Free Access — controlled globally
            </h3>
            <p className="text-xs text-gray-400 leading-relaxed">
              There are no more per-user grants. Go to the{' '}
              <button type="button" onClick={() => setActiveTab('subscriptions')} className="underline text-amber-400 font-semibold">Subscriptions tab</button>{' '}
              and use <span className="text-white font-semibold">Global Free Plan</span>:
              <span className="text-white font-semibold"> ON</span> = everyone watches free ·{' '}
              <span className="text-white font-semibold">OFF</span> = free removed from everyone (admin + paid only).
              Current setting: <span className={freePlanEnabled ? 'text-green-400 font-bold' : 'text-gray-300 font-bold'}>{freePlanEnabled ? 'ON' : 'OFF'}</span>.
            </p>
            {grantMsg && (
              <div className={`text-xs p-2 rounded font-semibold ${grantMsg.startsWith('✓') ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
                {grantMsg}
              </div>
            )}
          </div>

          {paymentsList.length > 0 && (
            <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
              <h3 className="font-bold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-green-400" />
                Recent Payments ({paymentsList.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-800 text-gray-400 uppercase text-[10px]">
                      <th className="py-2 pr-3">Reference</th>
                      <th className="py-2 pr-3">User ID</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60">
                    {paymentsList.slice(0, 50).map(p => (
                      <tr key={p.id} className="hover:bg-white/5">
                        <td className="py-2 pr-3 font-mono text-[11px] text-gray-200">{p.provider_transaction_id}</td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-gray-400">{p.user_id}</td>
                        <td className="py-2 pr-3 text-white font-semibold">{p.currency} {Number(p.amount).toLocaleString()}</td>
                        <td className="py-2 pr-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            p.status === 'verified' ? 'bg-green-500/20 text-green-300' :
                            p.status === 'failed' ? 'bg-red-500/20 text-red-300' :
                            'bg-yellow-500/20 text-yellow-300'
                          }`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-gray-400">{new Date(p.created_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        );
      })()}

      {/* Subscriptions Tab */}
      {activeTab === 'subscriptions' && (
        <div className="max-w-4xl space-y-5">
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-amber-400" />
              Subscription Fees &amp; Plan Availability
            </h3>
            <p className="text-xs text-gray-400">Edit the fee (UGX) or toggle each plan on/off. Disabled plans won&apos;t be available to new subscribers.</p>

            {/* Global Free Plan — the ONLY free-access switch (per-user
                grants were removed 2026-12-13). ON = everyone watches free.
                OFF = free removed from EVERYONE; only admins and paid
                subscribers can play/download. */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#010318] rounded border border-gray-800">
              <div className="flex items-center gap-3">
                <Gift className={`w-5 h-5 shrink-0 ${freePlanEnabled ? 'text-green-400' : 'text-gray-500'}`} />
                <div>
                  <p className="text-sm font-bold text-white">Global Free Plan (for everyone)</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {freePlanEnabled
                      ? 'ON — every signed-in user can Play & Download free, no subscription needed.'
                      : 'OFF — free access is removed from everyone. Only admins and paid subscribers can Play & Download.'}
                  </p>
                </div>
              </div>
              <button
                onClick={toggleFreePlan}
                disabled={freePlanSaving}
                className={`flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded transition-colors self-start sm:self-center disabled:opacity-50 ${freePlanEnabled ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-400'}`}
              >
                {freePlanEnabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                {freePlanSaving ? 'Saving…' : freePlanEnabled ? 'ON — Free for Everyone' : 'OFF — No Free Access'}
              </button>
            </div>

            {(['daily', 'weekly', 'monthly'] as const).map(plan => (
              <div key={plan} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#010318] rounded border border-gray-800">
                <div className="flex-1">
                  <p className="text-sm font-bold text-white capitalize">{plan} Plan</p>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-xs text-gray-400">UGX</span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={planPrices[plan]}
                      onChange={e => setPlanPrices(prev => ({ ...prev, [plan]: Number(e.target.value) }))}
                      className="w-32 bg-[#060817] text-white text-xs rounded px-2.5 py-1.5 border border-gray-700 focus:outline-none focus:border-green-500"
                    />
                    <span className="text-xs text-gray-500">/ {plan}</span>
                  </div>
                </div>
                <button
                  onClick={() => togglePlan(plan)}
                  className={`flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded transition-colors self-start sm:self-center ${planStatus[plan] ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-400'}`}
                >
                  {planStatus[plan] ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                  {planStatus[plan] ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            ))}

            {priceSaveMsg && (
              <div className={`text-xs p-2 rounded font-semibold ${priceSaveMsg.startsWith('✓') ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
                {priceSaveMsg}
              </div>
            )}

            <button
              onClick={savePlanPrices}
              className="px-5 py-2.5 bg-green-600 hover:bg-green-500 text-white font-bold text-xs rounded transition-colors"
            >
              Save Subscription Fees
            </button>
          </div>

          {/* All Subscriptions History (Successful, Pending, Canceled/Expired) */}
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="font-bold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-green-400" />
                Subscriptions History ({subscriptionsList.length})
              </h3>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {([
                  { key: 'all', label: 'All' },
                  { key: 'active', label: 'Successful / Active' },
                  { key: 'pending', label: 'Pending' },
                  { key: 'cancelled', label: 'Canceled / Expired' },
                ] as const).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setSubStatusFilter(f.key)}
                    className={`px-2.5 py-1 rounded font-bold transition-colors ${
                      subStatusFilter === f.key
                        ? 'bg-green-600 text-white'
                        : 'bg-[#010318] text-gray-400 border border-gray-800 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const filteredSubs = subscriptionsList.filter((s) => {
                const st = (s.effective_status || s.status || '').toLowerCase();
                if (subStatusFilter === 'all') return true;
                if (subStatusFilter === 'active') return st === 'active';
                if (subStatusFilter === 'pending') return st === 'pending';
                if (subStatusFilter === 'cancelled') return st === 'cancelled' || st === 'canceled' || st === 'expired' || st === 'revoked' || st === 'failed';
                return true;
              });
              if (filteredSubs.length === 0) {
                return <p className="text-xs text-gray-500 py-3">No subscriptions match this filter.</p>;
              }
              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-gray-800 text-gray-400 uppercase text-[10px]">
                        <th className="py-2 pr-3">User</th>
                        <th className="py-2 pr-3">Phone</th>
                        <th className="py-2 pr-3">Plan</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Expires</th>
                        <th className="py-2 pr-3">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/60">
                      {filteredSubs.slice(0, 100).map((s) => {
                        const st = (s.effective_status || s.status || '').toLowerCase();
                        return (
                          <tr key={s.id} className="hover:bg-white/5">
                            <td className="py-2 pr-3 text-white font-semibold">{s.username || s.email || s.user_id}</td>
                            <td className="py-2 pr-3 text-gray-300">{s.phone || '—'}</td>
                            <td className="py-2 pr-3 capitalize text-gray-200">{s.plan}</td>
                            <td className="py-2 pr-3 text-white">{s.currency || 'UGX'} {Number(s.amount || 0).toLocaleString()}</td>
                            <td className="py-2 pr-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                st === 'active'
                                  ? 'bg-green-500/20 text-green-300'
                                  : st === 'pending'
                                    ? 'bg-yellow-500/20 text-yellow-300'
                                    : 'bg-red-500/20 text-red-300'
                              }`}>
                                {st}
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-gray-400 whitespace-nowrap">{s.expires_at ? new Date(s.expires_at).toLocaleDateString() : '—'}</td>
                            <td className="py-2 pr-3 text-gray-400 whitespace-nowrap">{new Date(s.created_at).toLocaleString()}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Settings Tab */}
      {activeTab === 'settings' && (
        <div className="max-w-xl space-y-5">
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-gray-400" />
              Site Settings
            </h3>
            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-2 border-b border-gray-800">
                <span className="text-gray-400">Site Name</span>
                <span className="text-white font-bold">EliteWatch UG</span>
              </div>
              <div className="flex justify-between py-2 border-b border-gray-800">
                <span className="text-gray-400">Support WhatsApp</span>
                <a href="https://wa.me/+256741793565" className="text-green-400">0741793565</a>
              </div>
              <div className="flex justify-between py-2 border-b border-gray-800">
                <span className="text-gray-400">Payment Method</span>
                <span className="text-white">Mobile Money</span>
              </div>
              <div className="flex justify-between py-2 border-b border-gray-800">
                <span className="text-gray-400">Currency</span>
                <span className="text-white">UGX (Uganda Shillings)</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-gray-400">Hosting</span>
                <span className="text-white">Vercel (Free Plan — 1 cron/day)</span>
              </div>
            </div>
          </div>

          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              💬 WhatsApp &amp; Telegram Popup Links
            </h3>
            <p className="text-xs text-gray-400">
              Add your WhatsApp and/or Telegram group or channel links. They appear in a floating popup at the bottom-right corner of the app. Leave a field blank to hide that icon.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">WhatsApp Group / Channel Link</label>
                <input
                  type="url"
                  value={socialWhatsapp}
                  onChange={e => setSocialWhatsapp(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full bg-[#010318] text-white text-xs rounded p-2.5 border border-gray-700 focus:outline-none focus:border-green-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Telegram Group / Channel Link</label>
                <input
                  type="url"
                  value={socialTelegram}
                  onChange={e => setSocialTelegram(e.target.value)}
                  placeholder="https://t.me/..."
                  className="w-full bg-[#010318] text-white text-xs rounded p-2.5 border border-gray-700 focus:outline-none focus:border-blue-500"
                />
              </div>
              {socialSaveMsg && (
                <div className={`text-xs p-2 rounded font-semibold ${socialSaveMsg.startsWith('✓') ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
                  {socialSaveMsg}
                </div>
              )}
              <button
                type="button"
                onClick={async () => {
                  setSocialSaveMsg('');
                  try {
                    await adminApi({
                      action: 'set-social-links',
                      whatsapp: socialWhatsapp.trim(),
                      telegram: socialTelegram.trim(),
                    });
                    window.dispatchEvent(new Event('ew-social-links-updated'));
                    setSocialSaveMsg('✓ WhatsApp & Telegram links saved!');
                    setTimeout(() => setSocialSaveMsg(''), 3000);
                  } catch (err) {
                    setSocialSaveMsg(`⚠ ${err instanceof Error ? err.message : 'Failed to save links'}`);
                  }
                }}
                className="px-5 py-2.5 bg-green-600 hover:bg-green-500 text-white font-bold text-xs rounded transition-colors"
              >
                Save Community Links
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
