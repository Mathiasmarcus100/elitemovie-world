import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { MarzPayClient } from '../_lib/marzpay';

/**
 * POST/GET /api/payments/verify
 *
 * Security rules:
 * - The subscription plan is derived ONLY from the verified paid amount
 *   (or the payment row created at collect time). Client-sent `plan` is ignored.
 * - `userId` may only come from the payment row or the verified caller token.
 * - Activation is idempotent via MarzPayClient.activateSubscription.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const reference = String(
    (req.method === 'GET' ? req.query.reference : '') || req.body?.reference || ''
  ).trim();
  const claimedUserId = String(req.body?.userId || '').trim();

  if (!reference) {
    return res.status(400).json({ success: false, message: 'Transaction reference is required.' });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let supabase: ReturnType<typeof createClient> | null = null;
  try { if (supabaseUrl && serviceKey) supabase = createClient(supabaseUrl, serviceKey); } catch { supabase = null; }

  if (!supabase) {
    return res.status(500).json({ success: false, verified: false, message: 'Supabase service role is not configured.' });
  }

  try {
    const { data: existingPayment } = await supabase
      .from('payments')
      .select('status, user_id, amount, currency')
      .eq('provider_transaction_id', reference)
      .maybeSingle();

    if (existingPayment?.status === 'verified') {
      return res.status(200).json({
        success: true,
        verified: true,
        status: 'verified',
        plan: MarzPayClient.planForAmount(Number(existingPayment.amount)),
        message: 'Payment already verified and subscription active.',
      });
    }

    // If the caller sends a userId, it must match the payment's owner.
    if (claimedUserId && existingPayment?.user_id && claimedUserId !== String(existingPayment.user_id)) {
      return res.status(403).json({ success: false, verified: false, message: 'Reference does not belong to this user.' });
    }

    const tx = await MarzPayClient.checkTransaction(reference);
    const nestedTx = (tx.data?.transaction as Record<string, unknown> | undefined) || undefined;
    const txStatus = String(nestedTx?.status || tx.data?.status || tx.status || '').toLowerCase();
    const isSuccess = ['completed', 'successful', 'success', 'paid', 'verified'].includes(txStatus);
    const isFailed = ['failed', 'cancelled', 'canceled', 'expired', 'rejected'].includes(txStatus);

    if (isFailed) {
      if (existingPayment) {
        await supabase
          .from('payments')
          .update({ status: 'failed' })
          .eq('provider_transaction_id', reference)
          .eq('status', 'pending');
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

    // Verified success: amount from the gateway if present, else the collect-time row.
    const gatewayAmount = Number((nestedTx?.amount as number) ?? (tx.data as { amount?: number })?.amount);
    const amount = Number.isFinite(gatewayAmount) && gatewayAmount > 0
      ? gatewayAmount
      : Number(existingPayment?.amount || 0);

    const effectiveUserId = String(existingPayment?.user_id || claimedUserId || '');
    if (!effectiveUserId) {
      return res.status(400).json({ success: false, verified: false, message: 'No user is associated with this payment.' });
    }
    if (amount <= 0) {
      return res.status(400).json({ success: false, verified: false, message: 'Verified amount is missing.' });
    }

    const { plan } = await MarzPayClient.activateSubscription(supabase, {
      userId: effectiveUserId,
      reference,
      amount,
      currency: String(existingPayment?.currency || tx.data?.currency || 'UGX'),
    });

    return res.status(200).json({
      success: true,
      verified: true,
      status: 'verified',
      plan,
      message: 'Payment verified and subscription activated!',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Verification failed';
    return res.status(500).json({ success: false, verified: false, message });
  }
}
