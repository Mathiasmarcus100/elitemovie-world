import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { MarzPayClient } from '../_lib/marzpay';

const PLAN_DAYS: Record<string, { amount: number; days: number }> = {
  daily: { amount: 1000, days: 1 },
  weekly: { amount: 7000, days: 7 },
  monthly: { amount: 30000, days: 30 },
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  const sig = (req.headers['x-marzpay-signature'] || req.headers['x-signature']) as string | undefined;

  if (sig && !MarzPayClient.verifyWebhook(sig, rawBody)) {
    return res.status(401).json({ success: false, message: 'Invalid webhook signature' });
  }

  const payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  const data = payload.data || payload;
  const reference = String(data.reference || data.transaction_id || data.uuid || '').trim();
  const status = String(data.status || payload.status || '').toLowerCase();
  const metadata = (data.metadata || payload.metadata || {}) as Record<string, string>;

  if (!reference) {
    return res.status(400).json({ success: false, message: 'Missing transaction reference' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(200).json({ success: true, message: 'Webhook received (no DB configured)' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const isSuccess = ['completed', 'successful', 'success', 'paid', 'verified'].includes(status);

  if (isSuccess) {
    const now = new Date();
    const { data: existingPayment } = await supabase
      .from('payments')
      .select('user_id, amount, status')
      .eq('provider_transaction_id', reference)
      .maybeSingle();

    if (existingPayment?.status === 'verified') {
      return res.status(200).json({ success: true, status: 'verified', message: 'Already processed' });
    }

    const userId = metadata.user_id || existingPayment?.user_id;
    const plan = metadata.plan || (existingPayment?.amount === 30000 ? 'monthly' : existingPayment?.amount === 7000 ? 'weekly' : 'daily');
    const planInfo = PLAN_DAYS[plan] || PLAN_DAYS.daily;
    const effectiveAmount = existingPayment?.amount ?? planInfo.amount;

    await supabase
      .from('payments')
      .update({ status: 'verified', verified_at: now.toISOString() })
      .eq('provider_transaction_id', reference);

    if (userId) {
      const expiresAt = new Date(now.getTime() + planInfo.days * 24 * 60 * 60 * 1000);
      await supabase.from('subscriptions').insert({
        user_id: userId,
        plan,
        status: 'active',
        amount: effectiveAmount,
        currency: 'UGX',
        starts_at: now.toISOString(),
        expires_at: expiresAt.toISOString(),
        granted_by_admin: false,
      });
    }
  } else if (['failed', 'cancelled', 'canceled', 'expired'].includes(status)) {
    await supabase
      .from('payments')
      .update({ status: 'failed' })
      .eq('provider_transaction_id', reference);
  }

  return res.status(200).json({ success: true, status });
}
