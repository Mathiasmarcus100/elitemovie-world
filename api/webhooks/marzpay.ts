import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { MarzPayClient } from '../_lib/marzpay';

export const config = {
  api: { bodyParser: false },
};

async function readRawBody(req: VercelRequest): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * POST /api/webhooks/marzpay
 * - Requires a valid HMAC signature over the RAW body (fail-closed).
 * - Plan is derived from the paid amount / payment row, never from metadata alone.
 * - Activation is idempotent (shared with verify + approve-payments cron).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const rawBody = await readRawBody(req);
  const sig = (req.headers['x-marzpay-signature'] || req.headers['x-signature']) as string | undefined;

  if (!MarzPayClient.isWebhookConfigured()) {
    return res.status(500).json({ success: false, message: 'Webhook secret is not configured.' });
  }
  if (!MarzPayClient.verifyWebhook(sig, rawBody)) {
    return res.status(401).json({ success: false, message: 'Invalid webhook signature' });
  }

  let payload: Record<string, unknown>;
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return res.status(400).json({ success: false, message: 'Invalid JSON body' });
  }

  const data = (payload.data as Record<string, unknown>) || payload;
  const reference = String(data.reference || data.transaction_id || data.uuid || '').trim();
  const status = String(data.status || payload.status || '').toLowerCase();
  const metadata = (data.metadata || payload.metadata || {}) as Record<string, string>;

  if (!reference) {
    return res.status(400).json({ success: false, message: 'Missing transaction reference' });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(200).json({ success: true, message: 'Webhook received (no DB configured)' });
  }

  let supabase: ReturnType<typeof createClient>;
  try { supabase = createClient(supabaseUrl, supabaseKey); } catch {
    return res.status(500).json({ success: false, message: 'DB client init failed' });
  }
  const isSuccess = ['completed', 'successful', 'success', 'paid', 'verified'].includes(status);

  if (isSuccess) {
    const { data: existingPayment } = await supabase
      .from('payments')
      .select('user_id, amount, currency, status')
      .eq('provider_transaction_id', reference)
      .maybeSingle();

    if (existingPayment?.status === 'verified') {
      return res.status(200).json({ success: true, status: 'verified', message: 'Already processed' });
    }

    const userId = String(existingPayment?.user_id || metadata.user_id || '');
    const gatewayAmount = Number(data.amount);
    const amount = Number.isFinite(gatewayAmount) && gatewayAmount > 0
      ? gatewayAmount
      : Number(existingPayment?.amount || 0);

    if (!userId || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Missing user or amount for verified payment.' });
    }

    await MarzPayClient.activateSubscription(supabase, {
      userId,
      reference,
      amount,
      currency: String(existingPayment?.currency || data.currency || 'UGX'),
    });
  } else if (['failed', 'cancelled', 'canceled', 'expired', 'rejected'].includes(status)) {
    await supabase
      .from('payments')
      .update({ status: 'failed' })
      .eq('provider_transaction_id', reference)
      .eq('status', 'pending');
  }

  return res.status(200).json({ success: true, status });
}
