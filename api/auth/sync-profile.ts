import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ success: false, message: 'Supabase service role is not configured.' });
  }

  const { userId, username, full_name, email, phone, country_code } = req.body || {};
  if (!userId || !email) {
    return res.status(400).json({ success: false, message: 'userId and email are required.' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    // Verify the user actually exists in auth.users and email matches
    const { data: authRes, error: authErr } = await supabase.auth.admin.getUserById(String(userId));
    if (authErr || !authRes?.user) {
      return res.status(404).json({ success: false, message: 'Auth user not found.' });
    }

    if (authRes.user.email && authRes.user.email.toLowerCase() !== String(email).trim().toLowerCase()) {
      return res.status(403).json({ success: false, message: 'Email mismatch.' });
    }

    // Preserve existing role / free_access if profile already exists
    const { data: existing } = await supabase
      .from('profiles')
      .select('id, role, free_access')
      .eq('id', String(userId))
      .maybeSingle();

    const safeUsername =
      String(username || authRes.user.user_metadata?.username || email.split('@')[0]).trim();

    const { data: profile, error: upsertErr } = await supabase
      .from('profiles')
      .upsert(
        {
          id: String(userId),
          username: safeUsername,
          full_name: String(full_name || authRes.user.user_metadata?.full_name || safeUsername).trim(),
          email: String(email).trim().toLowerCase(),
          phone: phone ? String(phone).trim() : null,
          country_code: country_code ? String(country_code).trim() : '+256',
          role: existing?.role || 'user',
          free_access: existing?.free_access ?? false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (upsertErr) {
      return res.status(500).json({ success: false, message: upsertErr.message });
    }

    return res.status(200).json({ success: true, profile });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to sync profile';
    return res.status(500).json({ success: false, message });
  }
}
