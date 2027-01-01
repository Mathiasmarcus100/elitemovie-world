import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MarzPayClient } from './marzpay.js';
import { isAdultContent, isAdultUpstreamUrl } from './adult-filter.js';
import { resolveMovieGenres } from './genre-mapper.js';

export interface TaskResult {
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
  if (!isNaN(numId) && numId > 0) {
    if (numId >= 67000) return 2026;
    if (numId >= 65000) return 2025;
    if (numId >= 60000) return 2024;
    if (numId >= 50000) return 2023;
    if (numId >= 35000) return 2022;
    if (numId >= 20000) return 2021;
    if (numId >= 10000) return 2020;
    return 2019;
  }
  return new Date().getFullYear();
}

export function getServiceSupabase(): SupabaseClient | null {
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

export async function runApprovePayments(supabase: SupabaseClient): Promise<TaskResult> {
  const startedAt = new Date().toISOString();
  const { data: pendingPayments, error } = await supabase
    .from('payments')
    .select('id, user_id, provider_transaction_id, amount, currency')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return { success: false, task: 'approve-payments', message: error.message };
  }

  let approved = 0;
  let failed = 0;

  for (const payment of pendingPayments || []) {
    try {
      const tx = await MarzPayClient.checkTransaction(payment.provider_transaction_id);
      const nestedTx = (tx.data?.transaction as Record<string, unknown> | undefined) || undefined;
      const txStatus = String(nestedTx?.status || tx.data?.status || tx.status || '').toLowerCase();

      if (['completed', 'successful', 'success', 'paid', 'verified'].includes(txStatus)) {
        const paidAmount = Number((nestedTx?.amount as number) || payment.amount);
        await MarzPayClient.activateSubscription(supabase, {
          userId: String(payment.user_id),
          reference: String(payment.provider_transaction_id),
          amount: paidAmount,
          currency: String(payment.currency || 'UGX'),
        });
        approved++;
      } else if (['failed', 'cancelled', 'canceled', 'expired'].includes(txStatus)) {
        await supabase.from('payments').update({ status: 'failed' }).eq('id', payment.id);
        failed++;
      }
    } catch {
      // skip transient errors for individual transactions
    }
  }

  if (approved > 0 || failed > 0) {
    await supabase.from('api_sync_logs').insert({
      task_name: 'approve-payments',
      status: 'success',
      records_processed: approved + failed,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

  return {
    success: true,
    task: 'approve-payments',
    checked: (pendingPayments || []).length,
    approved,
    failed,
  };
}

export async function runExpireSubscriptions(supabase: SupabaseClient): Promise<TaskResult> {
  const startedAt = new Date().toISOString();
  const nowIso = new Date().toISOString();

  const { count: checkedCount } = await supabase
    .from('subscriptions')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'active');

  const { data: expiredRows, error } = await supabase
    .from('subscriptions')
    .update({ status: 'expired' })
    .eq('status', 'active')
    .lt('expires_at', nowIso)
    .select('id');

  if (error) {
    return { success: false, task: 'expire-subscriptions', message: error.message };
  }

  const expiredCount = expiredRows?.length ?? 0;

  if (expiredCount > 0) {
    await supabase.from('api_sync_logs').insert({
      task_name: 'expire-subscriptions',
      status: 'success',
      records_processed: expiredCount,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

  return {
    success: true,
    task: 'expire-subscriptions',
    subscriptions_checked: checkedCount ?? 0,
    subscriptions_expired: expiredCount,
  };
}

export async function runApproveComments(supabase: SupabaseClient): Promise<TaskResult> {
  if (process.env.AUTO_APPROVE_COMMENTS !== 'true') {
    return {
      success: true,
      task: 'approve-comments',
      skipped: true,
      comments_approved: 0,
      message: 'Auto-approval disabled (set AUTO_APPROVE_COMMENTS=true to enable).',
    };
  }

  const startedAt = new Date().toISOString();
  const now = new Date().toISOString();
  const { data: approvedRows, error } = await supabase
    .from('comments')
    .update({ status: 'approved', approved_at: now })
    .eq('status', 'pending')
    .select('id');

  if (error) {
    return { success: false, task: 'approve-comments', message: error.message };
  }

  const approvedCount = approvedRows?.length ?? 0;
  if (approvedCount > 0) {
    await supabase.from('api_sync_logs').insert({
      task_name: 'approve-comments',
      status: 'success',
      records_processed: approvedCount,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

  return {
    success: true,
    task: 'approve-comments',
    comments_approved: approvedCount,
  };
}

export async function runCheckApi(): Promise<TaskResult> {
  let baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movapi.ugbigbrands.com').replace(/\/+$/, '');
  if (isAdultUpstreamUrl(baseUrl)) baseUrl = 'https://movapi.ugbigbrands.com';

  const apiKey = process.env.MOVIE_API_KEY;
  const apiUsername = process.env.MOVIE_API_USERNAME;
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    'Accept': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['x-api-key'] = apiKey;
  }
  if (apiUsername) headers['X-Username'] = apiUsername;

  let apiStatus = 'unknown';
  let healthy = false;

  try {
    const probe = await fetch(`${baseUrl}/search?q=&limit=1`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    apiStatus = `HTTP ${probe.status}`;
    healthy = probe.ok;
  } catch (err: unknown) {
    apiStatus = `Error: ${err instanceof Error ? err.message : 'timeout'}`;
    healthy = false;
  }

  return {
    success: true,
    task: 'check-api',
    external_api_status: apiStatus,
    healthy,
  };
}

export async function runSyncMovies(supabase: SupabaseClient | null, force = false): Promise<TaskResult> {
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
      if (ageMs < 45 * 1000) {
        return {
          success: true,
          task: 'sync-movies',
          skipped: true,
          message: 'Already synced within the last 45 seconds.',
        };
      }
    }
  }

  const startedAt = new Date().toISOString();
  let baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movapi.ugbigbrands.com').replace(/\/+$/, '');
  if (isAdultUpstreamUrl(baseUrl)) baseUrl = 'https://movapi.ugbigbrands.com';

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

  if (supabase && uniqueMap.size > 0) {
    const { count: beforeCount } = await supabase.from('movies').select('*', { count: 'exact', head: true });
    const rows = Array.from(uniqueMap.entries()).map(([extId, raw]) => {
      const parsedTs = raw.timestamp ? Date.parse(String(raw.timestamp)) : NaN;
      return {
        external_movie_id: extId,
        title: raw.title || 'Untitled',
        description: raw.description || `Translated by ${raw.vj || 'EliteWatch VJ'}`,
        poster_url: raw.image || '',
        backdrop_url: raw.backdrop || raw.image || '',
        release_year: inferYear(raw),
        genre: resolveMovieGenres(raw),
        vj_name: raw.vj || 'VJ Junior',
        stream_url: (() => {
          const u = raw.playingurl || raw.streamurl || raw.downloadurl || null;
          if (!u) return null;
          return u.startsWith('http') ? u : `${baseUrl}${u.startsWith('/') ? u : `/${u}`}`;
        })(),
        type: raw.is_series ? 'series' : 'movie',
        last_synced_at: !Number.isNaN(parsedTs)
          ? new Date(parsedTs).toISOString()
          : '2020-01-01T00:00:00.000Z',
      };
    });

    for (let i = 0; i < rows.length; i += 500) {
      await supabase.from('movies').upsert(rows.slice(i, i + 500), { onConflict: 'external_movie_id', ignoreDuplicates: false });
    }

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
