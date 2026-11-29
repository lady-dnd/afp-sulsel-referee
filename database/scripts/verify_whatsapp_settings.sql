-- Audit terbatas READ-ONLY; tidak membaca ciphertext atau baris konfigurasi.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '30s';

SELECT current_setting('server_version_num')::integer >= 150000 AS postgres_15_or_newer,
       to_regprocedure('public.is_admin_provinsi(uuid)') IS NOT NULL AS admin_helper_exists,
       to_regprocedure('public.set_updated_at()') IS NOT NULL AS updated_at_helper_exists;

SELECT c.relname AS object_name, c.relkind, c.relrowsecurity AS rls_enabled,
       c.reloptions
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('private_whatsapp_settings', 'public_whatsapp_settings');

SELECT table_name, column_name, udt_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('private_whatsapp_settings', 'public_whatsapp_settings')
ORDER BY table_name, ordinal_position;

SELECT c.relname, con.conname, pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'private_whatsapp_settings';

SELECT policyname, roles, cmd, qual, with_check FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'private_whatsapp_settings';

SELECT table_name, grantee, privilege_type FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND table_name IN ('private_whatsapp_settings', 'public_whatsapp_settings')
ORDER BY table_name, grantee, privilege_type;

SELECT t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'private_whatsapp_settings'
  AND NOT t.tgisinternal;

-- Harus false jika view ada; jika view tidak ada, lihat daftar objek di atas.
SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'public_whatsapp_settings'
    AND column_name = 'api_key_ciphertext'
) AS secret_exposed_in_view;

COMMIT;