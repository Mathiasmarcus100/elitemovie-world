import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

const MAX_DOWNLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB hard cap
const FETCH_TIMEOUT_MS = 30000;

// Hosts whose files may be proxied for download. Extend via DOWNLOAD_ALLOWED_HOSTS (comma-separated).
const DEFAULT_ALLOWED_HOSTS = ['movie-api.shacks.tech'];

function allowedHosts(): string[] {
  const extra = (process.env.DOWNLOAD_ALLOWED_HOSTS || '')
    .split(',')
    .map(h => h.trim().toLowerCase())
    .filter(Boolean);
  return [...DEFAULT_ALLOWED_HOSTS, ...extra];
}

function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return allowedHosts().some(allowed => host === allowed || host.endsWith(`.${allowed}`));
}

/**
 * GET /api/download?url=&filename=
 * Authenticated, allowlisted proxy — prevents open-proxy/SSRF abuse of Vercel bandwidth.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  // Require a valid Supabase session (same pattern as GET /api/users).
  const authHeader = String(req.headers.authorization || '');
  const cookieToken = String((req.headers.cookie || '').match(/(?:^|;\s*)sb-[^=]+-auth-token=([^;]+)/)?.[1] || '');
  const token = authHeader.replace(/^Bearer\s+/i, '').trim() || decodeURIComponent(cookieToken);
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;

  if (!token || !supabaseUrl || !(supabaseServiceKey || supabaseAnonKey)) {
    return res.status(401).json({ success: false, message: 'Login required to download.' });
  }
  const authClient = createClient(supabaseUrl, supabaseServiceKey || supabaseAnonKey as string);
  const { data: callerData, error: callerError } = await authClient.auth.getUser(token);
  if (callerError || !callerData?.user) {
    return res.status(401).json({ success: false, message: 'Invalid or expired session.' });
  }

  const rawUrl = String(req.query.url || '').trim();
  const rawName = String(req.query.filename || 'EliteWatch_Movie.mp4').trim();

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

  if (!isAllowedHost(parsed.hostname)) {
    return res.status(403).json({ success: false, message: 'Download host is not allowed.' });
  }

  const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'EliteWatch_Movie.mp4';

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    // Re-check allowlist after redirects.
    if (!isAllowedHost(new URL(upstream.url).hostname)) {
      return res.status(403).json({ success: false, message: 'Download host is not allowed.' });
    }

    if (!upstream.ok || !upstream.body) {
      return res.status(upstream.status || 502).json({
        success: false,
        message: 'Unable to fetch video file for download.',
      });
    }

    const contentType = upstream.headers.get('content-type') || 'video/mp4';
    const contentLength = upstream.headers.get('content-length');
    if (contentLength && Number(contentLength) > MAX_DOWNLOAD_BYTES) {
      return res.status(413).json({ success: false, message: 'File is too large to download through the app.' });
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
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
