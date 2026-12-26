import { useState, useEffect, useRef, createContext, useContext, ReactNode } from 'react';
import type { UserProfile, Subscription, Notification } from './movie-api-types';
import { supabase, isSupabaseConfigured } from './supabase';
import { showSystemNotification, subscribeToWebPush } from './pwa';

interface AuthContextType {
  user: UserProfile | null;
  subscription: Subscription | null;
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  isAdmin: boolean;
  /** Effective free access: ONLY the admin-controlled global free plan. */
  hasFreeAccess: boolean;
  /** True when the user may watch now: admin, global free plan ON, or an active paid sub. */
  hasActiveAccess: boolean;
  /** Admin Settings → Global Free Plan switch (site_settings.free_plan_enabled). */
  freePlanEnabled: boolean;
  login: (emailOrUsername: string, pass: string, rememberMe?: boolean) => Promise<{ success: boolean; error?: string }>;
  register: (data: RegisterData) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<UserProfile>) => Promise<{ success: boolean; error?: string }>;
  changePassword: (oldPass: string, newPass: string) => Promise<{ success: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  setSubscription: (sub: Subscription) => void;
  grantFreeAccess: (userId: string) => Promise<void>;
  refreshFreePlanSetting: () => Promise<void>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  refreshNotifications: () => Promise<void>;
  addNotification: (notif: Omit<Notification, 'id' | 'created_at' | 'read'>) => Promise<{ success: boolean; error?: string; notification?: Notification }>;
}

export interface RegisterData {
  username: string;
  full_name: string;
  email: string;
  phone: string;
  country_code: string;
  password: string;
}

const AuthContext = createContext<AuthContextType | null>(null);

function loadUser(): UserProfile | null {
  try {
    const local = localStorage.getItem('ew_user');
    const session = sessionStorage.getItem('ew_user');
    const data = local || session;
    return data ? JSON.parse(data) : null;
  } catch { return null; }
}

function loadSubscription(): Subscription {
  try {
    const saved = localStorage.getItem('ew_subscription');
    if (saved) return JSON.parse(saved);
  } catch { /* ignore */ }
  return {
    id: 'sub-free',
    user_id: '',
    plan: 'free',
    status: 'expired',
    amount: 0,
    currency: 'UGX',
    starts_at: new Date().toISOString(),
    // No real subscription row loaded -> NOT active. Previously this default
    // was 'active' for 10 years, which made hasActiveAccess true for every
    // user even with the global free plan OFF.
    expires_at: new Date(Date.now() - 1000).toISOString(),
    created_at: new Date().toISOString(),
  };
}

function loadNotifications(userId: string): Notification[] {
  try {
    const all = localStorage.getItem('ew_notifications');
    if (!all) return [];
    const parsed: Notification[] = JSON.parse(all);
    return parsed.filter(n => n.user_id === 'all' || n.user_id === userId);
  } catch { return []; }
}

function saveNotifications(notifs: Notification[]) {
  try {
    localStorage.setItem('ew_notifications', JSON.stringify(notifs.slice(0, 50)));
  } catch { /* ignore */ }
}

function registerLocalUser(profile: UserProfile) {
  try {
    const list: UserProfile[] = JSON.parse(localStorage.getItem('ew_users_registry') || '[]');
    const filtered = list.filter(u => u.id !== profile.id && u.username !== profile.username);
    filtered.unshift(profile);
    localStorage.setItem('ew_users_registry', JSON.stringify(filtered.slice(0, 200)));
  } catch { /* ignore */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(loadUser);
  const [subscription, setSubscription] = useState<Subscription>(loadSubscription);
  const [freePlanEnabled, setFreePlanEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem('ew_free_plan_enabled') === 'true'; } catch { return false; }
  });
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const refreshNotificationsRef = useRef<() => Promise<void>>(async () => {});
  const [loading, setLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    try { return !sessionStorage.getItem('ew_user') || !!localStorage.getItem('ew_user'); } catch { return true; }
  });

  const refreshFreePlanSetting = async () => {
    // Primary source: /api/free-plan (server-side read with the service
    // key). The direct anon PostgREST read of site_settings fails on this
    // project with 42P17 (recursive admin_users policy, pending the
    // 20261211_fix_rls_recursion.sql migration) — the toggle would never
    // reach clients. The API read works regardless of that policy.
    try {
      const r = await fetch('/api/free-plan', { cache: 'no-store' });
      if (r.ok) {
        const json = await r.json().catch(() => ({}));
        if (typeof json.freePlanEnabled === 'boolean') {
          const enabled = json.freePlanEnabled;
          setFreePlanEnabled(enabled);
          try { localStorage.setItem('ew_free_plan_enabled', enabled ? 'true' : 'false'); } catch { /* ignore */ }
          return;
        }
      }
    } catch { /* fall back to the direct read below */ }
    if (!isSupabaseConfigured()) return;
    try {
      const { data, error } = await supabase
        .from('site_settings')
        .select('setting_value')
        .eq('setting_key', 'free_plan_enabled')
        .maybeSingle();
      if (error) return;
      const enabled = data?.setting_value === true;
      setFreePlanEnabled(enabled);
      try { localStorage.setItem('ew_free_plan_enabled', enabled ? 'true' : 'false'); } catch { /* ignore */ }
    } catch { /* keep last known value on transient errors */ }
  };

  // Global free plan: load on mount, re-check on focus, and poll while the
  // tab is open so an admin toggle applies without a manual refresh.
  // Crucially ON must also unlock users who were previously dis-granted a
  // per-user free grant — the global switch is the ONLY free-access
  // control, and hasActiveAccess includes it unconditionally.
  useEffect(() => {
    refreshFreePlanSetting();
    const onFocus = () => { if (!document.hidden) refreshFreePlanSetting(); };
    window.addEventListener('focus', onFocus);
    const poll = window.setInterval(() => { if (!document.hidden) refreshFreePlanSetting(); }, 30000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Notifications load through /api/notifications (service-role server
  // endpoint). The direct anon read/insert is unreliable on this project:
  // the admin_users RLS recursion (42P17) blocks reads, and the previous
  // fire-and-forget insert swallowed write failures, so the admin UI said
  // "sent" while nothing reached users. The server endpoint bypasses the
  // broken policy and returns real errors.
  useEffect(() => {
    const uid = user?.id || 'guest';
    const localNotifs = loadNotifications(uid);
    setNotifications(localNotifs);

    let cancelled = false;
    const refresh = async () => {
      try {
        let token = '';
        if (isSupabaseConfigured() && user?.id) {
          const { data: sessionData } = await supabase.auth.getSession();
          token = sessionData?.session?.access_token || '';
        }
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch('/api/notifications', { headers, cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const json = await res.json().catch(() => ({}));
        const serverNotifs: Notification[] = (Array.isArray(json.notifications) ? json.notifications : []).filter(
          (n: Notification) => n.user_id === 'all' || (!!user?.id && n.user_id === user.id)
        );
        if (cancelled) return;
        if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
          void subscribeToWebPush(token || undefined);
        }
        // Preserve locally-marked-read state for ids the server has not
        // PATCHed yet (by-id read marking is also sent to the server).
        const localReadIds = new Set(loadNotifications(uid).filter(n => n.read).map(n => n.id));
        try {
          const raw = localStorage.getItem('ew_read_notif_ids');
          const arr = raw ? JSON.parse(raw) : [];
          if (Array.isArray(arr)) arr.forEach(id => localReadIds.add(String(id)));
        } catch { /* ignore */ }
        const merged = serverNotifs.map(n => ({ ...n, read: n.read || localReadIds.has(n.id) }));
        // Trigger OS notification for newly arrived unread announcements when permitted
        try {
          const seenRaw = localStorage.getItem('ew_os_notified_ids');
          const seenIds = new Set<string>(seenRaw ? JSON.parse(seenRaw) : []);
          const freshUnread = merged.filter(n => !n.read && !seenIds.has(n.id));
          if (freshUnread.length > 0) {
            freshUnread.slice(0, 3).forEach(n => {
              seenIds.add(n.id);
              void showSystemNotification(n.title, n.message, '/history');
            });
            localStorage.setItem('ew_os_notified_ids', JSON.stringify(Array.from(seenIds).slice(-100)));
          }
        } catch { /* ignore */ }
        setNotifications(merged);
        saveNotifications(merged);
      } catch { /* keep last-known notifications on transient errors */ }
    };
    refreshNotificationsRef.current = refresh;
    void refresh();

    const onFocus = () => { if (!document.hidden) void refresh(); };
    window.addEventListener('focus', onFocus);
    const poll = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30000);

    // Realtime push when Supabase is configured; polling above is the
    // fallback (realtime may be unavailable until the table is added to
    // the publication, which is a dashboard step).
    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured()) {
      channel = supabase
        .channel(`notifications-${uid}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => { void refresh(); })
        .subscribe();
    }

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      window.clearInterval(poll);
      if (channel) void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Refresh role / free_access from the DB whenever the signed-in user
  // changes AND on window focus, so an admin Dis-grant (free_access=false)
  // takes effect without requiring a fresh login. IMPORTANT: the direct
  // anon-key profiles read returns an RLS recursion error (42P17,
  // admin_users policy) on this project, so `profile` comes back null and
  // the cached free_access=true in localStorage was never cleared —
  // Dis-grant "refused to work" on the target device. Primary path is the
  // service-role /api/users sync (POST returns the authoritative profile);
  // the direct read remains as a fallback.
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured()) return;
    let cancelled = false;
    const refreshProfile = async () => {
      try {
        let profile: Record<string, unknown> | null = null;
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData?.session?.access_token;
          if (token) {
            const syncRes = await fetch('/api/users', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify({
                userId: user.id,
                username: user.username,
                full_name: user.full_name,
                email: user.email || undefined,
                phone: user.phone || undefined,
                country_code: user.country_code || undefined,
              }),
            });
            if (syncRes.ok) {
              const synced = await syncRes.json().catch(() => ({}));
              if (synced?.profile) profile = synced.profile;
            }
          }
        } catch { /* fall through to direct read */ }
        if (!profile) {
          const { data } = await supabase
            .from('profiles')
            .select('role, free_access, username, full_name, email, phone')
            .eq('id', user.id)
            .maybeSingle();
          profile = data;
        }
        if (cancelled || !profile) return;
        setUser(prev => {
          if (!prev || prev.id !== user.id) return prev;
          if (prev.role === profile!.role && !!prev.free_access === !!profile!.free_access) return prev;
          return {
            ...prev,
            role: (profile!.role as UserProfile['role']) || prev.role,
            free_access: !!profile!.free_access,
            username: (profile!.username as string) || prev.username,
            full_name: (profile!.full_name as string) || prev.full_name,
            email: (profile!.email as string) || prev.email,
            phone: (profile!.phone as string) || prev.phone,
          };
        });
      } catch { /* ignore */ }
    };
    refreshProfile();
    const onFocus = () => { if (!document.hidden) refreshProfile(); };
    window.addEventListener('focus', onFocus);
    return () => { cancelled = true; window.removeEventListener('focus', onFocus); };
  }, [user?.id]);

  // Re-verify the active subscription against the DB whenever the signed-in
  // user changes, and again on window focus. Without this, an admin
  // Dis-grant (revoke cancels the granted sub server-side) never reaches a
  // user whose browser holds an older cached 'active' subscription in
  // localStorage — Play/Download stayed unlocked forever ("Dis-grant
  // refused to work"). The cached sub is also cleared immediately when
  // the DB says no active sub exists.
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured()) return;
    let cancelled = false;
    const verifySubscription = async () => {
      try {
        const { data: sub, error: subErr } = await supabase
          .from('subscriptions')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        // On a query ERROR (e.g. the known 42P17 RLS recursion) data is null
        // but that does NOT mean "no subscription" — keep the cached sub
        // rather than falsely expiring a paying user. Only a clean empty
        // result counts as revoked.
        if (subErr) return;
        if (cancelled) return;
        if (sub) {
          setSubscription(prev =>
            prev.id === (sub as Subscription).id && prev.status === 'active'
              ? prev
              : (sub as Subscription)
          );
        } else {
          // No active sub in the DB (revoked/expired) — drop any cached one
          // so Play/Download lock immediately instead of lingering.
          setSubscription(prev => {
            if (prev.status !== 'active' || !prev.expires_at || new Date(prev.expires_at).getTime() <= Date.now()) return prev;
            return {
              ...prev,
              status: 'expired',
              expires_at: new Date(Date.now() - 1000).toISOString(),
            };
          });
        }
      } catch { /* ignore — keep cached sub on transient errors */ }
    };
    verifySubscription();
    const onFocus = () => { if (!document.hidden) verifySubscription(); };
    window.addEventListener('focus', onFocus);
    return () => { cancelled = true; window.removeEventListener('focus', onFocus); };
  }, [user?.id]);

  // Persist user (single owner of ew_user writes; honors rememberMe)
  useEffect(() => {
    if (user) {
      const serialized = JSON.stringify(user);
      if (rememberMe) {
        localStorage.setItem('ew_user', serialized);
        sessionStorage.removeItem('ew_user');
      } else {
        sessionStorage.setItem('ew_user', serialized);
        localStorage.removeItem('ew_user');
      }
    } else {
      localStorage.removeItem('ew_user');
      sessionStorage.removeItem('ew_user');
    }
  }, [user, rememberMe]);

  // Persist subscription
  useEffect(() => {
    if (subscription) {
      localStorage.setItem('ew_subscription', JSON.stringify(subscription));
    }
  }, [subscription]);

  const unreadCount = notifications.filter(n => !n.read).length;

  const login = async (emailOrUsername: string, pass: string, rememberMe = true): Promise<{ success: boolean; error?: string }> => {
    setLoading(true);
    try {
      if (isSupabaseConfigured()) {
        // Try email login first, then username lookup
        let email = emailOrUsername;
        if (!emailOrUsername.includes('@')) {
          // Try to find user by username
          const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('username', emailOrUsername)
            .single();
          if (profile?.email) email = profile.email;
          else return { success: false, error: 'Username not found.' };
        }

        const { data, error } = await supabase.auth.signInWithPassword({ email, password: pass });
        if (error) return { success: false, error: error.message };
        if (data.user) {
          let { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', data.user.id)
            .maybeSingle();

          if (!profile) {
            const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
            const fallbackUsername = String(meta.username || email.split('@')[0]);
            const fallbackFullName = String(meta.full_name || fallbackUsername);
            const { data: createdProfile, error: upsertErr } = await supabase
              .from('profiles')
              .upsert({
                id: data.user.id,
                username: fallbackUsername,
                full_name: fallbackFullName,
                email: data.user.email,
                phone: meta.phone ? String(meta.phone) : null,
                country_code: meta.country_code ? String(meta.country_code) : '+256',
                role: 'user',
                free_access: false,
              })
              .select('*')
              .maybeSingle();

            if (!upsertErr && createdProfile) {
              profile = createdProfile;
            } else {
              try {
                const syncRes = await fetch('/api/users', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    userId: data.user.id,
                    username: fallbackUsername,
                    full_name: fallbackFullName,
                    email: data.user.email,
                    phone: meta.phone ? String(meta.phone) : undefined,
                    country_code: meta.country_code ? String(meta.country_code) : '+256',
                  }),
                });
                if (syncRes.ok) {
                  const synced = await syncRes.json();
                  if (synced.profile) profile = synced.profile;
                }
              } catch { /* ignore */ }
            }
          }

          const userProfile: UserProfile = {
            id: data.user.id,
            username: profile?.username || email.split('@')[0],
            full_name: profile?.full_name || email.split('@')[0],
            email: data.user.email,
            phone: profile?.phone,
            country_code: profile?.country_code,
            role: profile?.role || 'user',
            free_access: profile?.free_access || false,
          };

          setRememberMe(rememberMe);
          setUser(userProfile);

          // Load subscription
          const { data: sub } = await supabase
            .from('subscriptions')
            .select('*')
            .eq('user_id', data.user.id)
            .eq('status', 'active')
            .order('created_at', { ascending: false })
            .limit(1)
            .single();
          if (sub) setSubscription(sub as Subscription);

          return { success: true };
        }
      }

      // Dev-only mock mode: never auto-grant admin, never accept in production.
      if (import.meta.env.PROD) {
        return { success: false, error: 'Authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
      }
      const mockUser: UserProfile = {
        id: 'usr-' + Math.random().toString(36).substring(7),
        username: emailOrUsername.split('@')[0],
        full_name: emailOrUsername.split('@')[0].toUpperCase(),
        email: emailOrUsername.includes('@') ? emailOrUsername : undefined,
        role: 'user',
        free_access: false,
      };
      registerLocalUser(mockUser);
      setRememberMe(rememberMe);
      setUser(mockUser);
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Login failed' };
    } finally {
      setLoading(false);
    }
  };

  const register = async (data: RegisterData): Promise<{ success: boolean; error?: string }> => {
    setLoading(true);
    try {
      // Block undeliverable/local emails: Supabase password-recovery mail would
      // go to an inbox nobody owns and permanently lock the account out.
      {
        const email = String(data.email || '').trim().toLowerCase();
        const parts = email.split('@');
        const domain = parts[1] || '';
        if (
          parts.length !== 2 || !parts[0] || !domain.includes('.') ||
          domain.endsWith('.local') || domain === 'localhost' ||
          domain === 'example.com' || domain === 'example.org' || domain === 'example.net' ||
          domain.endsWith('.example')
        ) {
          return { success: false, error: 'Please use a real email address you can access. Fake/local emails cannot receive password reset links.' };
        }
      }
      if (isSupabaseConfigured()) {
        // Check username uniqueness first
        const { data: existing } = await supabase
          .from('profiles')
          .select('id')
          .eq('username', data.username)
          .maybeSingle();
        if (existing) return { success: false, error: 'Username already taken.' };

        const { data: authData, error } = await supabase.auth.signUp({
          email: data.email,
          password: data.password,
          options: {
            data: {
              username: data.username,
              full_name: data.full_name,
              phone: data.phone,
              country_code: data.country_code,
            },
          },
        });
        if (error) return { success: false, error: error.message };
        if (!authData.user) {
          return { success: false, error: 'Registration failed: no user returned by authentication server.' };
        }

        let profileSynced = false;
        if (authData.session) {
          const { error: upsertError } = await supabase.from('profiles').upsert({
            id: authData.user.id,
            username: data.username,
            full_name: data.full_name,
            email: data.email,
            phone: data.phone,
            country_code: data.country_code,
            role: 'user',
            free_access: false,
          });
          profileSynced = !upsertError;
        }

        if (!profileSynced) {
          try {
            const syncRes = await fetch('/api/users', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: authData.user.id,
                username: data.username,
                full_name: data.full_name,
                email: data.email,
                phone: data.phone,
                country_code: data.country_code,
              }),
            });
            profileSynced = syncRes.ok;
          } catch {
            /* ignore network error if offline */
          }
        }

        const userProfile: UserProfile = {
          id: authData.user.id,
          username: data.username,
          full_name: data.full_name,
          email: data.email,
          phone: data.phone,
          country_code: data.country_code,
          role: 'user',
          free_access: false,
        };
        registerLocalUser(userProfile);
        setUser(userProfile);
        return { success: true };
      }

      // Dev-only mock mode
      if (import.meta.env.PROD) {
        return { success: false, error: 'Authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' };
      }
      const mockUser: UserProfile = {
        id: 'usr-' + Math.random().toString(36).substring(7),
        username: data.username,
        full_name: data.full_name,
        email: data.email,
        phone: data.phone,
        country_code: data.country_code,
        role: 'user',
        free_access: false,
      };
      registerLocalUser(mockUser);
      setUser(mockUser);
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Registration failed' };
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setRememberMe(true);
    if (isSupabaseConfigured()) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSubscription(loadSubscription());
    localStorage.removeItem('ew_user');
    sessionStorage.removeItem('ew_user');
  };

  const updateProfile = async (updates: Partial<UserProfile>): Promise<{ success: boolean; error?: string }> => {
    if (!user) return { success: false, error: 'Not logged in.' };
    try {
      const updated = { ...user, ...updates };
      if (isSupabaseConfigured()) {
        const { error } = await supabase.from('profiles').update({
          username: updates.username,
          full_name: updates.full_name,
          phone: updates.phone,
          country_code: updates.country_code,
        }).eq('id', user.id);
        if (error) return { success: false, error: error.message };
      }
      setUser(updated);
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Update failed' };
    }
  };

  const changePassword = async (oldPass: string, newPass: string): Promise<{ success: boolean; error?: string }> => {
    try {
      if (isSupabaseConfigured()) {
        if (!user?.email) return { success: false, error: 'No email on account to verify the current password.' };
        const { error: reauthError } = await supabase.auth.signInWithPassword({ email: user.email, password: oldPass });
        if (reauthError) return { success: false, error: 'Current password is incorrect.' };
        const { error } = await supabase.auth.updateUser({ password: newPass });
        if (error) return { success: false, error: error.message };
        return { success: true };
      }
      if (import.meta.env.PROD) return { success: false, error: 'Authentication is not configured.' };
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Password change failed' };
    }
  };

  const resetPassword = async (email: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      try {
        const res = await fetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reset-password', email, redirectTo }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success) {
          return { success: true };
        }
        if (!json.fallbackToSupabase) {
          return { success: false, error: json.message || 'Failed to send reset email.' };
        }
      } catch {
        /* fall back to Supabase built-in email */
      }

      if (isSupabaseConfigured()) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) return { success: false, error: error.message };
        return { success: true };
      }
      return { success: true };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Reset failed' };
    }
  };

  // Retired 2026-12-13: per-user free grants no longer exist. Free access
  // is controlled solely by Admin Settings → Global Free Plan
  // (site_settings.free_plan_enabled). Kept as a no-op for compatibility.
  const grantFreeAccess = async (_userId: string) => { /* no-op: use global toggle */ };

  const refreshNotifications = async () => { await refreshNotificationsRef.current(); };

  const persistReadIds = (ids: string[]) => {
    try {
      const existing = JSON.parse(localStorage.getItem('ew_read_notif_ids') || '[]');
      const merged = Array.from(new Set([...(Array.isArray(existing) ? existing : []), ...ids])).slice(-200);
      localStorage.setItem('ew_read_notif_ids', JSON.stringify(merged));
    } catch { /* ignore */ }
  };

  const persistReadState = async (ids: string[] | 'all') => {
    try {
      if (!user?.id || !isSupabaseConfigured()) return;
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) return;
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(ids === 'all' ? { all: true } : { ids }),
      });
    } catch { /* local read-state already applied */ }
  };

  const markNotificationRead = (id: string) => {
    persistReadIds([id]);
    setNotifications(prev => {
      const updated = prev.map(n => n.id === id ? { ...n, read: true } : n);
      saveNotifications(updated);
      return updated;
    });
    void persistReadState([id]);
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => {
      persistReadIds(prev.map(n => n.id));
      const updated = prev.map(n => ({ ...n, read: true }));
      saveNotifications(updated);
      return updated;
    });
    void persistReadState('all');
  };

  const addNotification = async (notif: Omit<Notification, 'id' | 'created_at' | 'read'>): Promise<{ success: boolean; error?: string; notification?: Notification }> => {
    try {
      if (!isSupabaseConfigured()) {
        return { success: false, error: 'Supabase is not configured on this deployment.' };
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) return { success: false, error: 'Admin session expired. Log in again and retry.' };
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: notif.title,
          message: notif.message,
          targetUserId: notif.user_id || 'all',
          sentByAdmin: notif.sent_by_admin,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        return { success: false, error: String(json.message || `Failed to send notification (HTTP ${res.status}).`) };
      }
      const saved: Notification = json.notification;
      if (saved && (saved.user_id === 'all' || saved.user_id === user?.id)) {
        setNotifications(prev => {
          const updated = [saved, ...prev];
          saveNotifications(updated);
          return updated;
        });
      }
      return { success: true, notification: saved };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Failed to send notification.' };
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      subscription,
      notifications,
      unreadCount,
      loading,
      isAdmin: user?.role === 'admin',
      hasFreeAccess: freePlanEnabled,
      freePlanEnabled,
      hasActiveAccess:
        user?.role === 'admin' ||
        freePlanEnabled ||
        ((subscription?.status === 'active' && Number(subscription.amount ?? 0) > 0) && new Date(subscription.expires_at).getTime() > Date.now()),
      login,
      register,
      logout,
      updateProfile,
      changePassword,
      resetPassword,
      setSubscription,
      grantFreeAccess,
      refreshFreePlanSetting,
      markNotificationRead,
      markAllNotificationsRead,
      refreshNotifications,
      addNotification,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
