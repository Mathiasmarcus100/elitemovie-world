import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({ success: false, message: 'Supabase service role is not configured.' });
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  // POST /api/users -> Sync / backfill a newly registered or logged-in user's profile,
  // OR send a password-reset email via a free custom provider (Brevo / Resend)
  // to bypass Supabase's 1-2 emails/hour built-in SMTP limit.
  if (req.method === 'POST') {
    if (req.body?.action === 'reset-password') {
      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) {
        return res.status(400).json({ success: false, message: 'Valid email address is required.' });
      }

      const brevoKey = process.env.BREVO_API_KEY?.trim();
      const resendKey = process.env.RESEND_API_KEY?.trim();
      if (!brevoKey && !resendKey) {
        return res.status(200).json({
          success: false,
          fallbackToSupabase: true,
          message: 'No custom email provider (BREVO_API_KEY or RESEND_API_KEY) configured.',
        });
      }

      const redirectTo = String(req.body?.redirectTo || 'https://elite-watch.site/reset-password').trim();
      const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
        type: 'recovery',
        email,
        options: { redirectTo },
      });

      if (linkErr) {
        if (/not found/i.test(linkErr.message)) {
          return res.status(200).json({ success: true, provider: brevoKey ? 'brevo' : 'resend' });
        }
        return res.status(400).json({ success: false, message: linkErr.message });
      }

      const actionLink = linkData?.properties?.action_link;
      if (!actionLink) {
        return res.status(500).json({ success: false, message: 'Could not generate password reset link.' });
      }

      const fromEmail = process.env.SMTP_FROM_EMAIL?.trim() || 'noreply@elite-watch.site';
      const subject = 'Reset your EliteWatch password';
      const html = `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#060817;color:#e5e7eb;border-radius:12px;">
          <h2 style="color:#22c55e;margin-top:0;">EliteWatch Password Reset</h2>
          <p>We received a request to reset your password. Click the button below to choose a new password:</p>
          <p style="margin:24px 0;">
            <a href="${actionLink}" style="background:#22c55e;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block;">Reset Password</a>
          </p>
          <p style="font-size:12px;color:#9ca3af;">If you didn't request this, you can safely ignore this email.</p>
        </div>
      `;

      if (brevoKey) {
        const textContent = `EliteWatch Password Reset\n\nWe received a request to reset your password. Open this link to choose a new password:\n${actionLink}\n\nIf you did not request this, you can safely ignore this email.`;
        const mailRes = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': brevoKey },
          body: JSON.stringify({
            sender: { name: 'EliteWatch', email: fromEmail },
            to: [{ email }],
            replyTo: { email: fromEmail, name: 'EliteWatch Support' },
            subject,
            textContent,
            htmlContent: html,
          }),
        });
        if (!mailRes.ok) {
          const errBody = await mailRes.text().catch(() => '');
          return res.status(502).json({ success: false, message: `Brevo email failed: ${errBody || mailRes.status}` });
        }
        return res.status(200).json({ success: true, provider: 'brevo' });
      }

      if (resendKey) {
        const mailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resendKey}` },
          body: JSON.stringify({
            from: `EliteWatch <${fromEmail}>`,
            to: [email],
            subject,
            html,
          }),
        });
        if (!mailRes.ok) {
          const errBody = await mailRes.text().catch(() => '');
          return res.status(502).json({ success: false, message: `Resend email failed: ${errBody || mailRes.status}` });
        }
        return res.status(200).json({ success: true, provider: 'resend' });
      }
    }

    const { userId, username, full_name, email, phone, country_code } = req.body || {};
    if (!userId) {
      return res.status(400).json({ success: false, message: 'userId is required.' });
    }

    try {
      const { data: authRes, error: authErr } = await supabase.auth.admin.getUserById(String(userId));
      if (authErr || !authRes?.user) {
        return res.status(404).json({ success: false, message: 'Auth user not found.' });
      }

      const resolvedEmail = String(email || authRes.user.email || '').trim().toLowerCase();
      if (email && authRes.user.email && authRes.user.email.toLowerCase() !== resolvedEmail) {
        return res.status(403).json({ success: false, message: 'Email mismatch.' });
      }

      const [{ data: existing }, { data: adminRow }] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, role, free_access, phone, country_code')
          .eq('id', String(userId))
          .maybeSingle(),
        supabase
          .from('admin_users')
          .select('user_id')
          .eq('user_id', String(userId))
          .maybeSingle(),
      ]);

      const resolvedRole = existing?.role === 'admin' || !!adminRow ? 'admin' : 'user';
      const safeUsername =
        String(username || authRes.user.user_metadata?.username || (resolvedEmail ? resolvedEmail.split('@')[0] : `user_${String(userId).slice(0, 6)}`)).trim();
      const resolvedPhone = String(
        phone || authRes.user.user_metadata?.phone || authRes.user.phone || existing?.phone || ''
      ).trim() || null;
      const resolvedCountryCode = String(
        country_code || authRes.user.user_metadata?.country_code || existing?.country_code || '+256'
      ).trim();

      const payload: Record<string, unknown> = {
        id: String(userId),
        username: safeUsername,
        full_name: String(full_name || authRes.user.user_metadata?.full_name || safeUsername).trim(),
        email: resolvedEmail || null,
        phone: resolvedPhone,
        country_code: resolvedCountryCode,
        role: resolvedRole,
        free_access: existing?.free_access ?? false,
        updated_at: new Date().toISOString(),
      };

      let { data: profile, error: upsertErr } = await supabase
        .from('profiles')
        .upsert(payload, { onConflict: 'id' })
        .select('*')
        .single();

      // Fallback if profiles table lacks updated_at column
      if (upsertErr && /updated_at/i.test(upsertErr.message)) {
        delete payload.updated_at;
        const retry = await supabase
          .from('profiles')
          .upsert(payload, { onConflict: 'id' })
          .select('*')
          .single();
        profile = retry.data;
        upsertErr = retry.error;
      }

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

      const [authListRes, profilesRes, adminRowsRes, subsRes, paymentsRes] = await Promise.all([
        supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
        supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(1000),
        supabase.from('admin_users').select('user_id'),
        supabase.from('subscriptions').select('*').order('created_at', { ascending: false }).limit(1000),
        supabase.from('payments').select('*').order('created_at', { ascending: false }).limit(200),
      ]);

      if (authListRes.error && profilesRes.error) {
        return res.status(500).json({
          success: false,
          message: authListRes.error.message || profilesRes.error.message,
        });
      }

      const adminUserIds = new Set((adminRowsRes.data || []).map((a: { user_id: string }) => String(a.user_id)));
      const profiles = profilesRes.data || [];
      const profileById = new Map(profiles.map((p: Record<string, unknown>) => [String(p.id), p]));

      const authUsers = authListRes.data?.users || [];
      const authUserById = new Map(authUsers.map((au) => [au.id, au]));
      const missingProfiles: Record<string, unknown>[] = [];
      for (const au of authUsers) {
        if (!profileById.has(au.id)) {
          const meta = (au.user_metadata || {}) as Record<string, unknown>;
          const fallbackUsername =
            String(meta.username || (au.email ? au.email.split('@')[0] : `user_${au.id.slice(0, 6)}`));
          const candidate: Record<string, unknown> = {
            id: au.id,
            username: fallbackUsername,
            full_name: String(meta.full_name || fallbackUsername),
            email: au.email || null,
            phone: meta.phone ? String(meta.phone) : null,
            country_code: meta.country_code ? String(meta.country_code) : '+256',
            role: adminUserIds.has(au.id) ? 'admin' : 'user',
            free_access: false,
          };
          missingProfiles.push(candidate);
          // Always ensure the auth user is present in profileById even if DB upsert hits a unique username conflict
          profileById.set(au.id, candidate);
        }
      }

      if (missingProfiles.length > 0) {
        const { data: inserted, error: batchErr } = await supabase
          .from('profiles')
          .upsert(missingProfiles, { onConflict: 'id' })
          .select('*');
        if (!batchErr && inserted) {
          for (const p of inserted) {
            profileById.set(String(p.id), p);
          }
        } else if (batchErr) {
          // Retry individually with disambiguated username so one duplicate username doesn't block everyone
          for (const mp of missingProfiles) {
            const { data: singleRow } = await supabase
              .from('profiles')
              .upsert(
                { ...mp, username: `${String(mp.username)}_${String(mp.id).slice(0, 4)}` },
                { onConflict: 'id' }
              )
              .select('*')
              .maybeSingle();
            if (singleRow) {
              profileById.set(String(singleRow.id), singleRow);
            }
          }
        }
      }

      const now = Date.now();
      const activeSubsByUser = new Map<string, Record<string, unknown>[]>();
      for (const s of subsRes.data || []) {
        if (s.status !== 'active') continue;
        if (!(new Date(String(s.expires_at)).getTime() > now)) continue;
        const uid = String(s.user_id);
        const list = activeSubsByUser.get(uid) || [];
        list.push(s);
        activeSubsByUser.set(uid, list);
      }

      const users = Array.from(profileById.values()).map((p: Record<string, unknown>) => {
        const uid = String(p.id);
        const au = authUserById.get(uid);
        const auMeta = (au?.user_metadata || {}) as Record<string, unknown>;
        const resolvedPhone = p.phone || (auMeta.phone ? String(auMeta.phone) : null) || au?.phone || null;
        const resolvedCountryCode = p.country_code || (auMeta.country_code ? String(auMeta.country_code) : null) || '+256';
        const subs = activeSubsByUser.get(uid) || [];
        // Display plan: prefer the latest-expiring PAID plan; otherwise any
        // active plan. Free-grant detection below scans ALL active subs, so
        // an admin-granted free sub is never hidden behind a paid one.
        const paidSubs = subs.filter((x) => Number(x.amount ?? -1) > 0);
        const displaySub = (paidSubs.length ? paidSubs : subs).sort(
          (a, b) => new Date(String(b.expires_at)).getTime() - new Date(String(a.expires_at)).getTime()
        )[0];
        const role = p.role === 'admin' || adminUserIds.has(uid) ? 'admin' : 'user';
        const updatedAtMs = p.updated_at ? Date.parse(String(p.updated_at)) : 0;
        const signInMs = au?.last_sign_in_at ? Date.parse(String(au.last_sign_in_at)) : 0;
        const createdAtMs = (p.created_at || au?.created_at) ? Date.parse(String(p.created_at || au?.created_at)) : 0;
        const lastCheckedInMs = Math.max(
          Number.isFinite(updatedAtMs) ? updatedAtMs : 0,
          Number.isFinite(signInMs) ? signInMs : 0,
          Number.isFinite(createdAtMs) ? createdAtMs : 0
        );
        return {
          ...p,
          phone: resolvedPhone,
          country_code: resolvedCountryCode,
          role,
          last_sign_in_at: au?.last_sign_in_at || null,
          last_checked_in_at: lastCheckedInMs > 0 ? new Date(lastCheckedInMs).toISOString() : null,
          email_confirmed_at: au?.email_confirmed_at || null,
          created_at: (p.created_at as string) || au?.created_at || null,
          active_plan: displaySub ? String(displaySub.plan) : 'free',
          active_amount: displaySub ? Number(displaySub.amount ?? -1) : null,
          active_granted_by_admin: subs.some((x) => !!x.granted_by_admin),
          has_active_free_grant: subs.some(
            (x) => !!x.granted_by_admin || Number(x.amount ?? -1) === 0
          ),
          active_free_grants: subs
            .filter((x) => !!x.granted_by_admin || Number(x.amount ?? -1) === 0)
            .map((x) => ({
              plan: String(x.plan),
              amount: Number(x.amount ?? -1),
              granted_by_admin: !!x.granted_by_admin,
              expires_at: x.expires_at ? String(x.expires_at) : null,
            })),
          subscription_expires_at: displaySub ? String(displaySub.expires_at) : null,
        };
      });

      const userSummaryById = new Map(
        users.map((u) => [String((u as Record<string, unknown>).id), u as Record<string, unknown>])
      );
      const subscriptions = (subsRes.data || []).map((s: Record<string, unknown>) => {
        const u = userSummaryById.get(String(s.user_id));
        const isExpiredActive = s.status === 'active' && s.expires_at && new Date(String(s.expires_at)).getTime() <= now;
        return {
          ...s,
          effective_status: isExpiredActive ? 'expired' : String(s.status || 'pending'),
          username: u?.username ? String(u.username) : null,
          email: u?.email ? String(u.email) : null,
          phone: u?.phone ? `${u.country_code || ''} ${u.phone}`.trim() : null,
        };
      });

      return res.status(200).json({
        success: true,
        users,
        payments: paymentsRes.data || [],
        subscriptions,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load admin users';
      return res.status(500).json({ success: false, message });
    }
  }

  return res.status(405).json({ success: false, message: 'Method not allowed' });
}
