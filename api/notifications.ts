import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';

type NotificationRow = {
  id: string;
  target_user_id: string;
  title: string;
  message: string;
  sent_by_admin: string | null;
  read_by?: string[] | null;
  created_at: string;
};

type StoredPushSub = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  user_id?: string | null;
  updated_at?: string;
};

const PUSH_SETTINGS_KEY = 'push_subscriptions';

function configureWebPush(): string | null {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) return null;
  webpush.setVapidDetails('mailto:admin@elite-watch.site', pub, priv);
  return pub;
}

async function loadPushSubs(supabase: NonNullable<ReturnType<typeof getServiceClient>>): Promise<StoredPushSub[]> {
  try {
    const { data } = await supabase
      .from('site_settings')
      .select('setting_value')
      .eq('setting_key', PUSH_SETTINGS_KEY)
      .maybeSingle();
    return Array.isArray(data?.setting_value) ? (data.setting_value as StoredPushSub[]) : [];
  } catch {
    return [];
  }
}

async function savePushSubs(supabase: NonNullable<ReturnType<typeof getServiceClient>>, subs: StoredPushSub[]) {
  await supabase.from('site_settings').upsert(
    { setting_key: PUSH_SETTINGS_KEY, setting_value: subs, updated_at: new Date().toISOString() },
    { onConflict: 'setting_key' }
  );
}

function getServiceClient() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey);
}

async function getCaller(req: VercelRequest) {
  const supabase = getServiceClient();
  if (!supabase) return { supabase: null, caller: null, error: 'Supabase service role is not configured.' };

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return { supabase, caller: null, error: 'Missing authorization token.' };

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return { supabase, caller: null, error: 'Invalid or expired session.' };
  return { supabase, caller: data.user, error: null as string | null };
}

async function isAdmin(supabase: NonNullable<ReturnType<typeof getServiceClient>>, userId: string) {
  const [{ data: profile }, { data: adminRow }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', userId).maybeSingle(),
    supabase.from('admin_users').select('user_id').eq('user_id', userId).maybeSingle(),
  ]);
  return profile?.role === 'admin' || !!adminRow;
}

function serialize(row: NotificationRow, userId?: string) {
  return {
    id: String(row.id),
    user_id: String(row.target_user_id || 'all'),
    title: String(row.title || ''),
    message: String(row.message || ''),
    sent_by_admin: row.sent_by_admin ? String(row.sent_by_admin) : undefined,
    read_by: Array.isArray(row.read_by) ? row.read_by.map(String) : [],
    read: !!userId && Array.isArray(row.read_by) ? row.read_by.map(String).includes(userId) : false,
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  // GET /api/notifications?action=vapid -> return public VAPID key for Web Push
  if (req.method === 'GET' && req.query?.action === 'vapid') {
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || '';
    return res.status(200).json({ success: true, publicKey });
  }

  // PUT /api/notifications -> register or update a browser Web Push subscription
  if (req.method === 'PUT') {
    const supabase = getServiceClient();
    if (!supabase) return res.status(500).json({ success: false, message: 'Supabase service role is not configured.' });

    const sub = req.body?.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return res.status(400).json({ success: false, message: 'Valid push subscription is required.' });
    }

    let callerId: string | null = null;
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (token) {
      const { data } = await supabase.auth.getUser(token);
      if (data?.user?.id) callerId = data.user.id;
    }

    const existing = await loadPushSubs(supabase);
    const filtered = existing.filter((item) => item.endpoint !== String(sub.endpoint));
    filtered.unshift({
      endpoint: String(sub.endpoint),
      keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) },
      user_id: callerId,
      updated_at: new Date().toISOString(),
    });
    await savePushSubs(supabase, filtered.slice(0, 2000));
    return res.status(200).json({ success: true });
  }

  // GET /api/notifications -> notifications visible to the signed-in user (or
  // guest-visible broadcasts when called without a token).
  if (req.method === 'GET') {
    const supabase = getServiceClient();
    if (!supabase) return res.status(500).json({ success: false, message: 'Supabase service role is not configured.' });

    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    let callerId = '';
    if (token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user) return res.status(401).json({ success: false, message: 'Invalid or expired session.' });
      callerId = data.user.id;
    }

    let query = supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    query = callerId
      ? query.or(`target_user_id.eq.all,target_user_id.eq.${callerId}`)
      : query.eq('target_user_id', 'all');

    const { data, error } = await query;
    if (error) return res.status(500).json({ success: false, message: error.message });
    return res.status(200).json({
      success: true,
      notifications: ((data || []) as NotificationRow[]).map((row) => serialize(row, callerId || undefined)),
    });
  }

  const { supabase, caller, error } = await getCaller(req);
  if (!supabase || !caller) {
    const status = !supabase ? 500 : 401;
    return res.status(status).json({ success: false, message: error || 'Unauthorized.' });
  }

  // POST /api/notifications -> admin sends a notification.
  if (req.method === 'POST') {
    if (!(await isAdmin(supabase, caller.id))) {
      return res.status(403).json({ success: false, message: 'Admin privileges required.' });
    }

    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    const targetUserId = String(req.body?.targetUserId || req.body?.user_id || 'all').trim() || 'all';
    if (!title || !message) {
      return res.status(400).json({ success: false, message: 'Title and message are required.' });
    }

    let target = targetUserId;
    if (target !== 'all' && !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(target)) {
      // The admin form historically accepted a username here. Resolve it so
      // an individual notification reaches the intended account.
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .ilike('username', target)
        .maybeSingle();
      if (!profile?.id) {
        return res.status(404).json({ success: false, message: 'Target user not found. Use a user ID from the Users tab.' });
      }
      target = String(profile.id);
    }

    const sentByAdmin = String(req.body?.sentByAdmin || '').trim() || undefined;
    const { data, error: insertError } = await supabase
      .from('notifications')
      .insert({
        target_user_id: target,
        title,
        message,
        sent_by_admin: sentByAdmin,
      })
      .select('*')
      .single();

    if (insertError || !data) {
      return res.status(500).json({ success: false, message: insertError?.message || 'Failed to save notification.' });
    }

    // Send Web Push alerts so users receive it even when the app/browser tab is closed.
    let pushSent = 0;
    if (configureWebPush()) {
      const subs = await loadPushSubs(supabase);
      const matching = target === 'all'
        ? subs
        : subs.filter((s) => s.user_id === target);

      if (matching.length > 0) {
        const expiredEndpoints = new Set<string>();
        const payload = JSON.stringify({
          title,
          message,
          url: '/history',
          tag: `ew-notif-${data.id}`,
        });

        await Promise.allSettled(
          matching.map(async (s) => {
            try {
              await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload);
              pushSent += 1;
            } catch (err: unknown) {
              const statusCode = (err as { statusCode?: number })?.statusCode;
              if (statusCode === 404 || statusCode === 410) {
                expiredEndpoints.add(s.endpoint);
              }
            }
          })
        );

        if (expiredEndpoints.size > 0) {
          await savePushSubs(
            supabase,
            subs.filter((s) => !expiredEndpoints.has(s.endpoint))
          );
        }
      }
    }

    return res.status(201).json({ success: true, notification: serialize(data as NotificationRow), pushSent });
  }

  // PATCH /api/notifications -> mark one (or all) notifications read for caller.
  if (req.method === 'PATCH') {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map(String).filter(Boolean)
      : req.body?.id
        ? [String(req.body.id)]
        : [];
    const markAll = req.body?.all === true;

    let query = supabase.from('notifications').select('id, read_by, target_user_id');
    if (!markAll) {
      if (ids.length === 0) return res.status(400).json({ success: false, message: 'Notification id is required.' });
      query = query.in('id', ids);
    }
    query = query.or(`target_user_id.eq.all,target_user_id.eq.${caller.id}`);

    const { data, error: readError } = await query;
    if (readError) return res.status(500).json({ success: false, message: readError.message });

    const rows = (data || []) as NotificationRow[];
    let updatedCount = 0;
    for (const row of rows) {
      if (!row.id) continue;
      const nextReadBy = Array.from(
        new Set([...(Array.isArray(row.read_by) ? row.read_by.map(String) : []), caller.id])
      );
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ read_by: nextReadBy })
        .eq('id', row.id);
      if (updateError) return res.status(500).json({ success: false, message: updateError.message });
      updatedCount += 1;
    }

    return res.status(200).json({ success: true, updated: updatedCount });
  }

  return res.status(405).json({ success: false, message: 'Method not allowed' });
}
