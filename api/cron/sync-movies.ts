import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

interface RawUpstreamItem {
  id?: number | string;
  series_code?: string;
  slug?: string;
  title?: string;
  vj?: string;
  category_id?: string;
  category_name?: string;
  duration?: string;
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authHeader = req.headers['authorization'];
  const isVercelCron = Boolean(req.headers['x-vercel-cron']);
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && !isVercelCron && authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ success: false, message: 'Unauthorized cron task execution' });
  }

  const startedAt = new Date().toISOString();
  const baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movie-api.shacks.tech').replace(/\/+$/, '');
  const apiKey = process.env.MOVIE_API_KEY;

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

  const headers: Record<string, string> = { 'User-Agent': 'Mozilla/5.0 EliteWatch/1.0' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const collected: RawUpstreamItem[] = [];

  for (const path of ['/movies', '/latest', '/series']) {
    try {
      const r = await fetch(`${baseUrl}${path}`, { headers, signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const json = await r.json();
        const items: RawUpstreamItem[] = [
          ...(Array.isArray(json) ? json : []),
          ...(json.movies || []),
          ...(json.latest || []),
          ...(json.series || []).map((s: RawUpstreamItem) => ({ ...s, is_series: true })),
        ];
        collected.push(...items);
      }
    } catch {
      // continue to next endpoint
    }
  }

  // Deduplicate by external id
  const uniqueMap = new Map<string, RawUpstreamItem>();
  for (const item of collected) {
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
      genre: (raw.category_id && CATEGORY_GENRE_MAP[String(raw.category_id)]) || ['Action'],
      vj_name: raw.vj || 'VJ Junior',
      stream_url: raw.playingurl || raw.streamurl || null,
      type: raw.is_series ? 'series' : 'movie',
      last_synced_at: new Date().toISOString(),
    }));

    // Additive upsert — never deletes existing movies
    await supabase.from('movies').upsert(rows, { onConflict: 'external_movie_id', ignoreDuplicates: false });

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

  return res.status(200).json({
    success: true,
    task: 'sync-movies',
    records_processed: uniqueMap.size,
    added,
    total: totalInDb,
    status: 'success',
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    message: `Catalog sync complete. Processed ${uniqueMap.size} items (${added} new added).`,
  });
}
