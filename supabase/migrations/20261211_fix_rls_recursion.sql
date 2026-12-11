-- Fix: "infinite recursion detected in policy for relation admin_users"
-- Policies that subquery admin_users while admin_users' own policy also
-- subqueries admin_users recurse under RLS. Solution: a SECURITY DEFINER
-- helper (runs as owner, bypasses RLS on the queried tables) + policies
-- that reference it instead of inline EXISTS subqueries.
-- Run this once in Supabase SQL Editor (Authentication > Users are NOT
-- affected; this only rewrites policies). Safe to re-run.

CREATE OR REPLACE FUNCTION public.is_admin(uid uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = uid)
    OR EXISTS (SELECT 1 FROM public.profiles WHERE id = uid AND role = 'admin');
$$;

-- admin_users: own-row read (no self-subquery -> no recursion)
DROP POLICY IF EXISTS "Only admins can view admin table" ON public.admin_users;
CREATE POLICY "Users can view own admin row"
  ON public.admin_users FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins can promote other admins" ON public.admin_users;
CREATE POLICY "Admins can promote other admins"
  ON public.admin_users FOR INSERT
  WITH CHECK (public.is_admin(auth.uid()));

-- site_settings: admins manage (fixes "Failed to save prices" for direct writes too)
DROP POLICY IF EXISTS "Admins can manage site settings" ON public.site_settings;
CREATE POLICY "Admins can manage site settings"
  ON public.site_settings FOR ALL
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- profiles / subscriptions admin helpers
DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;
CREATE POLICY "Admins can update any profile"
  ON public.profiles FOR UPDATE
  USING (public.is_admin(auth.uid()) OR auth.uid() = id)
  WITH CHECK (public.is_admin(auth.uid()) OR auth.uid() = id);

DROP POLICY IF EXISTS "Admins can manage subscriptions" ON public.subscriptions;
CREATE POLICY "Admins can manage subscriptions"
  ON public.subscriptions FOR ALL
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Only admins can view sync logs" ON public.api_sync_logs;
CREATE POLICY "Only admins can view sync logs"
  ON public.api_sync_logs FOR SELECT
  USING (public.is_admin(auth.uid()));
