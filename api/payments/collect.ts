import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { MarzPayClient } from '../_lib/marzpay';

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
