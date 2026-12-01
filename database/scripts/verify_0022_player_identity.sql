-- READ-ONLY verification for the approved 0022 draft on staging.
-- Checks metadata and privileges only; does not return player identities or document data.

SELECT
  table_row.relname AS table_name,
  table_row.relrowsecurity AS rls_enabled,
  table_row.relforcerowsecurity AS rls_forced
FROM pg_catalog.pg_class AS table_row
JOIN pg_catalog.pg_namespace AS schema_row ON schema_row.oid = table_row.relnamespace
WHERE schema_row.nspname = 'public'
  AND table_row.relname IN (
    'players', 'player_academic_history', 'player_verification_documents', 'player_verification_audit'
  )
ORDER BY table_row.relname;

SELECT
  table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
    'players', 'player_academic_history', 'player_verification_documents', 'player_verification_audit'
  )
ORDER BY table_name, ordinal_position;

SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'players', 'player_academic_history', 'player_verification_documents', 'player_verification_audit'
  )
ORDER BY tablename, policyname;

SELECT
  has_table_privilege('anon', 'public.players', 'SELECT,INSERT,UPDATE,DELETE') AS anon_has_player_table_access,
  has_table_privilege('authenticated', 'public.players', 'SELECT') AS signed_in_can_select_players,
  has_table_privilege('anon', 'public.player_verification_documents', 'SELECT') AS anon_can_read_documents,
  has_table_privilege('authenticated', 'public.player_verification_audit', 'INSERT,UPDATE,DELETE') AS clients_can_mutate_audit,
  has_function_privilege('anon', 'public.verify_player_passport(text)', 'EXECUTE') AS anon_can_verify_passport,
  has_function_privilege('authenticated', 'player_private.get_player_public_passport(text)', 'EXECUTE') AS signed_in_can_call_private_passport;

SELECT
  function_row.oid::regprocedure AS function_name,
  function_row.prosecdef AS is_security_definer,
  function_row.proconfig AS function_settings
FROM pg_catalog.pg_proc AS function_row
WHERE function_row.oid IN (
  to_regprocedure('player_private.get_player_public_passport(text)'),
  to_regprocedure('public.verify_player_passport(text)')
)
ORDER BY function_name::text;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'player-verification';

SELECT policyname, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname LIKE '%player verification%'
ORDER BY policyname;