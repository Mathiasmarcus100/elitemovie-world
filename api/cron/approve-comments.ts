import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const authHeader = req.headers['authorization'];
  const isVercelCron = Boolean(req.headers['x-vercel-cron']);
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && !isVercelCron && authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ success: false, message: 'Unauthorized cron task execution' });
  }

  const startedAt = new Date().toISOString();
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      success: false,
      task: 'approve-comments',
      message: 'Supabase service credentials are not configured.',
    });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const now = new Date().toISOString();

  const { data: approvedRows, error } = await supabase
    .from('comments')
    .update({ status: 'approved', approved_at: now })
    .eq('status', 'pending')
    .select('id');

  if (error) {
    await supabase.from('api_sync_logs').insert({
      task_name: 'approve-comments',
      status: 'failed',
      records_processed: 0,
      error_message: error.message,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });

    return res.status(500).json({
      success: false,
      task: 'approve-comments',
      message: error.message,
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

  const approvedCount = approvedRows?.length ?? 0;

  await supabase.from('api_sync_logs').insert({
    task_name: 'approve-comments',
    status: 'success',
    records_processed: approvedCount,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
  });

  return res.status(200).json({
    success: true,
    task: 'approve-comments',
    comments_approved: approvedCount,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    message: `Auto-approved ${approvedCount} pending comment(s).`,
  });
}
