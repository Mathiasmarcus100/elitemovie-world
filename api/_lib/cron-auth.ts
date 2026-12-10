import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Fail-closed cron authorization.
 * - Vercel Cron invokes carry `x-vercel-cron: 1` and are trusted.
 * - External schedulers (cron-job.org) must send `Authorization: Bearer <CRON_SECRET>`.
 * - If CRON_SECRET is not configured, external calls are rejected (no silent open endpoint).
 */
export function requireCronAuth(req: VercelRequest, res: VercelResponse): boolean {
  const isVercelCron = Boolean(req.headers['x-vercel-cron']);
  if (isVercelCron) return true;

  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    res.status(500).json({ success: false, message: 'CRON_SECRET is not configured.' });
    return false;
  }

  const authHeader = String(req.headers['authorization'] || '');
  if (authHeader !== `Bearer ${cronSecret}`) {
    res.status(401).json({ success: false, message: 'Unauthorized cron task execution' });
    return false;
  }
  return true;
}
