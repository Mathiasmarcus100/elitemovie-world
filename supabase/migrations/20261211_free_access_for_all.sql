-- Global free plan toggle (admin flips it in Admin -> Subscriptions).
-- Read by the client as site_settings.free_access_for_all = {"enabled": true|false}.
-- Writes go through /api/admin (service role); this seed just creates the OFF row.
INSERT INTO public.site_settings (setting_key, setting_value)
VALUES ('free_access_for_all', '{"enabled": false}'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
