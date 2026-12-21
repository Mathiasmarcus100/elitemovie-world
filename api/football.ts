import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  let baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movapi.ugbigbrands.com').replace(/\/+$/, '');
  if (/(?:^|\/)adult(?:[/ ?#]|$)/i.test(baseUrl)) baseUrl = 'https://movapi.ugbigbrands.com';

  const apiKey = process.env.MOVIE_API_KEY;
  const apiUsername = process.env.MOVIE_API_USERNAME;

  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    Accept: 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['x-api-key'] = apiKey;
  }
  if (apiUsername) {
    headers['X-Username'] = apiUsername;
  }

  try {
    const upstream = await fetch(`${baseUrl}/api/football`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        success: false,
        message: `Upstream football API returned ${upstream.status}`,
        matches: [],
      });
    }

    const data = await upstream.json();
    const matches = Array.isArray(data?.matches) ? data.matches : [];

    res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
    return res.status(200).json({
      success: true,
      updatedAt: data?.updatedAt || new Date().toISOString(),
      total: typeof data?.total === 'number' ? data.total : matches.length,
      liveCount: typeof data?.liveCount === 'number' ? data.liveCount : matches.filter((m: Record<string, unknown>) => m.isLive).length,
      streamableLiveCount: typeof data?.streamableLiveCount === 'number' ? data.streamableLiveCount : 0,
      upcomingCount: typeof data?.upcomingCount === 'number' ? data.upcomingCount : 0,
      matches,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load football matches';
    return res.status(502).json({ success: false, message, matches: [] });
  }
}
