// /api/free-plan — public read of the GLOBAL FREE PLAN switch
// (site_settings.free_plan_enabled).
//
// Why this endpoint exists: the anon PostgREST read of site_settings fails
// on this project with 42P17 ("infinite recursion detected in policy for
// relation admin_users") until the fix migration in
// supabase/migrations/20261211_fix_rls_recursion.sql is applied in the
// Supabase SQL Editor. Reading through this server endpoint (service key)
// works regardless, so toggling Global Free Plan ON/OFF takes effect for
// every client immediately — including users who were previously
// dis-granted a per-user free grant (those grants are retired; the global
// switch is the only free-access control).

import { createClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return res.status(200).json({ success: true, freePlanEnabled: false });
  }

  const service = createClient(supabaseUrl, serviceKey);
  const { data } = await service
    .from('site_settings')
    .select('setting_value')
    .eq('setting_key', 'free_plan_enabled')
    .maybeSingle();

  const enabled = data?.setting_value === true;
  // Short cache so a toggle propagates within seconds; never hard-cache ON.
  res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
  return res.status(200).json({ success: true, freePlanEnabled: enabled });
}
