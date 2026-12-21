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
    const upstream = await fetch(`${baseUrl}/api/channels`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        success: false,
        message: `Upstream channels API returned ${upstream.status}`,
        data: [],
      });
    }

    const raw = await upstream.json();
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : Array.isArray(raw?.channels) ? raw.channels : [];
    const enabledChannels = list.filter((ch: Record<string, unknown>) => ch && ch.enabled !== false);

    res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
    return res.status(200).json({
      success: true,
      total: enabledChannels.length,
      data: enabledChannels,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load TV channels';
    return res.status(502).json({ success: false, message, data: [] });
  }
}
