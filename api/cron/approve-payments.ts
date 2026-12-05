import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { MarzPayClient } from '../_lib/marzpay';

const PLAN_DAYS: Record<string, number> = {
  daily: 1,
  weekly: 7,
  monthly: 30,
};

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
      task: 'approve-payments',
      message: 'Supabase service credentials are not configured.',
    });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const { data: pendingPayments, error } = await supabase
    .from('payments')
    .select('id, user_id, provider_transaction_id, amount, currency')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return res.status(500).json({ success: false, task: 'approve-payments', message: error.message });
  }

  let approved = 0;
  let failed = 0;

  for (const payment of pendingPayments || []) {
    try {
      const tx = await MarzPayClient.checkTransaction(payment.provider_transaction_id);
      const nestedTx = (tx.data?.transaction as Record<string, unknown> | undefined) || undefined;
      const txStatus = String(nestedTx?.status || tx.data?.status || tx.status || '').toLowerCase();

      if (['completed', 'successful', 'success', 'paid', 'verified'].includes(txStatus)) {
        const now = new Date();
        await supabase
          .from('payments')
          .update({ status: 'verified', verified_at: now.toISOString() })
          .eq('id', payment.id);

        const plan = Number(payment.amount) >= 20000 ? 'monthly' : Number(payment.amount) >= 5000 ? 'weekly' : 'daily';
        const days = PLAN_DAYS[plan] || 1;
        await supabase.from('subscriptions').insert({
          user_id: payment.user_id,
          plan,
          status: 'active',
          amount: payment.amount,
          currency: payment.currency || 'UGX',
          starts_at: now.toISOString(),
          expires_at: new Date(now.getTime() + days * 24 * 3600 * 1000).toISOString(),
          granted_by_admin: false,
        });
        approved++;
      } else if (['failed', 'cancelled', 'canceled', 'expired'].includes(txStatus)) {
        await supabase.from('payments').update({ status: 'failed' }).eq('id', payment.id);
        failed++;
      }
    } catch {
      // skip transient errors for individual transactions
    }
  }

  await supabase.from('api_sync_logs').insert({
    task_name: 'approve-payments',
    status: 'success',
    records_processed: approved + failed,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
  });

  return res.status(200).json({
    success: true,
    task: 'approve-payments',
    checked: (pendingPayments || []).length,
    approved,
    failed,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
  });
}
