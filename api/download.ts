import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const rawUrl = String(req.query.url || '').trim();
  const rawName = String(req.query.filename || 'EliteWatch_Movie.mp4').trim();

  if (!rawUrl) {
    return res.status(400).json({ success: false, message: 'Missing download url' });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return res.status(400).json({ success: false, message: 'Invalid download protocol' });
    }
  } catch {
    return res.status(400).json({ success: false, message: 'Invalid download url' });
  }

  const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'EliteWatch_Movie.mp4';

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!upstream.ok || !upstream.body) {
      return res.status(upstream.status || 502).json({
        success: false,
        message: 'Unable to fetch video file for download.',
      });
    }

    const contentType = upstream.headers.get('content-type') || 'video/mp4';
    const contentLength = upstream.headers.get('content-length');

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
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
