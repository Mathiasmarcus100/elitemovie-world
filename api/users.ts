import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ success: false, message: 'Supabase service role is not configured.' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // POST /api/users -> Sync / backfill a newly registered or logged-in user's profile
  if (req.method === 'POST') {
    const { userId, username, full_name, email, phone, country_code } = req.body || {};
    if (!userId || !email) {
      return res.status(400).json({ success: false, message: 'userId and email are required.' });
    }

    try {
      const { data: authRes, error: authErr } = await supabase.auth.admin.getUserById(String(userId));
      if (authErr || !authRes?.user) {
        return res.status(404).json({ success: false, message: 'Auth user not found.' });
      }

      if (authRes.user.email && authRes.user.email.toLowerCase() !== String(email).trim().toLowerCase()) {
        return res.status(403).json({ success: false, message: 'Email mismatch.' });
      }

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

  // GET /api/users -> Admin list of all users, subscriptions, and payments
  if (req.method === 'GET') {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return res.status(401).json({ success: false, message: 'Missing authorization token.' });
    }

    try {
      const { data: userData, error: userErr } = await supabase.auth.getUser(token);
      if (userErr || !userData?.user) {
        return res.status(401).json({ success: false, message: 'Invalid or expired session.' });
      }

      const callerId = userData.user.id;
      const [{ data: callerProfile }, { data: adminRow }] = await Promise.all([
        supabase.from('profiles').select('role').eq('id', callerId).maybeSingle(),
        supabase.from('admin_users').select('user_id').eq('user_id', callerId).maybeSingle(),
      ]);

      if (callerProfile?.role !== 'admin' && !adminRow) {
        return res.status(403).json({ success: false, message: 'Admin privileges required.' });
      }

      const [authListRes, profilesRes, subsRes, paymentsRes] = await Promise.all([
        supabase.auth.admin.listUsers({ perPage: 1000 }),
        supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('subscriptions').select('*').order('created_at', { ascending: false }).limit(500),
        supabase.from('payments').select('*').order('created_at', { ascending: false }).limit(200),
      ]);

      const profiles = profilesRes.data || [];
      const profileById = new Map(profiles.map((p: Record<string, unknown>) => [String(p.id), p]));

      const authUsers = authListRes.data?.users || [];
      const missingProfiles: Record<string, unknown>[] = [];
      for (const au of authUsers) {
        if (!profileById.has(au.id)) {
          const meta = (au.user_metadata || {}) as Record<string, unknown>;
          const fallbackUsername =
            String(meta.username || (au.email ? au.email.split('@')[0] : `user_${au.id.slice(0, 6)}`));
          missingProfiles.push({
            id: au.id,
            username: fallbackUsername,
            full_name: String(meta.full_name || fallbackUsername),
            email: au.email || null,
            phone: meta.phone ? String(meta.phone) : null,
            country_code: meta.country_code ? String(meta.country_code) : '+256',
            role: 'user',
            free_access: false,
          });
        }
      }

      if (missingProfiles.length > 0) {
        const { data: inserted } = await supabase
          .from('profiles')
          .upsert(missingProfiles, { onConflict: 'id' })
          .select('*');
        if (inserted) {
          for (const p of inserted) {
            profileById.set(String(p.id), p);
          }
        }
      }

      const now = Date.now();
      const activeSubByUser = new Map<string, Record<string, unknown>>();
      for (const s of subsRes.data || []) {
        const uid = String(s.user_id);
        if (
          !activeSubByUser.has(uid) &&
          s.status === 'active' &&
          new Date(String(s.expires_at)).getTime() > now
        ) {
          activeSubByUser.set(uid, s);
        }
      }

      const users = Array.from(profileById.values()).map((p: Record<string, unknown>) => {
        const sub = activeSubByUser.get(String(p.id));
        return {
          ...p,
          active_plan: sub ? String(sub.plan) : 'free',
          active_amount: sub ? Number(sub.amount ?? -1) : null,
          active_granted_by_admin: sub ? !!sub.granted_by_admin : false,
          subscription_expires_at: sub ? String(sub.expires_at) : null,
        };
      });

      return res.status(200).json({
        success: true,
        users,
        payments: paymentsRes.data || [],
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load admin users';
      return res.status(500).json({ success: false, message });
    }
  }

  return res.status(405).json({ success: false, message: 'Method not allowed' });
}
