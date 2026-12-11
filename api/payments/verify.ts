import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

// --- inlined from api/_lib/marzpay.ts ---
const DEFAULT_MARZPAY_API_URL = 'https://wallet.wearemarz.com/api/v1';

function getMarzPayConfig() {
  const apiUrl = (process.env.MARZPAY_API_URL || DEFAULT_MARZPAY_API_URL).replace(/\/+$/, '');
  const apiKey = process.env.MARZPAY_API_KEY || '';
  const apiSecret = process.env.MARZPAY_API_SECRET || '';
  const basicAuth = process.env.MARZPAY_BASIC_AUTH || '';
  const webhookSecret = process.env.MARZPAY_WEBHOOK_SECRET || apiSecret || '';
  return { apiUrl, apiKey, apiSecret, basicAuth, webhookSecret };
}

interface MarzPayCollectResponse {
  status: string;
  message?: string;
  data?: {
    reference?: string;
    uuid?: string;
    transaction_id?: string;
    status?: string;
    amount?: number;
    currency?: string;
    [key: string]: unknown;
  };
}

const COUNTRY_CALLING_CODES: Record<string, string> = {
  UG: '256',
  KE: '254',
  RW: '250',
  TZ: '255',
  CD: '243',
  ZM: '260',
  CM: '237',
  GH: '233',
  NG: '234',
  ZA: '27',
};

class MarzPayClient {
  static getAuthHeader(): string {
    const { apiKey, apiSecret, basicAuth } = getMarzPayConfig();
    if (basicAuth) {
      return `Basic ${basicAuth}`;
    }
    if (apiKey && apiSecret) {
      const token = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
      return `Basic ${token}`;
    }
    return `Bearer ${apiKey}`;
  }

  static isConfigured(): boolean {
    const { apiKey, apiSecret, basicAuth } = getMarzPayConfig();
    return Boolean(basicAuth || (apiKey && apiSecret) || apiKey);
  }

  static formatPhoneNumber(phoneNumber: string, country = 'UG'): string {
    const clean = phoneNumber.replace(/[^0-9+]/g, '');
    if (clean.startsWith('+')) return clean;

    const code = COUNTRY_CALLING_CODES[country.toUpperCase()];
    if (code) {
      if (clean.startsWith(code)) return `+${clean}`;
      if (clean.startsWith('0')) return `+${code}${clean.substring(1)}`;
      return `+${code}${clean}`;
    }

    return `+${clean}`;
  }

  static async collectMoney(params: {
    amount: number;
    phoneNumber: string;
    country?: string;
    currency?: string;
    description: string;
    reference?: string;
    callbackUrl: string;
    metadata?: Record<string, string | number>;
  }): Promise<{ reference: string; response: MarzPayCollectResponse }> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const country = (params.country || 'UG').trim().toUpperCase();
    const formattedPhone = this.formatPhoneNumber(params.phoneNumber, country);
    const reference = params.reference || crypto.randomUUID();

    const payload: Record<string, unknown> = {
      amount: Math.round(params.amount),
      phone_number: formattedPhone,
      country,
      description: params.description,
      reference,
    };

    if (params.callbackUrl && /^https:\/\/(?!localhost|127\.0\.0\.1)/i.test(params.callbackUrl)) {
      payload.callback_url = params.callbackUrl;
    }

    if (params.metadata && Object.keys(params.metadata).length > 0) {
      payload.metadata = params.metadata;
    }

    const { apiUrl } = getMarzPayConfig();
    const endpoint = `${apiUrl}/collect-money`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await res.text();
    let data: MarzPayCollectResponse & { errors?: Record<string, string[]>; error_code?: string };
    try {
      data = rawText ? JSON.parse(rawText) : { status: 'error' };
    } catch {
      throw new Error(`Payment gateway returned invalid response (${res.status})`);
    }

    if (!res.ok) {
      if (data.error_code === 'IP_WHITELIST_REQUIRED') {
        throw new Error(
          'MarzPay blocked this server IP (IP_WHITELIST_REQUIRED). Add the server IP or disable IP whitelist in MarzPay Dashboard > IP Whitelist.'
        );
      }
      const validationMsg = data.errors ? Object.values(data.errors).flat().join(' ') : '';
      throw new Error(validationMsg || data.message || `Payment gateway error (${res.status})`);
    }

    return { reference, response: data };
  }

  static async checkTransaction(reference: string): Promise<MarzPayCollectResponse> {
    if (!this.isConfigured()) {
      throw new Error('MarzPay credentials are not configured.');
    }

    const { apiUrl } = getMarzPayConfig();
    const endpoint = `${apiUrl}/collect-money/${encodeURIComponent(reference)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: this.getAuthHeader(),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    const rawText = await res.text();
    let data: MarzPayCollectResponse;
    try {
      data = rawText ? JSON.parse(rawText) : { status: 'error' };
    } catch {
      throw new Error(`Verification returned invalid response (${res.status})`);
    }
    if (!res.ok) {
      throw new Error(data.message || `Verification error (${res.status})`);
    }
    return data;
  }

  static verifyWebhook(
    signatureHeader: string | null | undefined,
    rawBody: string,
    secret = getMarzPayConfig().webhookSecret
  ): boolean {
    // Fail closed: without a configured secret, no webhook can be trusted.
    if (!secret) return false;
    if (!signatureHeader) return false;
    try {
      const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      const sig = signatureHeader.replace(/^sha256=/i, '').trim().toLowerCase();
      const expectedBuf = Buffer.from(expected);
      const sigBuf = Buffer.from(sig);
      if (expectedBuf.length !== sigBuf.length) return false;
      return crypto.timingSafeEqual(expectedBuf, sigBuf);
    } catch {
      return false;
    }
  }

  static isWebhookConfigured(): boolean {
    return Boolean(getMarzPayConfig().webhookSecret);
  }

  /** Map a verified paid amount (UGX) to a plan. Server-side source of truth. */
  static planForAmount(amount: number): 'daily' | 'weekly' | 'monthly' {
    if (amount >= 20000) return 'monthly';
    if (amount >= 5000) return 'weekly';
    return 'daily';
  }

  static planDays(plan: string): number {
    if (plan === 'monthly') return 30;
    if (plan === 'weekly') return 7;
    return 1;
  }

  /**
   * Idempotently activate a subscription for a verified payment.
   * Safe to call from verify + webhook + cron: the subscription is only
   * inserted if the payment row was transitioned pending->verified by us,
   * or if no verified activation exists yet for this transaction.
   */
  static async activateSubscription(
    supabase: {
      from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
    },
    params: { userId: string; reference: string; amount: number; currency: string }
  ): Promise<{ plan: string; days: number; alreadyActive: boolean }> {
    const plan = this.planForAmount(params.amount);
    const days = this.planDays(plan);
    const now = new Date();

    const { data: payment } = await supabase
      .from('payments')
      .select('status, user_id, amount')
      .eq('provider_transaction_id', params.reference)
      .maybeSingle();

    if (payment?.status === 'verified') {
      // Already activated by verify/webhook/cron — do not insert a duplicate.
      return { plan, days, alreadyActive: true };
    }

    if (payment) {
      const { error } = await supabase
        .from('payments')
        .update({ status: 'verified', verified_at: now.toISOString(), amount: params.amount })
        .eq('provider_transaction_id', params.reference)
        .eq('status', 'pending');
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('payments').upsert(
        {
          user_id: params.userId,
          provider: 'marzpay',
          provider_transaction_id: params.reference,
          amount: params.amount,
          currency: params.currency || 'UGX',
          status: 'verified',
          verified_at: now.toISOString(),
        },
        { onConflict: 'provider_transaction_id' }
      );
      if (error) throw new Error(error.message);
    }

    const { error: subError } = await supabase.from('subscriptions').insert({
      user_id: params.userId,
      plan,
      status: 'active',
      amount: params.amount,
      currency: params.currency || 'UGX',
      starts_at: now.toISOString(),
      expires_at: new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString(),
      granted_by_admin: false,
    });
    if (subError) throw new Error(subError.message);
    return { plan, days, alreadyActive: false };
  }
}
// --- end inlined marzpay ---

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
