import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { q, search, genre, vj, type, limit } = req.query;
  const searchTerm = String(q || search || '').trim();
  const baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movie-api.shacks.tech').replace(/\/+$/, '');
  const apiKey = process.env.MOVIE_API_KEY;

  const headers: Record<string, string> = {
    // upstream 403s generic UA; use the browser-like UA the site itself uses
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    'Accept': 'application/json',
  };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  // Upstream real endpoint is /search (JSON). /movies returns the SPA HTML shell.
  // ?type=movie|series narrows server-side; limit is capped at 250 upstream.
  // offset/page are ignored upstream, so we only forward q/type/limit.
  const askedLimit = Number(limit);
  const upstreamLimit = Number.isFinite(askedLimit) && askedLimit > 0 ? Math.min(250, askedLimit) : 250;
  const typeParam = typeof type === 'string' && (type === 'movie' || type === 'series') ? type : '';

  const qs = new URLSearchParams();
  qs.set('q', searchTerm);
  if (typeParam) qs.set('type', typeParam);
  qs.set('limit', String(upstreamLimit));

  // 1. Live upstream search/browse proxy
  try {
    const upstreamRes = await fetch(`${baseUrl}/search?${qs.toString()}`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (upstreamRes.ok) {
      const data = await upstreamRes.json();
      // /search returns { items, movies, series } — items is the union.
      let movies: Array<Record<string, unknown>> = Array.isArray(data)
        ? data
        : Array.isArray(data.items) && data.items.length > 0
          ? data.items
          : [
              ...(data.movies || []),
              ...(data.series || []).map((s: Record<string, unknown>) => ({ ...s, is_series: true })),
            ];

      // dedupe by sha id
      const seen = new Set<string>();
      movies = movies.filter(m => {
        const id = String((m as any).id || '');
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });

      if (movies.length > 0) {
        return res.status(200).json({
          success: true,
          source: 'live_api',
          total: typeof data.total === 'number' ? data.total : movies.length,
          data: movies,
        });
      }
    }
  } catch {
    // Fall through to Supabase cache
  }

  // 2. Supabase cached_db fallback
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseKey) {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const cacheLimit = Number.isFinite(askedLimit) && askedLimit > 0 ? Math.min(1000, askedLimit) : 1000;
    let query = supabase.from('movies').select('*').order('created_at', { ascending: false }).limit(cacheLimit);

    if (searchTerm) {
      query = query.ilike('title', `%${searchTerm}%`);
    }
    if (genre && typeof genre === 'string' && genre !== 'All') {
      query = query.contains('genre', [genre]);
    }
    if (vj && typeof vj === 'string' && vj !== 'All VJs') {
      query = query.ilike('vj_name', `%${vj.replace(/^vj\s+/i, '')}%`);
    }
    if (type && typeof type === 'string' && type !== 'all') {
      query = query.eq('type', type);
    }

    const { data } = await query;
    if (data && data.length > 0) {
      return res.status(200).json({
        success: true,
        source: 'cached_db',
        total: data.length,
        data,
      });
    }
  }

  return res.status(200).json({
    success: true,
    source: 'cached_db',
    total: 0,
    data: [],
  });
}
