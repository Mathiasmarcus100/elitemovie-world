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
