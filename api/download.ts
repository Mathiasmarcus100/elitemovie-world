import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { createHmac, timingSafeEqual } from 'crypto';

const MAX_DOWNLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB hard cap
const FETCH_TIMEOUT_MS = 30000;

// Hosts whose files may be proxied for download. Extend via DOWNLOAD_ALLOWED_HOSTS (comma-separated).
const DEFAULT_ALLOWED_HOSTS = ['movapi.ugbigbrands.com', 'movie-api.shacks.tech'];

function allowedHosts(): string[] {
  const extra = (process.env.DOWNLOAD_ALLOWED_HOSTS || '')
    .split(',')
    .map(h => h.trim().toLowerCase())
    .filter(Boolean);
  const configuredHost: string[] = [];
  if (process.env.MOVIE_API_BASE_URL) {
    try {
      configuredHost.push(new URL(process.env.MOVIE_API_BASE_URL).hostname.toLowerCase());
    } catch { /* ignore invalid env URL */ }
  }
  return Array.from(new Set([...DEFAULT_ALLOWED_HOSTS, ...configuredHost, ...extra]));
}

function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return allowedHosts().some(allowed => host === allowed || host.endsWith(`.${allowed}`));
}

// ---- Short-lived signed download tickets ------------------------------------
// The client proves its Supabase session via the Authorization header on a
// HEAD preflight; the server then issues an HMAC ticket bound to that user +
// file, valid 10 minutes. The browser's native download (plain anchor, no
// headers possible) presents the ticket instead. Tickets cannot be forged
// without the server secret and expire quickly.
const TICKET_TTL_MS = 10 * 60 * 1000;

function ticketSecret(): string {
  const secret = process.env.DOWNLOAD_TICKET_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.CRON_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Download ticket secret is not configured');
  }
  return 'elitemovie-download-ticket-secret-dev';
}

function signTicket(payloadB64: string): string {
  return createHmac('sha256', ticketSecret()).update(payloadB64).digest('base64url');
}

function mintTicket(uid: string, url: string, filename: string): string {
  const payload = { uid, url, filename, exp: Date.now() + TICKET_TTL_MS };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${payloadB64}.${signTicket(payloadB64)}`;
}

function verifyTicket(ticket: string): { uid: string; url: string; filename: string } | null {
  try {
    const [payloadB64, sig] = ticket.split('.');
    if (!payloadB64 || !sig) return null;
    const expected = signTicket(payloadB64);
    const a = Buffer.from(sig); const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    if (!payload.uid || !payload.url) return null;
    return { uid: String(payload.uid), url: String(payload.url), filename: String(payload.filename || '') };
  } catch { return null; }
}

/**
 * GET /api/download?url=&filename=
 * Authenticated, allowlisted proxy — prevents open-proxy/SSRF abuse of Vercel bandwidth.
 */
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const isHead = req.method === 'HEAD';
  if (req.method !== 'GET' && !isHead) {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !(supabaseServiceKey || supabaseAnonKey)) {
    return res.status(401).json({ success: false, message: 'Login required to download.' });
  }
  const service = supabaseServiceKey
    ? createClient(supabaseUrl, supabaseServiceKey)
    : createClient(supabaseUrl, supabaseAnonKey as string);

  // Auth path A: Authorization header (client HEAD preflight / fetch).
  // Auth path B: signed ticket query param (browser native download anchor).
  const authHeader = String(req.headers.authorization || '');
  const cookieToken = String((req.headers.cookie || '').match(/(?:^|;\s*)sb-[^=]+-auth-token=([^;]+)/)?.[1] || '');
  const token = authHeader.replace(/^Bearer\s+/i, '').trim() || decodeURIComponent(cookieToken);
  const ticketParam = String(req.query.ticket || '');

  let uid: string | null = null;
  let ticketBoundUrl = '';
  let ticketBoundName = '';
  if (token) {
    const { data: callerData, error: callerError } = await service.auth.getUser(token);
    if (callerError || !callerData?.user) {
      return res.status(401).json({ success: false, message: 'Invalid or expired session.' });
    }
    uid = callerData.user.id;
  } else if (ticketParam) {
    const verified = verifyTicket(ticketParam);
    if (!verified) {
      return res.status(401).json({ success: false, message: 'Download pass expired. Tap Download again.' });
    }
    uid = verified.uid;
    ticketBoundUrl = verified.url;
    ticketBoundName = verified.filename;
  } else {
    return res.status(401).json({ success: false, message: 'Login required to download.' });
  }
  const [{ data: profile }, { data: activeSub }, { data: freePlanSetting }] = await Promise.all([
    service.from('profiles').select('role, free_access').eq('id', uid).maybeSingle(),
    service
      .from('subscriptions')
      .select('id, expires_at, amount')
      .eq('user_id', uid)
      .eq('status', 'active')
      .gt('amount', 0)
      .gt('expires_at', new Date().toISOString())
      .limit(1)
      .maybeSingle(),
    service
      .from('site_settings')
      .select('setting_value')
      .eq('setting_key', 'free_plan_enabled')
      .maybeSingle(),
  ]);
  // Free access is GLOBAL only (Admin Settings → Global Free Plan).
  // Legacy per-user free grants (free_access flag / amount=0 subs created
  // by the retired Grant button) no longer confer access.
  const globalFreeEnabled = freePlanSetting?.setting_value === true;
  const allowed =
    profile?.role === 'admin' ||
    globalFreeEnabled ||
    !!activeSub;
  // Mock/local users (no profiles row, no Supabase uid match) are denied too:
  // only a real signed-in account with access may download.
  if (!allowed) {
    return res.status(403).json({ success: false, message: 'Download needs an active plan — get VIP or ask the admin for free access.' });
  }

  // Ticket-authenticated requests must match what the ticket was minted for.
  const rawUrl = (ticketBoundUrl || String(req.query.url || '')).trim();
  const rawName = (ticketBoundName || String(req.query.filename || 'EliteWatch_Movie.mp4')).trim();

  if (!rawUrl) {
    return res.status(400).json({ success: false, message: 'Missing download url' });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return res.status(400).json({ success: false, message: 'Invalid download protocol' });
    }
  } catch {
    return res.status(400).json({ success: false, message: 'Invalid download url' });
  }

  if (!isAllowedHost(parsed.hostname) || isAdultUpstreamUrl(parsed)) {
    return res.status(403).json({ success: false, message: 'Download host is not allowed.' });
  }

  // Frontend hands us /stream/<id> URLs; the downloadable file lives at
  // /download/<id> on the upstream.
  if (/\/stream\//i.test(parsed.pathname)) {
    parsed.pathname = parsed.pathname.replace(/\/stream\//i, '/download/');
  }

  const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'EliteWatch_Movie.mp4';
  const redirectMode = String(req.query.mode || '').toLowerCase() === 'redirect';
  const incomingRange = String(req.headers.range || '');

  try {
    const upstreamHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept': 'video/mp4,video/*,*/*;q=0.8',
      'Referer': `${parsed.protocol}//${parsed.hostname}/`,
    };
    if (incomingRange) upstreamHeaders['Range'] = incomingRange;

    const upstream = await fetch(parsed.toString(), {
      method: isHead || redirectMode ? 'HEAD' : 'GET',
      headers: upstreamHeaders,
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    // Re-check allowlist after redirects.
    if (!isAllowedHost(new URL(upstream.url).hostname) || isAdultUpstreamUrl(upstream.url)) {
      return res.status(403).json({ success: false, message: 'Download host is not allowed.' });
    }

    if (!upstream.ok || (!isHead && !redirectMode && !upstream.body)) {
      return res.status(upstream.status || 502).json({
        success: false,
        message: 'Unable to fetch video file for download.',
      });
    }

    const contentType = upstream.headers.get('content-type') || 'video/mp4';
    const contentLength = upstream.headers.get('content-length');
    const finalUrl = upstream.url || parsed.toString();

    // Redirect mode: send the browser straight to the (allowlisted) upstream
    // file so large movies download natively with resume support instead of
    // being buffered through this function / a browser blob.
    if (redirectMode) {
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Location', finalUrl);
      return res.status(302).end();
    }

    // HEAD: headers only (client preflight). Also mint the download ticket
    // so the subsequent native browser download can authenticate.
    if (isHead) {
      res.setHeader('X-Download-Ticket', mintTicket(uid, rawUrl, safeFilename));
      res.setHeader('Access-Control-Expose-Headers', 'X-Download-Ticket');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      return res.status(200).end();
    }

    // Pass through Range support for resumable proxy downloads.
    const cr = upstream.headers.get('content-range');
    if (cr) res.setHeader('Content-Range', cr);
    const ar = upstream.headers.get('accept-ranges');
    if (ar) res.setHeader('Accept-Ranges', ar);
    if (contentLength && Number(contentLength) > MAX_DOWNLOAD_BYTES) {
      return res.status(413).json({ success: false, message: 'File is too large to download through the app.' });
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (upstream.status === 206) res.status(206);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    if (!upstream.body) {
      return res.status(502).json({ success: false, message: 'Unable to fetch video file for download.' });
    }
    const reader = upstream.body.getReader();
    let streamed = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        streamed += value.byteLength;
        if (streamed > MAX_DOWNLOAD_BYTES) {
          res.destroy();
          return;
        }
        res.write(Buffer.from(value));
      }
    }
    res.end();
  } catch {
    if (!res.headersSent) {
      return res.status(502).json({ success: false, message: 'Download failed. Please try again.' });
    }
    res.end();
  }
}
