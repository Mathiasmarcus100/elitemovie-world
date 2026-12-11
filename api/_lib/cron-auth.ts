import type { VercelRequest, VercelResponse } from '@vercel/node';
import { timingSafeEqual } from 'crypto';

/**
 * Fail-closed cron authorization for external schedulers (e.g. cron-job.org).
 * Requires `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`.
 */
export function requireCronAuth(req: VercelRequest, res: VercelResponse): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    res.status(500).json({ success: false, message: 'CRON_SECRET is not configured.' });
    return false;
  }

  const authHeader = String(req.headers['authorization'] || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const headerToken = String(req.headers['x-cron-secret'] || '');
  const provided = bearerToken || headerToken;

  let valid = false;
  try {
    const expectedBuf = Buffer.from(cronSecret, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    valid =
      providedBuf.length === expectedBuf.length &&
      timingSafeEqual(providedBuf, expectedBuf);
  } catch {
    valid = false;
  }

  if (!valid) {
    res.status(401).json({ success: false, message: 'Unauthorized cron task execution' });
    return false;
  }
  return true;
}
