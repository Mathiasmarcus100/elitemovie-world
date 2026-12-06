-- ==============================================================================
-- ELITEMOVIE WORLD — AUTO-CREATE PROFILE ON AUTH SIGNUP (2026-12-06)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_full_name TEXT;
BEGIN
  v_username := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'username'), ''),
    SPLIT_PART(COALESCE(NEW.email, NEW.id::text), '@', 1) || '_' || SUBSTRING(NEW.id::text, 1, 6)
  );
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    v_username
  );

  INSERT INTO public.profiles (
    id,
    username,
    full_name,
    email,
    phone,
    country_code,
    role,
    free_access
  )
  VALUES (
    NEW.id,
    v_username,
    v_full_name,
    NEW.email,
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), ''),
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'country_code'), ''), '+256'),
    'user',
    FALSE
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
    phone = COALESCE(NULLIF(public.profiles.phone, ''), EXCLUDED.phone),
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();
