import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

/**
 * POST /api/admin-recovery
 * Emergency recovery for an admin whose Supabase Auth email is fake/local
 * (so reset emails can never arrive).
 *
 * FAIL-CLOSED: disabled unless ADMIN_RECOVERY_SECRET is set in Vercel env.
 * Requires header: x-admin-recovery-secret: <ADMIN_RECOVERY_SECRET>
 * Body: { targetId|email|username, newPassword, newEmail?, confirmNewEmail? }
 * - Finds the target Auth user by id, current email, or profiles.username.
 * - Verifies the target is actually an admin (profiles.role='admin' OR admin_users row).
 * - Updates Auth password (and email, if a real deliverable one is given, with email_confirm:true)
 *   via the service-role key, then syncs profiles.email.
 * - Refuses to run against non-admin targets.
 */
function publicError(res: VercelResponse, status: number, message: string) {
  return res.status(status).json({ success: false, message });
}

function isDeliverableEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0]) return false;
  const domain = parts[1] || '';
  if (!domain.includes('.')) return false;
  if (domain.endsWith('.local') || domain === 'localhost') return false;
  if (domain === 'example.com' || domain === 'example.org' || domain === 'example.net') return false;
  if (domain.endsWith('.example')) return false;
  return true;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return publicError(res, 405, 'Method not allowed');

  const expectedSecret = String(process.env.ADMIN_RECOVERY_SECRET || '').trim();
  if (!expectedSecret) {
    return publicError(res, 503, 'Admin recovery is not configured. Set ADMIN_RECOVERY_SECRET in Vercel env first.');
  }
  const providedSecret = String(req.headers['x-admin-recovery-secret'] || '').trim();
  if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return publicError(res, 401, 'Invalid recovery secret.');
  }

  const supabaseUrl = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceKey) {
    return publicError(res, 500, 'Supabase service role is not configured.');
  }
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const body = (req.body || {}) as Record<string, unknown>;
  const newPassword = String(body.newPassword || '');
  if (newPassword.length < 8) {
    return publicError(res, 400, 'newPassword must be at least 8 characters.');
  }

  const rawNewEmail = body.newEmail ? String(body.newEmail).trim().toLowerCase() : '';
  const rawConfirm = body.confirmNewEmail ? String(body.confirmNewEmail).trim().toLowerCase() : '';
  if (rawNewEmail) {
    if (!isDeliverableEmail(rawNewEmail)) {
      return publicError(res, 400, 'newEmail must be a real, deliverable email address (no .local/example domains).');
    }
    if (rawConfirm && rawConfirm !== rawNewEmail) {
      return publicError(res, 400, 'newEmail and confirmNewEmail do not match.');
    }
  }

  // Resolve target user id from targetId | email | username
  let targetId = String(body.targetId || '').trim();
  const targetEmail = body.email ? String(body.email).trim().toLowerCase() : '';
  const targetUsername = body.username ? String(body.username).trim() : '';

  try {
    if (!targetId && targetUsername) {
      const { data: profile, error } = await supabase
        .from('profiles').select('id, email').eq('username', targetUsername).maybeSingle();
      if (error) return publicError(res, 500, error.message);
      if (!profile) return publicError(res, 404, 'No profile found for that username.');
      targetId = String(profile.id);
    }
    if (!targetId && targetEmail) {
      const { data: profile, error } = await supabase
        .from('profiles').select('id').eq('email', targetEmail).maybeSingle();
      if (error) return publicError(res, 500, error.message);
      if (profile) {
        targetId = String(profile.id);
      } else {
        // Fall back to scanning Auth users (admin list is small)
        const { data: list, error: listErr } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
        if (listErr) return publicError(res, 500, listErr.message);
        const found = (list?.users || []).find((u) => String(u.email || '').toLowerCase() === targetEmail);
        if (!found) return publicError(res, 404, 'No Auth user found for that email.');
        targetId = String(found.id);
      }
    }
    if (!targetId) {
      return publicError(res, 400, 'Provide one of: targetId, email, or username.');
    }

    // Admin-only gate
    const [{ data: profile }, { data: adminRow }] = await Promise.all([
      supabase.from('profiles').select('id, role, email, username').eq('id', targetId).maybeSingle(),
      supabase.from('admin_users').select('user_id').eq('user_id', targetId).maybeSingle(),
    ]);
    const isAdmin = profile?.role === 'admin' || !!adminRow;
    if (!isAdmin) {
      return publicError(res, 403, 'Refusing: target user is not an admin.');
    }

    const { data: current, error: getErr } = await supabase.auth.admin.getUserById(targetId);
    if (getErr || !current?.user) return publicError(res, 404, 'Auth user not found.');
    const oldEmail = String(current.user.email || '');

    const attrs: { password: string; email?: string; email_confirm?: boolean } = { password: newPassword };
    if (rawNewEmail && rawNewEmail !== oldEmail.toLowerCase()) {
      attrs.email = rawNewEmail;
      attrs.email_confirm = true; // owner-initiated recovery: mark new email confirmed so login works immediately
    }

    const { error: updErr } = await supabase.auth.admin.updateUserById(targetId, attrs);
    if (updErr) return publicError(res, 500, `Password update failed: ${updErr.message}`);

    if (attrs.email) {
      const { error: pErr } = await supabase
        .from('profiles').update({ email: attrs.email }).eq('id', targetId);
      if (pErr) return publicError(res, 500, `Auth updated but profile email sync failed: ${pErr.message}`);
    }

    return res.status(200).json({
      success: true,
      message: 'Admin password reset. Log in with the new password' + (attrs.email ? ` and email ${attrs.email}.` : '.'),
      targetId,
      username: profile?.username || null,
      oldEmail,
      newEmail: attrs.email || oldEmail,
      emailChanged: !!attrs.email,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Admin recovery failed';
    return publicError(res, 500, message);
  }
}
