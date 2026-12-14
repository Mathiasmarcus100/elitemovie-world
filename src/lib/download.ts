import { supabase, isSupabaseConfigured } from './supabase';

/** Build the authenticated same-origin download URL for a stream URL. */
export function buildDownloadHref(streamUrl: string, filename: string): string {
  return `/api/download?url=${encodeURIComponent(streamUrl)}&filename=${encodeURIComponent(filename)}&mode=redirect`;
}

export function sanitizeDownloadName(title: string): string {
  return `${title.replace(/[^a-z0-9]/gi, '_')}_EliteWatch.mp4`;
}

/** Convert an upstream /stream/<id> URL to the /download/<id> file URL. */
export function toDownloadUrl(streamUrl: string): string {
  return streamUrl.replace(/^(https?:\/\/[^/]+)\/stream\//i, '$1/download/');
}

/**
 * Start a movie download. Uses HEAD (via fetch method=HEAD) to confirm the
 * file is reachable, then hands the browser the same-origin authenticated
 * redirect URL so the browser downloads straight from upstream with resume
 * support instead of buffering the whole file as a blob in memory.
 *
 * The actual download fetch carries the Bearer token itself (a plain
 * <a> navigation cannot send Authorization headers, which is why downloads
 * used to fail with 401). The server 302-redirects to the allowlisted
 * upstream file, so the browser saves it natively from there.
 *
 * Throws an Error with a user-facing message on failure (e.g. login required).
 */
export async function startMovieDownload(streamUrl: string, title: string): Promise<string> {
  const safeName = sanitizeDownloadName(title);
  const targetUrl = toDownloadUrl(streamUrl);
  const href = buildDownloadHref(targetUrl, safeName);

  const getAuthHeaders = async (forceRefresh = false): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    if (isSupabaseConfigured()) {
      try {
        if (forceRefresh) {
          const { data: refreshed } = await supabase.auth.refreshSession();
          if (refreshed?.session?.access_token) {
            headers.Authorization = `Bearer ${refreshed.session.access_token}`;
            return headers;
          }
        }
        const { data } = await supabase.auth.getSession();
        let token = data?.session?.access_token;
        if (!token) {
          const { data: refreshed } = await supabase.auth.refreshSession();
          token = refreshed?.session?.access_token;
        }
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch { /* fall through without auth header */ }
    }
    return headers;
  };

  // FAST PREFLIGHT ONLY: HEAD confirms auth/access/reachability in ~1s,
  // then the browser downloads NATIVELY (start instantly, resume support,
  // OS download manager shows progress).
  const PREFLIGHT_TIMEOUT_MS = 12000;
  const preflightUrl = `/api/download?url=${encodeURIComponent(targetUrl)}&filename=${encodeURIComponent(safeName)}`;
  let headers = await getAuthHeaders(false);
  let headRes = await fetch(preflightUrl, {
    method: 'HEAD',
    headers,
    signal: AbortSignal.timeout(PREFLIGHT_TIMEOUT_MS),
  }).catch(() => null);

  if (headRes && headRes.status === 401 && isSupabaseConfigured()) {
    headers = await getAuthHeaders(true);
    if (headers.Authorization) {
      headRes = await fetch(preflightUrl, {
        method: 'HEAD',
        headers,
        signal: AbortSignal.timeout(PREFLIGHT_TIMEOUT_MS),
      }).catch(() => null);
    }
  }

  if (!headRes) throw new Error('Download failed — could not reach the download server. Check your connection and try again.');
  if (headRes.status === 401) throw new Error('Please log in first, then tap Download again.');
  if (headRes.status === 403) throw new Error('Download needs an active plan — get VIP or ask the admin for free access.');
  if (!headRes.ok) throw new Error('Download failed — the file could not be reached. Please try again.');

  // Native browser download: plain anchor to the redirect endpoint.
  // The HEAD preflight proved the session and returned a short-lived signed
  // ticket; the anchor presents it (anchors cannot send Authorization).
  const ticket = headRes.headers.get('x-download-ticket');
  const a = document.createElement('a');
  a.href = ticket ? `${href}&ticket=${encodeURIComponent(ticket)}` : href;
  a.download = safeName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return safeName;
}
