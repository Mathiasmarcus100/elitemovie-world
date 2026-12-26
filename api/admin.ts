import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * POST /api/admin  (Bearer session token of an existing admin required)
 * Body: { action: 'sync-movies' | 'promote' | 'grant', ... }
 * - sync-movies: runs the same upstream catalogue sync as the cron job (force).
 * - promote:     { targetId, role: 'admin'|'user' } updates profiles.role and admin_users.
 * - set-free-plan:{ enabled } sets the GLOBAL free plan for everyone in
 *                     site_settings.free_plan_enabled (default OFF). This is
 *                     the only free-access switch: per-user grants are retired.
 * - grant/revoke: legacy per-user actions retained only so stale admin
 *                     bundles fail closed; they no longer confer access.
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
  let baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movapi.ugbigbrands.com').replace(/\/+$/, '');
  if (/(?:^|\/)adult(?:[/ ?#]|$)/i.test(baseUrl)) baseUrl = 'https://movapi.ugbigbrands.com';

  const apiKey = process.env.MOVIE_API_KEY;
  const apiUsername = process.env.MOVIE_API_USERNAME;
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'application/json',
    'Referer': `${baseUrl}/`,
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['x-api-key'] = apiKey;
  }
  if (apiUsername) headers['X-Username'] = apiUsername;

// Adult-content guard: never fetch, persist, or serve upstream /adult items.
const ADULT_CATEGORY_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|nc-?17|xxx|hentai|jav|onlyfans|pornhub|xvideos|brazzers)\b|(?:^|\s)\+?18\s*\+|\+\s*18(?:\s|$)/i;
const ADULT_TITLE_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|nc-?17|hardcore|softcore|xxx|hentai|jav|nude|nudity|onlyfans|pornhub|xvideos|brazzers)\b|(?:^|\s)\+?18\s*\+|\+\s*18(?:\s|$)/i;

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
  const syncPaths = [
    '/search?q=&limit=250',
    '/search?q=&limit=250&type=movie',
    '/search?q=&limit=250&type=series',
    '/dashboard',
    '/search?q=Action&limit=250',
    '/search?q=Drama&limit=250',
    '/search?q=Comedy&limit=250',
    '/search?q=Horror&limit=250',
    '/search?q=War&limit=250',
    '/search?q=History&limit=250',
    '/search?q=Thriller&limit=250',
    '/search?q=Romance&limit=250',
    '/search?q=Vj%20Junior&limit=250',
    '/search?q=Vj%20Emmy&limit=250',
  ];
  for (const path of syncPaths) {
    try {
      const r = await fetch(`${baseUrl}${path}`, { headers, signal: AbortSignal.timeout(15000) });
      upstreamStatus[path] = String(r.status);
      if (r.ok) {
        const rawText = await r.text();
        let json: any;
        try { json = JSON.parse(rawText); } catch { continue; }
        const sectionItems: RawUpstreamItem[] = Array.isArray(json?.sections)
          ? json.sections.flatMap((sec: any) => Array.isArray(sec?.items) ? sec.items : Array.isArray(sec?.movies) ? sec.movies : [])
          : [];
        const items: RawUpstreamItem[] = [
          ...(Array.isArray(json) ? json : []),
          ...(json.items || []),
          ...(json.movies || []),
          ...(json.latest || []),
          ...(json.episodes || []),
          ...(json.series || []).map((s: RawUpstreamItem) => ({ ...s, is_series: true })),
          ...sectionItems,
        ];
        collected.push(...items.filter((item) => !isAdultContent(item)));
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
  let upsertErrorMsg = '';

  if (supabase && uniqueMap.size > 0) {
    const { count: beforeCount } = await supabase.from('movies').select('*', { count: 'exact', head: true });
    const rows = Array.from(uniqueMap.entries()).map(([extId, raw]) => {
      const baseGenres = (raw.category_id && CATEGORY_GENRE_MAP[String(raw.category_id)]) || (raw.category_name ? [raw.category_name] : ['Action']);
      const genres = [...baseGenres];
      const hay = `${raw.category_name || ''} ${raw.title || ''} ${raw.description || ''}`;
      if (/\b(war|battle|army|soldier|military|sniper|combat|wwii|ww2|platoon|marine|troops|warfare)\b/i.test(hay) && !genres.includes('War')) {
        genres.push('War');
      }
      if (/\b(history|historical|ancient|empire|kingdom|dynasty|century|medieval|pharaoh|gladiator|viking|spartan|ottoman|colonial|independence)\b/i.test(hay) && !genres.includes('History')) {
        genres.push('History');
      }
      const rawUrl = raw.playingurl || raw.streamurl || raw.downloadurl || '';
      const streamUrl = !rawUrl
        ? null
        : rawUrl.startsWith('http')
          ? rawUrl
          : `${baseUrl}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
      return {
        external_movie_id: extId,
        title: raw.title || 'Untitled',
        description: raw.description || `Translated by ${raw.vj || 'EliteWatch VJ'}`,
        poster_url: raw.image || '',
        backdrop_url: raw.backdrop || raw.image || '',
        genre: genres,
        vj_name: raw.vj || 'VJ Junior',
        stream_url: streamUrl,
        type: raw.is_series ? 'series' : 'movie',
        last_synced_at: new Date().toISOString(),
      };
    });

    for (let i = 0; i < rows.length; i += 500) {
      const { error: uErr } = await supabase
        .from('movies')
        .upsert(rows.slice(i, i + 500), { onConflict: 'external_movie_id', ignoreDuplicates: false });
      if (uErr && !upsertErrorMsg) {
        upsertErrorMsg = uErr.message;
      }
    }

    const { count: afterCount } = await supabase.from('movies').select('*', { count: 'exact', head: true });
    totalInDb = afterCount ?? rows.length;
    added = Math.max(0, totalInDb - (beforeCount ?? 0));

    await supabase.from('api_sync_logs').insert({
      task_name: 'sync-movies',
      status: upsertErrorMsg ? 'error' : 'success',
      records_processed: rows.length,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

  return {
    success: !upsertErrorMsg,
    task: 'sync-movies',
    records_processed: uniqueMap.size,
    added,
    total: totalInDb,
    upstream_status: upstreamStatus,
    ...(upsertErrorMsg ? { message: upsertErrorMsg } : {}),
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

    if (action === 'set-free-plan') {
      if (typeof body.enabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'enabled must be a boolean.' });
      }
      const enabled = body.enabled;
      const { error: sErr } = await supabase.from('site_settings').upsert(
        {
          setting_key: 'free_plan_enabled',
          setting_value: enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'setting_key' }
      );
      if (sErr) {
        return res.status(500).json({ success: false, message: `Failed to save global free plan: ${sErr.message}` });
      }
      return res.status(200).json({ success: true, action, enabled });
    }

    if (action === 'grant' || action === 'revoke') {
      // Retired 2026-12-13: free access is controlled only by the global
      // free_plan_enabled setting in Admin Settings. Per-user grants no
      // longer confer access anywhere (auth + download ignore them).
      return res.status(400).json({
        success: false,
        message: 'Per-user free grants were removed. Use Admin Settings → Global Free Plan (ON for everyone / OFF for everyone).',
      });
    }

    // Legacy 'grant-legacy-disabled' / old 'revoke' bodies were removed:
    // they are unreachable (guard above returns 400) and kept out so a
    // stale bundle can never recreate per-user free access.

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

    if (action === 'set-social-links') {
      const whatsapp = String(body.whatsapp || '').trim();
      const telegram = String(body.telegram || '').trim();
      const clean = { whatsapp, telegram };
      const { error: sErr } = await supabase.from('site_settings').upsert(
        {
          setting_key: 'social_links',
          setting_value: clean,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'setting_key' }
      );
      if (sErr) {
        return res.status(500).json({ success: false, message: `Failed to save social links: ${sErr.message}` });
      }
      return res.status(200).json({ success: true, action, saved: clean });
    }

    return res.status(400).json({ success: false, message: `Unknown action: ${action}` });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Admin action failed';
    return res.status(500).json({ success: false, message });
  }
}
