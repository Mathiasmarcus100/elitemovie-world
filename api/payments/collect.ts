import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

// --- inlined from api/_lib/marzpay.ts (Vercel _lib imports crash at load) ---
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

const PLAN_CONFIG: Record<string, { amount: number; days: number; label: string }> = {
  daily: { amount: 1000, days: 1, label: 'Daily VIP' },
  weekly: { amount: 7000, days: 7, label: 'Weekly VIP' },
  monthly: { amount: 30000, days: 30, label: 'Monthly VIP' },
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const { userId, plan, phoneNumber, country = 'UG', currency = 'UGX' } = req.body || {};
  const planCfg = PLAN_CONFIG[String(plan)];
  const normalizedCountry = String(country || 'UG').trim().toUpperCase();
  const normalizedCurrency = String(currency || 'UGX').trim().toUpperCase();

  if (!userId || !planCfg || !phoneNumber) {
    return res.status(400).json({
      success: false,
      message: 'userId, valid plan (daily, weekly, monthly), and phoneNumber are required.',
    });
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let supabase: ReturnType<typeof createClient> | null = null;
  try { if (supabaseUrl && supabaseKey) supabase = createClient(supabaseUrl, supabaseKey); } catch { supabase = null; }

  // Require a valid caller session and bind the payment to that user.
  // This prevents prompt-spamming strangers or creating rows for other users.
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!supabase || !token) {
    return res.status(401).json({ success: false, message: 'A valid login session is required to start payment.' });
  }
  const { data: callerData, error: callerError } = await supabase.auth.getUser(token);
  if (callerError || !callerData?.user) {
    return res.status(401).json({ success: false, message: 'Invalid or expired session.' });
  }
  if (callerData.user.id !== String(userId)) {
    return res.status(403).json({ success: false, message: 'userId does not match the logged-in user.' });
  }

  // Check if plan is enabled and fetch custom prices from site_settings
  let effectiveAmount = planCfg.amount;
  if (supabase) {
    const { data: settings } = await supabase
      .from('site_settings')
      .select('setting_key, setting_value')
      .in('setting_key', ['subscription_plans_enabled', 'subscription_plan_prices']);

    const enabledRow = settings?.find(s => s.setting_key === 'subscription_plans_enabled');
    const enabledMap = (enabledRow?.setting_value as Record<string, boolean>) || {};
    if (enabledMap[String(plan)] === false) {
      return res.status(403).json({
        success: false,
        message: `The ${planCfg.label} plan is currently disabled by the administrator.`,
      });
    }

    const pricesRow = settings?.find(s => s.setting_key === 'subscription_plan_prices');
    const pricesMap = (pricesRow?.setting_value as Record<string, number>) || {};
    if (typeof pricesMap[String(plan)] === 'number' && pricesMap[String(plan)] >= 0) {
      effectiveAmount = Math.round(pricesMap[String(plan)]);
    }
  }

  const appUrl = process.env.APP_URL || `https://${req.headers.host || 'localhost:5173'}`;
  const callbackUrl = `${appUrl.replace(/\/+$/, '')}/api/webhooks/marzpay`;

  try {
    const { reference, response } = await MarzPayClient.collectMoney({
      amount: effectiveAmount,
      phoneNumber: String(phoneNumber),
      country: normalizedCountry,
      currency: normalizedCurrency,
      description: `EliteWatch ${planCfg.label} Subscription`,
      callbackUrl,
      metadata: {
        user_id: String(userId),
        plan: String(plan),
      },
    });

    if (supabase) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(userId));
      if (isUuid) {
        const { error: insertErr } = await supabase.from('payments').insert({
          user_id: userId,
          provider: 'marzpay',
          provider_transaction_id: reference,
          amount: effectiveAmount,
          currency: normalizedCurrency,
          status: 'pending',
        });
        if (insertErr) {
          console.error('[payments/collect] Failed to record pending payment:', insertErr.message);
        }
      }
    }

    return res.status(200).json({
      success: true,
      reference,
      status: response.data?.status || 'pending',
      message: 'Payment prompt sent to your phone. Approve the Mobile Money PIN prompt to activate.',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to initiate payment';
    return res.status(502).json({ success: false, message });
  }
}
