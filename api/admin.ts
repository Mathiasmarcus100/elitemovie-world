import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * POST /api/admin  (Bearer session token of an existing admin required)
 * Body: { action: 'sync-movies' | 'promote' | 'grant', ... }
 * - sync-movies: runs the same upstream catalogue sync as the cron job (force).
 * - promote:     { targetId, role: 'admin'|'user' } updates profiles.role and admin_users.
 * - grant:       { targetId, plan } grants a free subscription (profiles.free_access + subscriptions row).
 * - revoke:      { targetId } removes a free grant (free_access=false + cancels granted subs).
 *                     for every signed-in user; guests still must sign in).
 * - set-plan-prices:  { prices: {daily,weekly,monthly} } upserts subscription_plan_prices
 *                     (goes through service role so browser RLS can't block it).
 * - set-plan-status:  { status: {daily,weekly,monthly} } upserts subscription_plans_enabled.
 *
 * Runs with the Supabase service-role key on the server, so RLS cannot block
 * admin operations the way direct browser (anon) writes often are.
 */

interface TaskResult {
  success: boolean;
  task: string;
  skipped?: boolean;
  [key: string]: unknown;
}

interface RawUpstreamItem {
  id?: number | string;
  series_code?: string;
  slug?: string;
  title?: string;
  vj?: string;
  category_id?: string;
  category_name?: string;
  downloadurl?: string;
  image?: string;
  backdrop?: string;
  playingurl?: string;
  streamurl?: string;
  description?: string;
  is_series?: boolean;
  timestamp?: string;
}
const CATEGORY_GENRE_MAP: Record<string, string[]> = {
  '1': ['Action'],
  '2': ['Horror'],
  '5': ['Thriller', 'Mystery'],
  '7': ['Fantasy', 'Adventure'],
  '9': ['Comedy'],
  '12': ['Crime', 'Mystery'],
  '13': ['Adventure', 'Family'],
  '14': ['Sci Fi'],
  '15': ['Romance'],
  '17': ['Drama'],
  '18': ['Biography', 'Drama'],
  '19': ['Thriller', 'Action'],
  '20': ['Animation'],
  '25': ['Drama'],
  '26': ['Documentary'],
};
function inferYear(item: RawUpstreamItem): number {
  if (item.timestamp) {
    const y = parseInt(item.timestamp.slice(0, 4), 10);
    if (!isNaN(y) && y >= 1990 && y <= new Date().getFullYear()) return y;
  }
  const titleMatch = item.title?.match(/\b(19\d{2}|20[0-2]\d)\b/);
  if (titleMatch) return parseInt(titleMatch[1], 10);

  const numId = Number(item.id);
  if (!isNaN(numId)) {
    if (numId >= 67000) return 2026;
    if (numId >= 65000) return 2025;
    if (numId >= 60000) return 2024;
    if (numId >= 50000) return 2023;
    if (numId >= 35000) return 2022;
    if (numId >= 20000) return 2021;
    if (numId >= 10000) return 2020;
    return 2019;
  }
  return 2024;
}
async function runSyncMovies(supabase: SupabaseClient | null, force = false): Promise<TaskResult> {
  if (!force && supabase) {
    const { data: lastSync } = await supabase
      .from('api_sync_logs')
      .select('completed_at')
      .eq('task_name', 'sync-movies')
      .eq('status', 'success')
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastSync?.completed_at) {
      const ageMs = Date.now() - new Date(lastSync.completed_at).getTime();
      if (ageMs < 24 * 60 * 60 * 1000) {
        return {
          success: true,
          task: 'sync-movies',
          skipped: true,
          message: 'Already synced within the last 24 hours.',
        };
      }
    }
  }

  const startedAt = new Date().toISOString();
  let baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movie-api.shacks.tech').replace(/\/+$/, '');
  if (isAdultUpstreamUrl(baseUrl)) baseUrl = 'https://movie-api.shacks.tech';

  const apiKey = process.env.MOVIE_API_KEY;
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'application/json',
    'Referer': `${baseUrl}/`,
  };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

// Adult-content guard: never fetch, persist, or serve upstream /adult items.
const ADULT_CATEGORY_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18)\b|18\s*\+/i;
const ADULT_TITLE_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|hardcore)\b|18\s*\+/i;

type AdultCandidate = {
  category_id?: unknown;
  category_name?: unknown;
  category?: unknown;
  genre?: unknown;
  title?: unknown;
  name?: unknown;
  is_adult?: unknown;
  adult?: unknown;
  source?: unknown;
  section?: unknown;
  endpoint?: unknown;
  url?: unknown;
};

function containsAdultCategory(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'string') {
    const text = value.toLowerCase();
    if (/(?:^|[/_-])adult(?:[/_-]|$)/.test(text)) return true;
    return ADULT_CATEGORY_PATTERN.test(text);
  }
  if (Array.isArray(value)) return value.some(containsAdultCategory);
  return false;
}

function hasAdultTitle(value: unknown): boolean {
  return typeof value === 'string' && ADULT_TITLE_PATTERN.test(value);
}

function isAdultContent(item: AdultCandidate | Record<string, unknown>): boolean {
  const candidate = item as AdultCandidate;
  if (candidate.is_adult === true || candidate.adult === true) return true;
  return [
    candidate.category_name,
    candidate.category,
    candidate.genre,
    candidate.source,
    candidate.section,
    candidate.endpoint,
    candidate.url,
  ].some(containsAdultCategory) || hasAdultTitle(candidate.title) || hasAdultTitle(candidate.name);
}

function filterAdultContent<T extends Record<string, unknown>>(items: T[]): T[] {
  return items.filter((item) => !isAdultContent(item));
}

function isAdultUpstreamUrl(input: string | URL): boolean {
  try {
    const url = typeof input === 'string' ? new URL(input) : input;
    const path = decodeURIComponent(url.pathname).toLowerCase();
    return path === '/adult' || path.startsWith('/adult/') || path.includes('/adult/');
  } catch {
    return /(?:^|\/)adult(?:[/ ?#]|$)/i.test(String(input));
  }
}

  const collected: RawUpstreamItem[] = [];
  const upstreamStatus: Record<string, string> = {};
  // Upstream (movie-api.shacks.tech) now serves its catalogue from /dashboard
  // (its own frontend fetches `/dashboard` with Accept: application/json);
  // the old /movies, /latest, /series paths return the SPA HTML page.
  for (const path of ['/dashboard', '/movies', '/latest', '/series']) {
    try {
      const r = await fetch(`${baseUrl}${path}`, { headers, signal: AbortSignal.timeout(15000) });
      upstreamStatus[path] = String(r.status);
      if (r.ok) {
        const rawText = await r.text();
        let json: any;
        try { json = JSON.parse(rawText); } catch { continue; }
        const items: RawUpstreamItem[] = [
          ...(Array.isArray(json) ? json : []),
          ...(json.movies || []),
          ...(json.latest || []),
          ...(json.episodes || []),
          ...(json.series || []).map((s: RawUpstreamItem) => ({ ...s, is_series: true })),
        ];
        collected.push(...items.filter((item) => !isAdultContent(item)));
        if (collected.length > 0) break; // first working catalogue endpoint wins
      }
    } catch (e) {
      upstreamStatus[path] = `ERR:${(e as Error)?.message || 'fetch_failed'}`;
    }
  }

  const uniqueMap = new Map<string, RawUpstreamItem>();
  for (const item of collected) {
    if (isAdultContent(item)) continue;
    const extId = String(item.id ?? item.series_code ?? item.slug ?? '');
    if (extId && item.title) uniqueMap.set(extId, item);
  }

  let added = 0;
  let totalInDb = uniqueMap.size;

  if (supabase && uniqueMap.size > 0) {
    const { count: beforeCount } = await supabase.from('movies').select('*', { count: 'exact', head: true });
    const rows = Array.from(uniqueMap.entries()).map(([extId, raw]) => ({
      external_movie_id: extId,
      title: raw.title || 'Untitled',
      description: raw.description || `Translated by ${raw.vj || 'EliteWatch VJ'}`,
      poster_url: raw.image || '',
      backdrop_url: raw.backdrop || raw.image || '',
      release_year: inferYear(raw),
      genre: (raw.category_id && CATEGORY_GENRE_MAP[String(raw.category_id)]) || (raw.category_name ? [raw.category_name] : ['Action']),
      vj_name: raw.vj || 'VJ Junior',
      stream_url: (() => {
        const u = raw.playingurl || raw.streamurl || raw.downloadurl || null;
        if (!u) return null;
        return u.startsWith('http') ? u : `${baseUrl}${u.startsWith('/') ? u : `/${u}`}`;
      })(),
      type: raw.is_series ? 'series' : 'movie',
      last_synced_at: new Date().toISOString(),
    }));

    await supabase.from('movies').upsert(rows, { onConflict: 'external_movie_id', ignoreDuplicates: false });

    const { count: afterCount } = await supabase.from('movies').select('*', { count: 'exact', head: true });
    totalInDb = afterCount ?? rows.length;
    added = Math.max(0, totalInDb - (beforeCount ?? 0));

    await supabase.from('api_sync_logs').insert({
      task_name: 'sync-movies',
      status: 'success',
      records_processed: rows.length,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

  return {
    success: true,
    task: 'sync-movies',
    records_processed: uniqueMap.size,
    added,
    total: totalInDb,
    upstream_status: upstreamStatus,
  };
}

function getServiceSupabase(): SupabaseClient | null {
  try {
    const rawUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
    const supabaseUrl = rawUrl.replace(/\/+$/, '');
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseKey) return null;
    return createClient(supabaseUrl, supabaseKey);
  } catch {
    return null;
  }
}

const PLAN_DAYS: Record<string, number> = { free: 3650, daily: 1, weekly: 7, monthly: 30 };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return res.status(500).json({ success: false, message: 'Supabase service credentials are not configured.' });
  }

  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return res.status(401).json({ success: false, message: 'Missing authorization token.' });
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return res.status(401).json({ success: false, message: 'Invalid or expired session.' });
  }
  const callerId = userData.user.id;

  const [{ data: callerProfile }, { data: adminRow }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', callerId).maybeSingle(),
    supabase.from('admin_users').select('user_id').eq('user_id', callerId).maybeSingle(),
  ]);
  if (callerProfile?.role !== 'admin' && !adminRow) {
    return res.status(403).json({ success: false, message: 'Admin privileges required.' });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const action = String(body.action || '');

  try {
    if (action === 'sync-movies') {
      const result = await runSyncMovies(supabase, true);
      return res.status(result.success ? 200 : 500).json({ success: result.success, action, ...result });
    }

    if (action === 'promote') {
      const targetId = String(body.targetId || '').trim();
      const role = String(body.role || '');
      if (!targetId || (role !== 'admin' && role !== 'user')) {
        return res.status(400).json({ success: false, message: 'targetId and a valid role (admin|user) are required.' });
      }
      if (targetId === callerId && role === 'user') {
        return res.status(400).json({ success: false, message: 'You cannot demote your own account.' });
      }
      const { data: target, error: tErr } = await supabase
        .from('profiles').select('id, username, role').eq('id', targetId).maybeSingle();
      if (tErr) return res.status(500).json({ success: false, message: tErr.message });
      if (!target) return res.status(404).json({ success: false, message: 'Target user not found.' });

      const { error: pErr } = await supabase.from('profiles').update({ role }).eq('id', targetId);
      if (pErr) return res.status(500).json({ success: false, message: `Failed to update profile role: ${pErr.message}` });

      if (role === 'admin') {
        const { error: aErr } = await supabase.from('admin_users').upsert({ user_id: targetId }, { onConflict: 'user_id' });
        if (aErr) return res.status(500).json({ success: false, message: `Profile updated but admin_users upsert failed: ${aErr.message}` });
      } else {
        const { error: aErr } = await supabase.from('admin_users').delete().eq('user_id', targetId);
        if (aErr) return res.status(500).json({ success: false, message: `Profile updated but admin_users delete failed: ${aErr.message}` });
      }
      return res.status(200).json({ success: true, action, targetId, role, username: target.username });
    }

    if (action === 'grant') {
      const targetId = String(body.targetId || '').trim();
      const plan = String(body.plan || 'monthly');
      if (!targetId || !(plan in PLAN_DAYS)) {
        return res.status(400).json({ success: false, message: 'targetId and a valid plan are required.' });
      }
      const { data: target, error: tErr } = await supabase
        .from('profiles').select('id, username').eq('id', targetId).maybeSingle();
      if (tErr) return res.status(500).json({ success: false, message: tErr.message });
      if (!target) return res.status(404).json({ success: false, message: 'Target user not found.' });

      const now = new Date();
      const expires = new Date(now.getTime() + PLAN_DAYS[plan] * 24 * 3600 * 1000);
      const { error: pErr } = await supabase
        .from('profiles')
        .update({ free_access: true, free_access_granted_at: now.toISOString() })
        .eq('id', targetId);
      if (pErr) return res.status(500).json({ success: false, message: `Failed to update profile: ${pErr.message}` });

      const { error: sErr } = await supabase.from('subscriptions').insert({
        user_id: targetId,
        plan,
        status: 'active',
        amount: 0,
        currency: 'UGX',
        starts_at: now.toISOString(),
        expires_at: expires.toISOString(),
        granted_by_admin: true,
      });
      if (sErr) return res.status(500).json({ success: false, message: `Access granted but subscription insert failed: ${sErr.message}` });

      return res.status(200).json({ success: true, action, targetId, plan, expires_at: expires.toISOString() });
    }

    if (action === 'revoke') {
      const targetId = String(body.targetId || '').trim();
      if (!targetId) {
        return res.status(400).json({ success: false, message: 'targetId is required.' });
      }
      const { data: target, error: tErr } = await supabase
        .from('profiles').select('id, username, role').eq('id', targetId).maybeSingle();
      if (tErr) return res.status(500).json({ success: false, message: tErr.message });
      if (!target) return res.status(404).json({ success: false, message: 'Target user not found.' });
      if (target.role === 'admin') {
        return res.status(400).json({ success: false, message: 'Admins always have access — demote them first if needed.' });
      }
      // Remove the free flag and cancel admin-granted subscriptions.
      // Paid subscriptions are NOT touched. The user keeps browsing the
      // catalogue; Play + Download lock again immediately.
      const { error: pErr } = await supabase
        .from('profiles')
        .update({ free_access: false, free_access_granted_at: null })
        .eq('id', targetId);
      if (pErr) return res.status(500).json({ success: false, message: `Failed to update profile: ${pErr.message}` });

      // Cancel EVERY active admin-granted sub. The previous filter
      // (amount = 0) missed granted subs whose amount column drifted
      // (e.g. NULL), leaving the target user with a still-active granted
      // subscription in the DB — the reported "Dis-grant refused" bug.
      // grantees are identified by granted_by_admin; amount=0 rows that
      // predate that flag are also cancelled. Paid subs (amount > 0 and
      // not admin-granted) are never touched.
      const { data: activeSubs, error: listErr } = await supabase
        .from('subscriptions')
        .select('id, amount, granted_by_admin')
        .eq('user_id', targetId)
        .eq('status', 'active');
      if (listErr) return res.status(500).json({ success: false, message: `Profile updated but reading subscriptions failed: ${listErr.message}` });
      const grantedIds = (activeSubs || [])
        .filter((s: { amount?: number | null; granted_by_admin?: boolean | null }) => !!s.granted_by_admin || Number(s.amount ?? 0) === 0)
        .map((s: { id: string }) => s.id);
      if (grantedIds.length > 0) {
        // DB check constraint subscriptions_status_check allows only
        // ('active','expired','canceled','pending') — single-L 'canceled',
        // NOT 'cancelled'. The double-L spelling made every revoke fail
        // ('violates check constraint subscriptions_status_check') AFTER
        // the profile flag had already been cleared, leaving Tester with
        // a still-active granted sub behind a cleared flag.
        const { error: sErr } = await supabase
          .from('subscriptions')
          .update({ status: 'canceled', expires_at: new Date().toISOString() })
          .in('id', grantedIds);
        if (sErr) return res.status(500).json({ success: false, message: `Profile updated but subscription cancel failed: ${sErr.message}` });
      }

      // Report what REMAINS, so the admin UI can be honest: if the user
      // still holds an active granted sub (e.g. a legacy row the filter
      // above somehow missed), say so instead of claiming success.
      const { data: remaining } = await supabase
        .from('subscriptions')
        .select('id, plan, amount, granted_by_admin, expires_at')
        .eq('user_id', targetId)
        .eq('status', 'active');
      const remainingGranted = (remaining || []).filter(
        (s: { granted_by_admin?: boolean | null; amount?: number | null }) => !!s.granted_by_admin || Number(s.amount ?? 0) === 0
      );
      return res.status(200).json({
        success: true,
        action,
        targetId,
        username: target.username,
        cancelled_subs: grantedIds.length,
        remaining_active_subs: remaining || [],
        remaining_granted_subs: remainingGranted.length,
        message: remainingGranted.length > 0
          ? `Free flag cleared and ${grantedIds.length} granted sub(s) cancelled, but ${remainingGranted.length} granted sub(s) still ACTIVE — see remaining_active_subs.`
          : 'Free access revoked.',
      });
    }

    if (action === 'set-plan-prices' || action === 'set-plan-status') {
      const isPrices = action === 'set-plan-prices';
      const raw = (isPrices ? body.prices : body.status) as Record<string, unknown> | undefined;
      if (!raw || typeof raw !== 'object') {
        return res.status(400).json({ success: false, message: `Missing ${isPrices ? 'prices' : 'status'} object.` });
      }
      const clean: Record<string, number | boolean> = {};
      for (const plan of ['daily', 'weekly', 'monthly'] as const) {
        clean[plan] = isPrices
          ? Math.max(0, Math.round(Number(raw[plan]) || 0))
          : raw[plan] !== false;
      }
      const { error: sErr } = await supabase.from('site_settings').upsert(
        {
          setting_key: isPrices ? 'subscription_plan_prices' : 'subscription_plans_enabled',
          setting_value: clean,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'setting_key' }
      );
      if (sErr) {
        return res.status(500).json({ success: false, message: `Failed to save ${isPrices ? 'prices' : 'plan status'}: ${sErr.message}` });
      }
      return res.status(200).json({ success: true, action, saved: clean });
    }

    return res.status(400).json({ success: false, message: `Unknown action: ${action}` });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Admin action failed';
    return res.status(500).json({ success: false, message });
  }
}
