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
 * Throws an Error with a user-facing message on failure (e.g. login required).
 */
export async function startMovieDownload(streamUrl: string, title: string): Promise<string> {
  const safeName = sanitizeDownloadName(title);
  const targetUrl = toDownloadUrl(streamUrl);
  const href = buildDownloadHref(targetUrl, safeName);

  const headers: Record<string, string> = {};
  if (isSupabaseConfigured()) {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch { /* fall through without auth header */ }
  }

  // Confirm reachability + auth before navigating. HEAD keeps this cheap.
  const check = await fetch(href, { method: 'HEAD', headers }).catch(() => null);
  if (!check) throw new Error('Download failed — could not reach the download server. Check your connection and try again.');
  if (check.status === 401) throw new Error('Please log in first, then tap Download again.');
  if (check.status === 403) throw new Error('Download is not available for this title right now.');
  if (!check.ok && check.status !== 405) throw new Error('Download failed — the file could not be reached. Please try again.');

  // Open the (redirect mode) proxy URL in a new tab. The browser follows the
  // redirect to the upstream file and downloads it natively (with Range/resume).
  const a = document.createElement('a');
  a.href = href;
  a.download = safeName;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return safeName;
}
