// /api/free-plan — public read of site_settings (Global Free Plan,
// subscription plan prices, and subscription plan enabled flags).
//
// Why this endpoint exists: the anon PostgREST read of site_settings fails
// on this project with 42P17 ("infinite recursion detected in policy for
// relation admin_users"). Reading through this service-key endpoint works
// regardless, so Admin fee/plan updates reach every client immediately.

import { createClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const DEFAULT_PLAN_PRICES = { daily: 1000, weekly: 7000, monthly: 30000 };
const DEFAULT_PLAN_STATUS = { daily: true, weekly: true, monthly: true };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return res.status(200).json({
      success: true,
      freePlanEnabled: false,
      planPrices: DEFAULT_PLAN_PRICES,
      planStatus: DEFAULT_PLAN_STATUS,
    });
  }

  const service = createClient(supabaseUrl, serviceKey);
  const { data } = await service
    .from('site_settings')
    .select('setting_key, setting_value')
    .in('setting_key', ['free_plan_enabled', 'subscription_plan_prices', 'subscription_plans_enabled', 'social_links']);

  let freePlanEnabled = false;
  let planPrices = { ...DEFAULT_PLAN_PRICES };
  let planStatus = { ...DEFAULT_PLAN_STATUS };
  let socialLinks = { whatsapp: '', telegram: '' };

  for (const row of data || []) {
    if (row.setting_key === 'free_plan_enabled') {
      freePlanEnabled = row.setting_value === true;
    }
    if (row.setting_key === 'social_links' && row.setting_value && typeof row.setting_value === 'object') {
      const val = row.setting_value as Record<string, unknown>;
      socialLinks = {
        whatsapp: typeof val.whatsapp === 'string' ? val.whatsapp : '',
        telegram: typeof val.telegram === 'string' ? val.telegram : '',
      };
    }
    if (row.setting_key === 'subscription_plan_prices' && row.setting_value && typeof row.setting_value === 'object') {
      const val = row.setting_value as Record<string, unknown>;
      planPrices = {
        daily: typeof val.daily === 'number' ? val.daily : DEFAULT_PLAN_PRICES.daily,
        weekly: typeof val.weekly === 'number' ? val.weekly : DEFAULT_PLAN_PRICES.weekly,
        monthly: typeof val.monthly === 'number' ? val.monthly : DEFAULT_PLAN_PRICES.monthly,
      };
    }
    if (row.setting_key === 'subscription_plans_enabled' && row.setting_value && typeof row.setting_value === 'object') {
      const val = row.setting_value as Record<string, unknown>;
      planStatus = {
        daily: val.daily !== false,
        weekly: val.weekly !== false,
        monthly: val.monthly !== false,
      };
    }
  }

  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
  return res.status(200).json({
    success: true,
    freePlanEnabled,
    planPrices,
    planStatus,
    socialLinks,
  });
}
