import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { MarzPayClient } from '../_lib/marzpay';
import { requireCronAuth } from '../_lib/cron-auth';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!requireCronAuth(req, res)) return;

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
        // Plan is derived from the verified amount; activation is idempotent.
        const paidAmount = Number((nestedTx?.amount as number) || payment.amount);
        await MarzPayClient.activateSubscription(supabase, {
          userId: String(payment.user_id),
          reference: String(payment.provider_transaction_id),
          amount: paidAmount,
          currency: String(payment.currency || 'UGX'),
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
