import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { MarzPayClient } from '../_lib/marzpay';

const PLAN_DAYS: Record<string, { amount: number; days: number }> = {
  daily: { amount: 1000, days: 1 },
  weekly: { amount: 7000, days: 7 },
  monthly: { amount: 30000, days: 30 },
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const reference = String((req.method === 'GET' ? req.query.reference : req.body?.reference) || '').trim();
  const userId = String(req.body?.userId || '').trim();
  const plan = String(req.body?.plan || 'daily').trim();

  if (!reference) {
    return res.status(400).json({ success: false, message: 'Transaction reference is required.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

  try {
    let existingPayment: { status?: string; user_id?: string; amount?: number } | null = null;
    // Check if already verified in Supabase
    if (supabase) {
      const { data: existing } = await supabase
        .from('payments')
        .select('*')
        .eq('provider_transaction_id', reference)
        .maybeSingle();

      existingPayment = existing;
      if (existing?.status === 'verified') {
        return res.status(200).json({
          success: true,
          verified: true,
          status: 'verified',
          message: 'Payment already verified and subscription active.',
        });
      }
    }

    const tx = await MarzPayClient.checkTransaction(reference);
    const nestedTx = (tx.data?.transaction as Record<string, unknown> | undefined) || undefined;
    const txStatus = String(nestedTx?.status || tx.data?.status || tx.status || '').toLowerCase();
    const isSuccess = ['completed', 'successful', 'success', 'paid', 'verified'].includes(txStatus);
    const isFailed = ['failed', 'cancelled', 'canceled', 'expired', 'rejected'].includes(txStatus);

    if (isFailed) {
      if (supabase && existingPayment) {
        await supabase
          .from('payments')
          .update({ status: 'failed' })
          .eq('provider_transaction_id', reference);
      }
      return res.status(200).json({
        success: true,
        verified: false,
        status: txStatus,
        message: `Transaction ${txStatus}. Please try again.`,
      });
    }

    if (!isSuccess) {
      return res.status(200).json({
        success: true,
        verified: false,
        status: txStatus || 'pending',
        message: `Transaction status: ${txStatus || 'pending'}`,
      });
    }

    const planInfo = PLAN_DAYS[plan] || PLAN_DAYS.daily;
    const effectiveUserId = userId || existingPayment?.user_id || '';
    const effectiveAmount = existingPayment?.amount ?? planInfo.amount;

    if (supabase && effectiveUserId) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + planInfo.days * 24 * 60 * 60 * 1000);

      await supabase
        .from('payments')
        .upsert(
          {
            user_id: effectiveUserId,
            provider: 'marzpay',
            provider_transaction_id: reference,
            amount: effectiveAmount,
            currency: 'UGX',
            status: 'verified',
            verified_at: now.toISOString(),
          },
          { onConflict: 'provider_transaction_id' }
        );

      await supabase.from('subscriptions').insert({
        user_id: effectiveUserId,
        plan,
        status: 'active',
        amount: effectiveAmount,
        currency: 'UGX',
        starts_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        granted_by_admin: false,
      });
    }

    return res.status(200).json({
      success: true,
      verified: true,
      status: 'verified',
      message: 'Payment verified and subscription activated!',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Verification failed';
    return res.status(500).json({ success: false, verified: false, message });
  }
}
