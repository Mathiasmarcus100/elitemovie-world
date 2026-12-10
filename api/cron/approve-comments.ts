import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { requireCronAuth } from '../_lib/cron-auth';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!requireCronAuth(req, res)) return;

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

  // Auto-approval is opt-in: only when AUTO_APPROVE_COMMENTS=true. Otherwise
  // comments stay pending for manual moderation in the Admin panel.
  if (process.env.AUTO_APPROVE_COMMENTS !== 'true') {
    return res.status(200).json({
      success: true,
      task: 'approve-comments',
      comments_approved: 0,
      message: 'Auto-approval disabled (set AUTO_APPROVE_COMMENTS=true to enable).',
      started_at: startedAt,
      completed_at: new Date().toISOString(),
    });
  }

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
