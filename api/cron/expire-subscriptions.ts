import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { requireCronAuth } from '../_lib/cron-auth';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!requireCronAuth(req, res)) return;

  const startTime = new Date().toISOString();
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      success: false,
      task: 'expire-subscriptions',
      message: 'Supabase service credentials are not configured.',
    });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const nowIso = new Date().toISOString();

  const { count: checkedCount } = await supabase
    .from('subscriptions')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'active');

  const { data: expiredRows, error } = await supabase
    .from('subscriptions')
    .update({ status: 'expired' })
    .eq('status', 'active')
    .lt('expires_at', nowIso)
    .select('id');

  if (error) {
    return res.status(500).json({
      success: false,
      task: 'expire-subscriptions',
      message: error.message,
      started_at: startTime,
      completed_at: new Date().toISOString(),
    });
  }

  const expiredCount = expiredRows?.length ?? 0;

  await supabase.from('api_sync_logs').insert({
    task_name: 'expire-subscriptions',
    status: 'success',
    records_processed: expiredCount,
    started_at: startTime,
    completed_at: new Date().toISOString(),
  });

  return res.status(200).json({
    success: true,
    task: 'expire-subscriptions',
    subscriptions_checked: checkedCount ?? 0,
    subscriptions_expired: expiredCount,
    started_at: startTime,
    completed_at: new Date().toISOString(),
  });
}
