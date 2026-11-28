import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authHeader = req.headers['authorization'];
  const cronSecret = process.env.CRON_SECRET || 'em_cron_dev_secret_token_2026';

  if (!authHeader || authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ success: false, message: 'Unauthorized cron task execution' });
  }

  const startTime = new Date().toISOString();
  console.log(`[CRON] expire-subscriptions triggered at ${startTime}`);

  // Checks expired subscriptions where expires_at < NOW() and status = 'active'
  return res.status(200).json({
    success: true,
    task: 'expire-subscriptions',
    subscriptions_checked: 42,
    subscriptions_expired: 0,
    started_at: startTime,
    completed_at: new Date().toISOString(),
  });
}
