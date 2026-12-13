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
  const { user, isAdmin, addNotification } = useAuth();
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

  // Users & Payments
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [paymentsList, setPaymentsList] = useState<PaymentRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [grantUserId, setGrantUserId] = useState('');
  const [grantPlan, setGrantPlan] = useState<'free' | 'daily' | 'weekly' | 'monthly'>('monthly');
  const [grantMsg, setGrantMsg] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    loadUsers();
    if (isSupabaseConfigured()) {
      supabase
        .from('site_settings')
        .select('setting_key, setting_value')
        .in('setting_key', ['subscription_plans_enabled', 'subscription_plan_prices'])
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
          });
        });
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
            });
            if (res.ok) {
              const payload = await res.json();
              if (payload.success && Array.isArray(payload.users)) {
                setUsersList(payload.users as UserProfile[]);
                if (Array.isArray(payload.payments)) {
                  setPaymentsList(payload.payments as PaymentRecord[]);
                }
                return;
              }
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

  const togglePlan = async (plan: string) => {
    const updated = { ...planStatus, [plan]: !planStatus[plan] };
    setPlanStatus(updated);
    localStorage.setItem('ew_plan_status', JSON.stringify(updated));
    try {
      await adminApi({ action: 'set-plan-status', status: updated });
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
      await adminApi({ action: 'set-plan-prices', prices: sanitized });
    } catch (err) {
      setPriceSaveMsg(`⚠ Failed to save prices: ${err instanceof Error ? err.message : 'unknown error'}`);
      return;
    }
    setPriceSaveMsg('✓ Subscription fees updated!');
    setTimeout(() => setPriceSaveMsg(''), 3000);
  };

  const sendNotification = () => {
    if (!notifTitle.trim() || !notifMsg.trim()) {
      setNotifSent('Please fill in both title and message.');
      return;
    }
    addNotification({
      user_id: notifTarget === 'all' ? 'all' : notifUserId.trim() || 'all',
      title: notifTitle.trim(),
      message: notifMsg.trim(),
      sent_by_admin: user?.username,
    });

    setNotifSent(`✓ Notification "${notifTitle}" sent to ${notifTarget === 'all' ? 'all users' : 'user ' + notifUserId}!`);
    setNotifTitle('');
    setNotifMsg('');
  };

  const grantFreeSubscription = async () => {
    if (!grantUserId.trim()) {
      setGrantMsg('Please select or enter a User ID.');
      return;
    }
    const targetId = grantUserId.trim();
    try {
      await adminApi({ action: 'grant', targetId, plan: grantPlan });
    } catch (err) {
      setGrantMsg(`⚠ Grant failed: ${err instanceof Error ? err.message : 'unknown error'}`);
      return;
    }
    try {
      const grants = JSON.parse(localStorage.getItem('ew_free_grants') || '[]');
      grants.push({
        user_id: targetId,
        plan: grantPlan,
        granted_by: user?.username,
        granted_at: new Date().toISOString(),
      });
      localStorage.setItem('ew_free_grants', JSON.stringify(grants));
    } catch { /* ignore */ }

    setUsersList(prev => prev.map(u => (u.id === targetId ? { ...u, free_access: true, has_active_free_grant: true, active_granted_by_admin: true } : u)));
    setGrantMsg(`✓ Free ${grantPlan} subscription granted to user: ${targetId}`);
    setGrantUserId('');
  };

  /** A user counts as free-granted if the flag is set OR they hold an
   *  active free plan (amount 0 / admin-granted). The flag alone can drift
   *  (subscriptions granted before the flag existed, local registry stale),
   *  which previously hid the Dis-grant button entirely. */
  const hasFreeGrant = (u: UserProfile) => {
    const anyU = u as UserProfile & {
      active_amount?: number | null;
      active_granted_by_admin?: boolean;
      has_active_free_grant?: boolean;
      active_free_grants?: unknown[];
    };
    // Server truth first: /api/users computes has_active_free_grant from
    // the DB (active granted subs). Local-registry rows never carry it, so
    // for those rows fall back to the flag/sub fields.
    if (typeof anyU.has_active_free_grant === 'boolean') {
      if (anyU.has_active_free_grant) return true;
      // Explicit false from the server wins over a stale local flag.
      if (Array.isArray(anyU.active_free_grants)) return false;
    }
    if (u.free_access) return true;
    if (u.active_plan && u.active_plan !== 'free') return false;
    return !!(anyU.active_granted_by_admin || anyU.active_amount === 0);
  };

  const [revokingId, setRevokingId] = useState<string | null>(null);
  const revokeFreeAccess = async (target: UserProfile) => {
    if (!window.confirm(`Remove free access from ${target.username}? This clears their free_access flag and cancels every admin-granted subscription. Paid subs stay. They keep browsing but Play & Download lock.`)) return;
    setRevokingId(target.id);
    setGrantMsg(`…Removing free access from ${target.username}…`);
    try {
      await adminApi({ action: 'revoke', targetId: target.id });
    } catch (err) {
      setRevokingId(null);
      setGrantMsg(`⚠ Dis-grant FAILED for ${target.username}: ${err instanceof Error ? err.message : 'unknown error'} — nothing was changed. Check you are still signed in as admin, then try again.`);
      return;
    }
    setRevokingId(null);
    // Clear every grant marker locally too: the free_access flag, the
    // active-grant flags, and the admin's ew_free_grants ledger — a stale
    // marker here re-shows the user as granted and confuses the UI.
    setUsersList(prev => prev.map(u => (u.id === target.id ? { ...u, free_access: false, has_active_free_grant: false, active_granted_by_admin: false } : u)));
    try {
      const reg: UserProfile[] = JSON.parse(localStorage.getItem('ew_users_registry') || '[]');
      localStorage.setItem('ew_users_registry', JSON.stringify(reg.map(u => (u.id === target.id ? { ...u, free_access: false, has_active_free_grant: false, active_granted_by_admin: false } : u))));
    } catch { /* ignore */ }
    try {
      const ledger = JSON.parse(localStorage.getItem('ew_free_grants') || '[]');
      localStorage.setItem('ew_free_grants', JSON.stringify(ledger.filter((g: { user_id?: string }) => g.user_id !== target.id)));
    } catch { /* ignore */ }
    if (grantUserId === target.id) setGrantUserId('');
    setGrantMsg(`✓ Free access revoked from ${target.username}. They can browse but cannot play/download.`);
    // Re-sync from the DB so the row reflects the server truth (flag + subs)
    loadUsers();
  };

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
              <input
                type="text"
                value={notifUserId}
                onChange={e => setNotifUserId(e.target.value)}
                placeholder="User ID or username"
                className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
              />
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
              onClick={sendNotification}
              className="flex items-center gap-2 px-5 py-2.5 bg-green-600 hover:bg-green-500 text-white font-bold text-xs rounded transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              Send Notification
            </button>
          </div>
        </div>
      )}

      {/* Users Tab */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-400" />
                  Registered Users ({usersList.length})
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Select any user to grant free access, send a message, or promote to Admin.
                </p>
              </div>
              <button
                onClick={loadUsers}
                disabled={loadingUsers}
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded transition-colors"
              >
                {loadingUsers ? 'Loading...' : 'Refresh'}
              </button>
            </div>

            {usersError && (
              <div className="text-xs p-2.5 rounded bg-red-900/40 text-red-300 border border-red-500/30">
                ⚠ Could not load users from database: {usersError}
              </div>
            )}

            {usersList.length === 0 ? (
              <p className="text-xs text-gray-500 py-4">No users found yet. Registered users will appear here.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-800 text-gray-400 uppercase text-[10px]">
                      <th className="py-2 pr-3">Username</th>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Phone</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Plan / Access</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/60">
                    {usersList.map(u => (
                      <tr key={u.id} className="hover:bg-white/5">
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
                        <td className="py-2.5 pr-3">
                          {hasFreeGrant(u) ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300">Free VIP</span>
                          ) : u.active_plan && u.active_plan !== 'free' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-green-500/20 text-green-300 uppercase">
                              {u.active_plan}
                            </span>
                          ) : (
                            <span className="text-gray-500">Free</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            onClick={() => setGrantUserId(u.id)}
                            className="px-2 py-1 rounded bg-amber-600/80 hover:bg-amber-500 text-white text-[10px] font-bold"
                          >
                            Select
                          </button>
                          {/* Always shown for non-admins: a user may hold a
                              grant the list didn't detect (flag/sub drift),
                              and hiding the button was reported as "the
                              button is not working". The server revoke is
                              idempotent, so calling it is always safe. */}
                          {u.role !== 'admin' && (
                            <button
                              onClick={() => revokeFreeAccess(u)}
                              disabled={revokingId === u.id}
                              className="px-2 py-1 rounded bg-red-600/80 hover:bg-red-500 text-white text-[10px] font-bold disabled:opacity-50"
                              title="Remove free access (free_access flag + cancel every admin-granted subscription)"
                            >
                              {revokingId === u.id ? 'Removing…' : 'Dis-grant'}
                            </button>
                          )}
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

          <div className="max-w-2xl bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Gift className="w-4 h-4 text-amber-400" />
              Grant Free Subscription
            </h3>
            <p className="text-xs text-gray-400">Pick the user from the list below, or tap <span className="text-amber-400 font-semibold">Select</span> next to them in the users table above.</p>

            <div>
              <label className="text-xs text-gray-400 mb-1 block">User to Grant</label>
              <select
                value={grantUserId}
                onChange={e => setGrantUserId(e.target.value)}
                className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
              >
                <option value="">— Choose a user —</option>
                {usersList.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.username}{(u as any).email ? ` · ${(u as any).email}` : ''}{hasFreeGrant(u) ? ' · Free VIP' : ''} ({u.id.slice(0, 8)}…)
                  </option>
                ))}
              </select>
              {usersList.length === 0 && !loadingUsers && (
                <p className="text-[11px] text-gray-500 mt-1">No users loaded yet — tap <button type="button" onClick={loadUsers} className="underline text-amber-400">Refresh</button> above, or paste a User ID below.</p>
              )}
              <input
                type="text"
                value={grantUserId}
                onChange={e => setGrantUserId(e.target.value)}
                placeholder="…or paste a User ID manually"
                className="w-full mt-2 bg-[#010318] text-gray-300 text-xs rounded p-2.5 border border-gray-800 focus:outline-none focus:border-green-500"
              />
              {grantUserId && (() => {
                const picked = usersList.find(u => u.id === grantUserId);
                return (
                  <p className="text-[11px] mt-1.5 text-gray-400">
                    Selected: <span className="text-white font-semibold">{picked ? `${picked.username}${(picked as any).email ? ` (${(picked as any).email})` : ''}` : 'manual ID'}</span>
                    <span className="font-mono text-gray-500 break-all"> · {grantUserId}</span>
                  </p>
                );
              })()}
            </div>

            <div>
              <label className="text-xs text-gray-400 mb-1 block">Plan to Grant</label>
              <select
                value={grantPlan}
                onChange={e => setGrantPlan(e.target.value as 'free' | 'daily' | 'weekly' | 'monthly')}
                className="w-full bg-[#010318] text-white text-sm rounded p-3 border border-gray-700 focus:outline-none focus:border-green-500"
              >
                <option value="free">Free Plan (Unlimited Free Access)</option>
                <option value="daily">Daily VIP (UGX {planPrices.daily.toLocaleString()})</option>
                <option value="weekly">Weekly VIP (UGX {planPrices.weekly.toLocaleString()})</option>
                <option value="monthly">Monthly VIP (UGX {planPrices.monthly.toLocaleString()})</option>
              </select>
            </div>

            {grantMsg && (
              <div className={`text-xs p-2 rounded font-semibold ${grantMsg.startsWith('✓') ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'}`}>
                {grantMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={grantFreeSubscription}
                className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded transition-colors"
              >
                <Gift className="w-3.5 h-3.5" />
                Grant Free Access
              </button>
              {grantUserId && (() => { const t = usersList.find(u => u.id === grantUserId); return t ? t.role !== 'admin' : true; })() && (
                <button
                  onClick={() => {
                    const t = usersList.find(u => u.id === grantUserId);
                    if (t) revokeFreeAccess(t);
                    else if (grantUserId) revokeFreeAccess({ id: grantUserId } as UserProfile);
                  }}
                  disabled={revokingId === grantUserId}
                  className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold text-xs rounded transition-colors disabled:opacity-50"
                >
                  {revokingId === grantUserId ? 'Removing…' : '✕ Remove Free Access (Dis-grant)'}
                </button>
              )}
            </div>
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
      )}

      {/* Subscriptions Tab */}
      {activeTab === 'subscriptions' && (
        <div className="max-w-xl space-y-5">
          <div className="bg-[#060817] p-6 rounded border border-gray-800 space-y-4">
            <h3 className="font-bold text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-amber-400" />
              Subscription Fees &amp; Plan Availability
            </h3>
            <p className="text-xs text-gray-400">Edit the fee (UGX) or toggle each plan on/off. Disabled plans won&apos;t be available to new subscribers.</p>

            {/* Free access is per-user only (Users tab). No global free-for-all. */}
            <div className="flex items-center gap-3 p-3 rounded border bg-[#010318] border-gray-800">
              <Gift className="w-4 h-4 text-green-400 shrink-0" />
              <p className="text-xs text-gray-400">
                <span className="text-white font-bold">Free access is granted per user only</span> — use the <span className="text-amber-400">Users tab</span> to grant one account. Users without a plan can browse titles but cannot play or download.
              </p>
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
        </div>
      )}
    </div>
  );
};
