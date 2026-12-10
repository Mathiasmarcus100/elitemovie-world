import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireCronAuth } from '../_lib/cron-auth';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!requireCronAuth(req, res)) return;

  const startTime = new Date().toISOString();
  const baseUrl = (process.env.MOVIE_API_BASE_URL || 'https://movie-api.shacks.tech').replace(/\/+$/, '');
  let apiStatus = 'unknown';
  let healthy = false;

  try {
    const probe = await fetch(`${baseUrl}/`, {
      headers: { 'User-Agent': 'EliteMovie-HealthProbe/1.0' },
      signal: AbortSignal.timeout(5000),
    });
    apiStatus = `HTTP ${probe.status}`;
    healthy = probe.status < 500;
  } catch (err: unknown) {
    apiStatus = `Error: ${err instanceof Error ? err.message : 'timeout'}`;
    healthy = false;
  }

  return res.status(200).json({
    success: true,
    task: 'check-api',
    external_api_status: apiStatus,
    healthy,
    started_at: startTime,
    completed_at: new Date().toISOString(),
  });
}
