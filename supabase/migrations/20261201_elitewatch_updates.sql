-- ==============================================================================
-- ELITEWATCH — SCHEMA UPDATES (2026-12-01)
-- ==============================================================================

-- 1. Extend Profiles with email, phone, country_code, and free_access
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS country_code TEXT DEFAULT '+256',
  ADD COLUMN IF NOT EXISTS free_access BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS free_access_granted_at TIMESTAMPTZ;

-- 2. Extend Movies with type, is_featured, is_trending
ALTER TABLE public.movies
  ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'movie',
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_trending BOOLEAN DEFAULT TRUE;

-- 3. Update Subscriptions plan constraint for daily / weekly / monthly
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_check;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_plan_check
  CHECK (plan IN ('free', 'daily', 'weekly', 'monthly', 'premium_monthly', 'premium_yearly'));

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS granted_by_admin BOOLEAN DEFAULT FALSE;

-- 4. Download History Table
CREATE TABLE IF NOT EXISTS public.download_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  external_movie_id TEXT NOT NULL,
  title TEXT NOT NULL,
  poster_url TEXT,
  file_size TEXT,
  downloaded_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_download_history_user ON public.download_history(user_id);
ALTER TABLE public.download_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own download history" ON public.download_history;
CREATE POLICY "Users can view their own download history"
  ON public.download_history FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own download history" ON public.download_history;
CREATE POLICY "Users can insert their own download history"
  ON public.download_history FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own download history" ON public.download_history;
CREATE POLICY "Users can delete their own download history"
  ON public.download_history FOR DELETE USING (auth.uid() = user_id);

-- 5. Notifications Table (Admin broadcast or individual user messages)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id TEXT NOT NULL DEFAULT 'all',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  sent_by_admin TEXT,
  read_by TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_target ON public.notifications(target_user_id);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their notifications" ON public.notifications;
CREATE POLICY "Users can view their notifications"
  ON public.notifications FOR SELECT USING (
    target_user_id = 'all' OR target_user_id = auth.uid()::text
  );

DROP POLICY IF EXISTS "Admins can insert notifications" ON public.notifications;
CREATE POLICY "Admins can insert notifications"
  ON public.notifications FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  );

DROP POLICY IF EXISTS "Users can mark notifications read" ON public.notifications;
CREATE POLICY "Users can mark notifications read"
  ON public.notifications FOR UPDATE USING (
    target_user_id = 'all' OR target_user_id = auth.uid()::text
  );

-- 6. Admin RLS helpers for profiles, subscriptions, site_settings, admin_users
DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;
CREATE POLICY "Admins can update any profile"
  ON public.profiles FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

DROP POLICY IF EXISTS "Admins can manage subscriptions" ON public.subscriptions;
CREATE POLICY "Admins can manage subscriptions"
  ON public.subscriptions FOR ALL USING (
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

DROP POLICY IF EXISTS "Users can insert own subscription" ON public.subscriptions;
CREATE POLICY "Users can insert own subscription"
  ON public.subscriptions FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can manage site settings" ON public.site_settings;
CREATE POLICY "Admins can manage site settings"
  ON public.site_settings FOR ALL USING (
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

DROP POLICY IF EXISTS "Admins can promote other admins" ON public.admin_users;
CREATE POLICY "Admins can promote other admins"
  ON public.admin_users FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );

-- Seed default subscription plan toggles
INSERT INTO public.site_settings (setting_key, setting_value)
VALUES ('subscription_plans_enabled', '{"daily": true, "weekly": true, "monthly": true}'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
