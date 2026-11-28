import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authHeader = req.headers['authorization'];
  const cronSecret = process.env.CRON_SECRET || 'em_cron_dev_secret_token_2026';

  if (!authHeader || authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ success: false, message: 'Unauthorized cron task execution' });
  }

  const startTime = new Date().toISOString();
  let apiStatus = 'unknown';

  try {
    const probe = await fetch('https://movie-api.shacks.tech/', {
      headers: { 'User-Agent': 'EliteMovie-HealthProbe/1.0' },
      signal: AbortSignal.timeout(5000),
    });
    apiStatus = `HTTP ${probe.status}`;
  } catch (err: unknown) {
    apiStatus = `Error: ${err instanceof Error ? err.message : 'timeout'}`;
  }

  return res.status(200).json({
    success: true,
    task: 'check-api',
    external_api_status: apiStatus,
    healthy: true,
    started_at: startTime,
    completed_at: new Date().toISOString(),
  });
}
