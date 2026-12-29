import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'crypto';
import crypto from 'crypto';

// ---------------------------------------------------------------------------
// INLINED LIBS (api/_lib/* imports crash at function load on this deployment;
// handlers must be self-contained). Generated 2026-12-11.
// ---------------------------------------------------------------------------
const DEFAULT_MARZPAY_API_URL = 'https://wallet.wearemarz.com/api/v1';

function getMarzPayConfig() {
  const apiUrl = (process.env.MARZPAY_API_URL || DEFAULT_MARZPAY_API_URL).replace(/\/+$/, '');
  const apiKey = process.env.MARZPAY_API_KEY || '';
  const apiSecret = process.env.MARZPAY_API_SECRET || '';
  const basicAuth = process.env.MARZPAY_BASIC_AUTH || '';
  const webhookSecret = process.env.MARZPAY_WEBHOOK_SECRET || apiSecret || '';
  return { apiUrl, apiKey, apiSecret, basicAuth, webhookSecret };
}

interface MarzPayCollectResponse {
  status: string;
  message?: string;
  data?: {
    reference?: string;
    uuid?: string;
    transaction_id?: string;
    status?: string;
    amount?: number;
    currency?: string;
    [key: string]: unknown;
  };
}

const COUNTRY_CALLING_CODES: Record<string, string> = {
  UG: '256',
  KE: '254',
  RW: '250',
  TZ: '255',
  CD: '243',
  ZM: '260',
  CM: '237',
  GH: '233',
  NG: '234',
  ZA: '27',
};

class MarzPayClient {
  static getAuthHeader(): string {
    const { apiKey, apiSecret, basicAuth } = getMarzPayConfig();
    if (basicAuth) {
      return `Basic ${basicAuth}`;
    }
    if (apiKey && apiSecret) {
      const token = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
      return `Basic ${token}`;
    }
    return `Bearer ${apiKey}`;
  }

  static isConfigured(): boolean {
    const { apiKey, apiSecret, basicAuth } = getMarzPayConfig();
    return Boolean(basicAuth || (apiKey && apiSecret) || apiKey);
  }

  static formatPhoneNumber(phoneNumber: string, country = 'UG'): string {
    const clean = phoneNumber.replace(/[^0-9+]/g, '');
    if (clean.startsWith('+')) return clean;

    const code = COUNTRY_CALLING_CODES[country.toUpperCase()];
    if (code) {
      if (clean.startsWith(code)) return `+${clean}`;
      if (clean.startsWith('0')) return `+${code}${clean.substring(1)}`;
      return `+${code}${clean}`;
    }

    return `+${clean}`;
  }

  static async collectMoney(params: {
    amount: number;
    phoneNumber: string;
    country?: string;
    currency?: string;
    description: string;
    reference?: string;
    callbackUrl: string;
    metadata?: Record<string, string | number>;
  }): Promise<{ reference: string; response: MarzPayCollectResponse }> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const country = (params.country || 'UG').trim().toUpperCase();
    const formattedPhone = this.formatPhoneNumber(params.phoneNumber, country);
    const reference = params.reference || crypto.randomUUID();

    const payload: Record<string, unknown> = {
      amount: Math.round(params.amount),
      phone_number: formattedPhone,
      country,
      description: params.description,
      reference,
    };

    if (params.callbackUrl && /^https:\/\/(?!localhost|127\.0\.0\.1)/i.test(params.callbackUrl)) {
      payload.callback_url = params.callbackUrl;
    }

    if (params.metadata && Object.keys(params.metadata).length > 0) {
      payload.metadata = params.metadata;
    }

    const { apiUrl } = getMarzPayConfig();
    const endpoint = `${apiUrl}/collect-money`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await res.text();
    let data: MarzPayCollectResponse & { errors?: Record<string, string[]>; error_code?: string };
    try {
      data = rawText ? JSON.parse(rawText) : { status: 'error' };
    } catch {
      throw new Error(`Payment gateway returned invalid response (${res.status})`);
    }

    if (!res.ok) {
      if (data.error_code === 'IP_WHITELIST_REQUIRED') {
        throw new Error(
          'MarzPay blocked this server IP (IP_WHITELIST_REQUIRED). Add the server IP or disable IP whitelist in MarzPay Dashboard > IP Whitelist.'
        );
      }
      const validationMsg = data.errors ? Object.values(data.errors).flat().join(' ') : '';
      throw new Error(validationMsg || data.message || `Payment gateway error (${res.status})`);
    }

    return { reference, response: data };
  }

  static async checkTransaction(reference: string): Promise<MarzPayCollectResponse> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const { apiUrl } = getMarzPayConfig();
    const endpoint = `${apiUrl}/collect-money/${encodeURIComponent(reference)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: this.getAuthHeader(),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await res.text();
    let data: MarzPayCollectResponse;
    try {
      data = rawText ? JSON.parse(rawText) : { status: 'error' };
    } catch {
      throw new Error(`Verification returned invalid response (${res.status})`);
    }
    if (!res.ok) {
      throw new Error(data.message || `Verification error (${res.status})`);
    }
    return data;
  }

  static verifyWebhook(
    signatureHeader: string | null | undefined,
    rawBody: string,
    secret = getMarzPayConfig().webhookSecret
  ): boolean {
    // Fail closed: without a configured secret, no webhook can be trusted.
    if (!secret) return false;
    if (!signatureHeader) return false;
    try {
      const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      const sig = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
      const expectedBuf = Buffer.from(expected);
      const sigBuf = Buffer.from(sig);
      if (expectedBuf.length !== sigBuf.length) return false;
      return crypto.timingSafeEqual(expectedBuf, sigBuf);
    } catch {
      return false;
    }
  }

  static isWebhookConfigured(): boolean {
    return Boolean(getMarzPayConfig().webhookSecret);
  }

  /** Map a verified paid amount (UGX) to a plan. Server-side source of truth. */
  static planForAmount(amount: number): 'daily' | 'weekly' | 'monthly' {
    if (amount >= 20000) return 'monthly';
    if (amount >= 5000) return 'weekly';
    return 'daily';
  }

  static planDays(plan: string): number {
    if (plan === 'monthly') return 30;
    if (plan === 'weekly') return 7;
    return 1;
  }

  /**
   * Idempotently activate a subscription for a verified payment.
   * Safe to call from verify + webhook + cron: the subscription is only
   * inserted if the payment row was transitioned pending->verified by us,
   * or if no verified activation exists yet for this transaction.
   */
  static async activateSubscription(
    supabase: {
      from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
    },
    params: { userId: string; reference: string; amount: number; currency: string }
  ): Promise<{ plan: string; days: number; alreadyActive: boolean }> {
    const plan = this.planForAmount(params.amount);
    const days = this.planDays(plan);
    const now = new Date();

    const { data: payment } = await supabase
      .from('payments')
      .select('status, user_id, amount')
      .eq('provider_transaction_id', params.reference)
      .maybeSingle();

    if (payment?.status === 'verified') {
      // Already activated by verify/webhook/cron — do not insert a duplicate.
      return { plan, days, alreadyActive: true };
    }

    if (payment) {
      const { error } = await supabase
        .from('payments')
        .update({ status: 'verified', verified_at: now.toISOString(), amount: params.amount })
        .eq('provider_transaction_id', params.reference)
        .eq('status', 'pending');
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('payments').upsert(
        {
          user_id: params.userId,
          provider: 'marzpay',
          provider_transaction_id: params.reference,
          amount: params.amount,
          currency: params.currency || 'UGX',
          status: 'verified',
          verified_at: now.toISOString(),
        },
        { onConflict: 'provider_transaction_id' }
      );
      if (error) throw new Error(error.message);
    }

    const { error: subError } = await supabase.from('subscriptions').insert({
      user_id: params.userId,
      plan,
      status: 'active',
      amount: params.amount,
      currency: params.currency || 'UGX',
      starts_at: now.toISOString(),
      expires_at: new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString(),
      granted_by_admin: false,
    });
    if (subError) throw new Error(subError.message);
    return { plan, days, alreadyActive: false };
  }
}

// --- cron-auth ---
/**
 * Fail-closed cron authorization for external schedulers (e.g. cron-job.org).
 * Requires `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`.
 */
function requireCronAuth(req: VercelRequest, res: VercelResponse): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    res.status(500).json({ success: false, message: 'CRON_SECRET is not configured.' });
    return false;
  }

  const authHeader = String(req.headers['authorization'] || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const headerToken = String(req.headers['x-cron-secret'] || '');
  const provided = bearerToken || headerToken;

  let valid = false;
  try {
    const expectedBuf = Buffer.from(cronSecret, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    valid =
      providedBuf.length === expectedBuf.length &&
      timingSafeEqual(providedBuf, expectedBuf);
  } catch {
    valid = false;
  }

  if (!valid) {
    res.status(401).json({ success: false, message: 'Unauthorized cron task execution' });
    return false;
  }
  return true;
}

// --- cron-tasks ---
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
  stream_url?: string;
  description?: string;
  is_series?: boolean;
  timestamp?: string;
  name?: string;
  home_team?: string;
  homeTeam?: string;
  away_team?: string;
  awayTeam?: string;
  channel_id?: string;
  match_id?: string;
}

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

async function runApprovePayments(supabase: SupabaseClient): Promise<TaskResult> {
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

async function runExpireSubscriptions(supabase: SupabaseClient): Promise<TaskResult> {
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

async function runApproveComments(supabase: SupabaseClient): Promise<TaskResult> {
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

async function runCheckApi(): Promise<TaskResult> {
  let baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movapi.ugbigbrands.com').replace(/\/+$/, '');
  if (/(?:^|\/)adult(?:[/ ?#]|$)/i.test(baseUrl)) baseUrl = 'https://movapi.ugbigbrands.com';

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

async function runSyncFootball(supabase: SupabaseClient | null): Promise<TaskResult> {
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

  const footballPaths = [
    ['/api/football/live?limit=250', 'Sports'],
    ['/api/football?limit=250', 'Sports'],
    ['/search?q=Football&limit=250', 'Sports'],
    ['/search?q=Sports&limit=250', 'Sports'],
    ['/search?q=Live&limit=250', 'Live TV'],
    ['/search?q=Match&limit=250', 'Sports'],
    ['/search?q=Fixture&limit=250', 'Sports'],
  ] as const;

  function pickItems(j: any, depth = 0): any[] {
    if (depth > 5) return [];
    if (Array.isArray(j)) return j;
    if (j && typeof j === 'object') {
      for (const k of ['items', 'movies', 'channels', 'series', 'data', 'results', 'content', 'result', 'matches', 'fixtures']) {
        const v = j[k];
        if (Array.isArray(v)) return v;
        if (v && typeof v === 'object') {
          const found = pickItems(v, depth + 1);
          if (found.length) return found;
        }
      }
    }
    return [];
  }

  for (const [path, genre] of footballPaths) {
    try {
      const r = await fetch(`${baseUrl}${path}`, { headers, signal: AbortSignal.timeout(15000) });
      upstreamStatus[path] = String(r.status);
      if (!r.ok) continue;
      const json: any = await r.json();
      const items: RawUpstreamItem[] = pickItems(json) as RawUpstreamItem[];
      upstreamStatus[path + ':count'] = items.length;
      console.log('[sync-football]', path, 'status', r.status, 'items', items.length);
      for (const raw of items) {
        if (isAdultContent(raw)) continue;
        const it: any = {
          ...raw,
          title: raw.title || raw.name
            || ((raw.home_team || raw.homeTeam) && (raw.away_team || raw.awayTeam)
              ? `${raw.home_team || raw.homeTeam} vs ${raw.away_team || raw.awayTeam}`
              : undefined),
          id: raw.id || raw.channel_id || raw.series_code || raw.match_id,
          playingurl: raw.playingurl || raw.streamurl || raw.stream_url
            || ((raw.id || raw.channel_id) ? `/stream/${raw.id || raw.channel_id}` : null),
        };
        collected.push({ ...it, _endpoint: path, _genreOverride: genre } as any);
      }
    } catch { /* ignore individual endpoint failures */ }
  }

  const uniqueMap = new Map<string, RawUpstreamItem>();
  for (const item of collected) {
    if (isAdultContent(item)) continue;
    const extId = String(item.id ?? item.series_code ?? item.slug ?? ((item as any).playingurl || (item as any).streamurl || (item as any).downloadurl || (item as any).stream_url ? stableId(String((item as any).playingurl || (item as any).streamurl || (item as any).downloadurl || (item as any).stream_url)) : ''));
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
      poster_url: raw.image || raw.poster_url || raw.cover || raw.thumbnail || raw.logo || raw.art || '',
      backdrop_url: raw.backdrop || raw.image || raw.poster_url || raw.cover || raw.thumbnail || raw.logo || raw.art || '',
      release_year: inferYear(raw),
      genre: (raw as any)._genreOverride ? [(raw as any)._genreOverride] : ['Sports'],
      vj_name: raw.vj || 'VJ Junior',
      stream_url: (() => {
        const u = raw.playingurl || raw.streamurl || raw.downloadurl || null;
        if (!u) return null;
        return u.startsWith('http') ? u : `${baseUrl}${u.startsWith('/') ? u : `/${u}`}`;
      })(),
      type: raw.is_series ? 'series' : 'movie',
      last_synced_at: new Date().toISOString(),
    }));

    for (let i = 0; i < rows.length; i += 500) {
      await supabase.from('movies').upsert(rows.slice(i, i + 500), { onConflict: 'external_movie_id', ignoreDuplicates: false });
    }

    const { count: afterCount } = await supabase.from('movies').select('*', { count: 'exact', head: true });
    totalInDb = afterCount ?? rows.length;
    added = Math.max(0, totalInDb - (beforeCount ?? 0));

    await supabase.from('api_sync_logs').insert({
      task_name: 'sync-football',
      status: 'success',
      records_processed: rows.length,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

  return {
    success: true,
    task: 'sync-football',
    records_processed: uniqueMap.size,
    added,
    total: totalInDb,
    upstream_status: upstreamStatus,
  };
}

async function runSyncMovies(supabase: SupabaseClient | null, force = false): Promise<TaskResult> {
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
  // Upstream (movie-api.shacks.tech) real JSON endpoint is /search.
  // /dashboard, /movies, /latest, /series return the SPA HTML shell.
  // /search has no working pagination (offset/page ignored, ~430 cap),
  // so we harvest many keyword-seeded windows and dedupe by sha id.
  // NOTE: upstream WAF blocks IPs that burst-scrape; keep this sequential
  // with a small delay and rely mostly on the 24h throttle below.
  // Two-digit numbers 10-99 are the richest seeds (measured: ~430/window,
  // 100-300 fresh each). Single letters are ~useless except q/x/z.
  const numSeeds: string[] = [];
  for (let n = 10; n <= 99; n++) numSeeds.push(String(n));
  // Three-digit numbers also unlock fresh slices (measured 2026-12-12:
  // '100'/'150'/'200' each 190-250 titles unseen by the empty query).
  const num3Seeds: string[] = [];
  for (let n = 100; n <= 300; n += 10) num3Seeds.push(String(n));
  // Measured 2026-12-12 via the live proxy against the 16,549-row DB:
  // these common words unlock large unseen sha ranges (Revenge 175 new,
  // Moon 182, Sun 159, Season 2 120, IX 114...) once the classic seeds
  // are exhausted. Older/newer years and 325-1000 also measured positive.
  const measuredSeeds: string[] = [
    'II', 'IV', 'VI', 'IX', 'Season 2', 'Season 3',
    'New', 'First', 'Last', 'World', 'Life', 'Time', 'Day', 'Year',
    'Story', 'Tale', 'Legend', 'Power', 'Revenge', 'Return', 'Rise', 'Fall',
    'Shadow', 'Fire', 'Water', 'Sky', 'Star', 'Moon', 'Sun', 'River',
    'Island', 'Forest', 'Desert', 'Ocean', 'Land', 'Kingdom', 'Empire',
    'Throne', 'Crown', 'Iron', 'Gold', 'Silver', 'Black', 'White', 'Red', 'Blue',
    'America', 'American', 'English', 'Japan',
    'Vj Sam', 'Vj Kevin', 'Vj Ozzy', 'Vj Lino', 'Vj Smith', 'Vj Prince',
    '1000',
    '1900', '1905', '1910', '1915', '1920', '1925', '1930', '1935', '1940',
    '1945', '1950', '1955', '1960',
    '2028', '2029', '2030', '2031', '2032', '2033', '2034', '2035', '2036',
    '2037', '2038', '2039', '2040',
  ];
  for (let n = 325; n <= 1000; n += 25) measuredSeeds.push(String(n));
  // Second measured wave (2026-12-12, vs 23,484-row DB): 4-digit number
  // shards are the richest remaining unlock (5750 +170 new, 1250 +151,
  // 8250 +147...), plus episode markers and a few phrase fragments.
  // 117 of 155 probed terms yielded unseen titles.
  const shardSeeds: string[] = [];
  for (let n = 1250; n <= 9750; n += 250) shardSeeds.push(String(n));
  measuredSeeds.push(
    'S01', 'S02', 'S03', 'E01', 'Episode', 'Season 4', 'Season 5',
    'My Husband', 'The Last', 'The Good', 'The Legend', 'The World',
    'No ', 'Up ', 'Us ', 'We ', 'Go ', 'So ', 'Do ',
    '20', '25', '30', '31', '32', '33', '09', '02', '05',
    'movie', 'drama', ...shardSeeds,
  );
  const SEEDS = [
    '', 'q', 'x', 'z',
    '1965', '1970', '1975', '1980', '1985', '1990',
    '1995', '1998', '1999', '2000', '2005', '2010', '2015',
    '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026', '2027',
    'the', 'and', 'of', 'in', 'to', 'is', 'was', 'for', 'on', 'with',
    'One', 'Two', 'Three', 'Seven',
    'Season', 'Part', 'Chapter',
    'Man', 'Woman', 'Girl', 'Boy', 'King', 'Queen', 'War', 'Heart', 'Love',
    'Night', 'Death', 'Blood', 'Dark', 'City', 'Lost', 'Secret', 'Home',
    'Family', 'Journey', 'Mission', 'Escape', 'Battle', 'Army', 'Police',
    'Action', 'Horror', 'Romance', 'Thriller', 'Comedy', 'Crime',
    'Ghost', 'Magic', 'Dragon', 'Robot', 'Alien', 'Vampire', 'Zombie',
    'Witch', 'Warrior', 'Detective', 'Prince', 'Princess', 'Soldier',
    'Indian', 'Nigerian', 'Nollywood', 'Bollywood', 'Korean', 'Chinese',
    'Vj Junior', 'Vj Emmy', 'Vj Ice P', 'Vj Nelly', 'Vj Ulio', 'Vj Soul',
    'Vj Jingo', 'Vj Uncle', 'Vj Kriss', 'Vj Mosco', 'Vj Mark',
    ...numSeeds,
    ...num3Seeds,
    ...measuredSeeds,
  ];
  // Per-minute slice mode: cron-job.org hits /api/cron every minute, so
  // each (non-force) run processes the NEXT slice of seeds instead of
  // re-harvesting all seeds or skipping for 24h. 6 seeds/min; the seed
  // list GREW past 200 on 2026-12-12 (measured productive terms), so the
  // slice start advances by the stride coprime with the list length —
  // a plain 6/min step can orbit only a divisor subset of seeds forever.
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  let SLICE_STRIDE = 6;
  while (SLICE_STRIDE < SEEDS.length && gcd(SLICE_STRIDE, SEEDS.length) !== 1) SLICE_STRIDE++;
  const SLICE_SIZE = 6;
  let seedsToRun = SEEDS;
  if (!force) {
    const epochMinute = Math.floor(Date.now() / 60000);
    const sliceStart = (epochMinute * SLICE_STRIDE) % SEEDS.length;
    seedsToRun = Array.from({ length: SLICE_SIZE }, (_, i) => SEEDS[(sliceStart + i) % SEEDS.length]);
  }
  for (const q of seedsToRun) {
    try {
      const qs = new URLSearchParams();
      qs.set('q', q);
      qs.set('limit', '250');
      const r = await fetch(`${baseUrl}/search?${qs.toString()}`, { headers, signal: AbortSignal.timeout(12000) });
      upstreamStatus[q || '(empty)'] = String(r.status);
      if (!r.ok) continue;
      const rawText = await r.text();
      let json: any;
      try { json = JSON.parse(rawText); } catch { continue; }
      const items: RawUpstreamItem[] = [
        ...(Array.isArray(json) ? json : []),
        ...(json.items || []),
        ...(json.movies || []),
        ...(json.series || []).map((s: RawUpstreamItem) => ({ ...s, is_series: true })),
      ];
      for (const it of items) {
        if (isAdultContent(it)) continue;
        collected.push(it);
      }
      await new Promise(res => setTimeout(res, 150));
    } catch (e) {
      upstreamStatus[q || '(empty)'] = `ERR:${(e as Error)?.message || 'fetch_failed'}`;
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

    // Chunked upserts (seeded harvest can be ~8k rows; single payloads risk limits)
    const CHUNK = 500;
    for (let i = 0; i < rows.length; i += CHUNK) {
      await supabase.from('movies').upsert(rows.slice(i, i + CHUNK), { onConflict: 'external_movie_id', ignoreDuplicates: false });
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
    mode: force ? 'full' : 'slice',
    slice_stride: SLICE_STRIDE,
    seeds_run: seedsToRun,
    seeds_total: SEEDS.length,
    records_processed: uniqueMap.size,
    added,
    total: totalInDb,
    upstream_status: upstreamStatus,
  };
}

/**
 * Unified cron endpoint for 1-minute external scheduler pings (cron-job.org).
 * - Every 1 min: approve-payments, expire-subscriptions, approve-comments
 * - Every 15 min: check-api
 * - Every 24 hours: sync-movies (throttled via api_sync_logs)
 * Optional query params: ?task=<name> to run a single task, ?force=true to bypass throttling.
 */
function noopTask(name: string): TaskResult { return { success: true, task: name, skipped: true }; }
async function safeRun(name: string, fn: () => Promise<TaskResult>): Promise<TaskResult> {
  try { return await fn(); } catch { return { success: false, task: name, error: 'task crashed' }; }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!requireCronAuth(req, res)) return;

  const startedAt = new Date().toISOString();
  const supabase = getServiceSupabase();
  if (!supabase) {
    return res.status(500).json({
      success: false,
      message: 'Supabase service credentials are not configured.',
    });
  }

  const taskParam = typeof req.query.task === 'string' ? req.query.task : '';
  const force = req.query.force === 'true' || req.query.force === '1';

  if (taskParam) {
    let result: TaskResult;
    switch (taskParam) {
      case 'approve-payments':
        result = await safeRun('approve-payments', () => runApprovePayments(supabase));
        break;
      case 'expire-subscriptions':
        result = await safeRun('expire-subscriptions', () => runExpireSubscriptions(supabase));
        break;
      case 'approve-comments':
        result = await safeRun('approve-comments', () => runApproveComments(supabase));
        break;
      case 'check-api':
        result = await safeRun('check-api', () => runCheckApi());
        break;
      case 'sync-movies':
        result = await safeRun('sync-movies', () => runSyncMovies(supabase, force));
        break;
      case 'sync-football':
        result = await safeRun('sync-football', () => runSyncFootball(supabase));
        break;
      default:
        return res.status(400).json({ success: false, message: `Unknown task: ${taskParam}` });
    }
    return res.status(result.success ? 200 : 500).json({ ...result, started_at: startedAt, completed_at: new Date().toISOString() });
  }

  const minute = new Date().getUTCMinutes();
  const shouldCheckApi = force || minute % 15 === 0;

  const [payments, subscriptions, comments, apiHealth, football, movies] = await Promise.all([
    safeRun('approve-payments', () => runApprovePayments(supabase)),
    safeRun('expire-subscriptions', () => runExpireSubscriptions(supabase)),
    safeRun('approve-comments', () => runApproveComments(supabase)),
    shouldCheckApi
      ? safeRun('check-api', () => runCheckApi())
      : Promise.resolve<TaskResult>({ success: true, task: 'check-api', skipped: true }),
    safeRun('sync-football', () => runSyncFootball(supabase)),
    safeRun('sync-movies', () => runSyncMovies(supabase, force)),
  ]);

  const results = [payments, subscriptions, comments, apiHealth, football, movies];
  const allOk = results.every((r) => r.success);

  return res.status(allOk ? 200 : 207).json({
    success: allOk,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    results,
  });
}
