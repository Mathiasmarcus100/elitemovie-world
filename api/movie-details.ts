import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const { id } = req.query;

  if (!id || typeof id !== 'string') {
    return res.status(400).json({ success: false, message: 'Missing movie ID' });
  }

  const baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movie-api.shacks.tech').replace(/\/+$/, '');
  const apiKey = process.env.MOVIE_API_KEY;
  const headers: Record<string, string> = { 'User-Agent': 'Mozilla/5.0 EliteWatch/1.0' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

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
        if (item) {
          return res.status(200).json({ success: true, source: 'live_api', data: item });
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

    if (data) {
      return res.status(200).json({ success: true, source: 'cached_db', data });
    }
  }

  return res.status(404).json({ success: false, message: 'Movie not found' });
}
