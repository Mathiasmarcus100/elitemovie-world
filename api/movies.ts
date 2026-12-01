import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { q, search, genre, vj, type } = req.query;
  const searchTerm = String(q || search || '').trim();
  const baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movie-api.shacks.tech').replace(/\/+$/, '');
  const apiKey = process.env.MOVIE_API_KEY;

  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 EliteWatch/1.0',
  };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  // 1. Live upstream search/browse proxy
  try {
    const endpoint = searchTerm
      ? `${baseUrl}/search?q=${encodeURIComponent(searchTerm)}`
      : `${baseUrl}/movies`;

    const upstreamRes = await fetch(endpoint, {
      headers,
      signal: AbortSignal.timeout(5000),
    });

    if (upstreamRes.ok) {
      const data = await upstreamRes.json();
      const movies = Array.isArray(data)
        ? data
        : [
            ...(data.movies || []),
            ...(data.series || []).map((s: Record<string, unknown>) => ({ ...s, is_series: true })),
          ];

      return res.status(200).json({
        success: true,
        source: 'live_api',
        total: movies.length,
        data: movies,
      });
    }
  } catch {
    // Fall through to Supabase cache
  }

  // 2. Supabase cached_db fallback
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseKey) {
    const supabase = createClient(supabaseUrl, supabaseKey);
    let query = supabase.from('movies').select('*').order('created_at', { ascending: false }).limit(100);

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
