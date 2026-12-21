import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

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
  const { id } = req.query;

  if (!id || typeof id !== 'string') {
    return res.status(400).json({ success: false, message: 'Missing movie ID' });
  }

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
  if (apiUsername) {
    headers['X-Username'] = apiUsername;
  }

  // 1. Try live upstream endpoints
  for (const path of [`/movie/${encodeURIComponent(id)}`, `/search?q=${encodeURIComponent(id)}`]) {
    try {
      const upstreamRes = await fetch(`${baseUrl}${path}`, {
        headers,
        signal: AbortSignal.timeout(5000),
      });
      if (upstreamRes.ok) {
        const json = await upstreamRes.json();
        const item = json.movie || json.data || (Array.isArray(json.movies) ? json.movies.find((m: Record<string, unknown>) => String(m.id) === id) : null) || (json.id ? json : null);
        if (item && !isAdultContent(item)) {
          const rawUrl = String(item.playingurl || item.streamurl || item.stream_url || '');
          let normalized = item;
          if (rawUrl && /shacks\.tech/i.test(rawUrl)) {
            const shaMatch = rawUrl.match(/\/stream\/(sha-[^/?#]+)/i);
            normalized = {
              ...item,
              stream_url: shaMatch ? `${baseUrl}/stream/${shaMatch[1]}${apiKey ? `?apikey=${apiKey}` : ''}` : '',
            };
          } else if (rawUrl && !rawUrl.startsWith('http')) {
            normalized = {
              ...item,
              stream_url: `${baseUrl}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`,
            };
          }
          return res.status(200).json({ success: true, source: 'live_api', data: normalized });
        }
      }
    } catch {
      // try next
    }
  }

  // 2. Fallback to Supabase movies table
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (supabaseUrl && supabaseKey) {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data } = await supabase
      .from('movies')
      .select('*')
      .eq('external_movie_id', id)
      .maybeSingle();

    if (data && !isAdultContent(data)) {
      const rawUrl = String((data as Record<string, any>).stream_url || '');
      let normalized = data as Record<string, any>;
      if (/shacks\.tech/i.test(rawUrl)) {
        const shaMatch = rawUrl.match(/\/stream\/(sha-[^/?#]+)/i);
        normalized = {
          ...normalized,
          stream_url: shaMatch ? `${baseUrl}/stream/${shaMatch[1]}${apiKey ? `?apikey=${apiKey}` : ''}` : '',
        };
      }
      return res.status(200).json({ success: true, source: 'cached_db', data: normalized });
    }
  }

  return res.status(404).json({ success: false, message: 'Movie not found' });
}
