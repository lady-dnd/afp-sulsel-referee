-- READ-ONLY preflight for database/migrations/0022_player_identity_and_academic_journey.sql.
-- Run only against an approved staging clone. Does not read player personal data.

SELECT
  to_regclass('public.profiles') AS profiles_table,
  to_regclass('public.kabupaten_kota') AS regions_table,
  to_regclass('public.user_roles') AS roles_table,
  to_regclass('storage.buckets') AS storage_buckets_table,
  to_regclass('storage.objects') AS storage_objects_table,
  to_regtype('public.app_role') AS app_role_type,
  to_regprocedure('public.has_role(uuid,public.app_role)') AS role_helper,
  to_regprocedure('public.is_admin_provinsi(uuid)') AS province_admin_helper,
  to_regprocedure('public.get_user_kabupaten_kota(uuid)') AS region_helper;

SELECT
  table_name,
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'profiles' AND column_name IN ('id', 'kabupaten_kota_id'))
    OR (table_name = 'kabupaten_kota' AND column_name IN ('id', 'name'))
  )
ORDER BY table_name, ordinal_position;

SELECT
  object_name,
  object_exists
FROM (VALUES
  ('public.players', to_regclass('public.players') IS NOT NULL),
  ('public.player_academic_history', to_regclass('public.player_academic_history') IS NOT NULL),
  ('public.player_verification_documents', to_regclass('public.player_verification_documents') IS NOT NULL),
  ('public.player_verification_audit', to_regclass('public.player_verification_audit') IS NOT NULL),
  ('public.player_academic_tier', to_regtype('public.player_academic_tier') IS NOT NULL),
  ('public.player_verification_status', to_regtype('public.player_verification_status') IS NOT NULL),
  ('public.player_document_type', to_regtype('public.player_document_type') IS NOT NULL)
) AS existing_objects(object_name, object_exists)
ORDER BY object_name;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'player-verification';

SELECT
  has_table_privilege('anon', to_regclass('public.players'), 'SELECT') AS anon_can_read_players,
  has_table_privilege('authenticated', to_regclass('public.players'), 'SELECT') AS authenticated_can_read_players,
  has_function_privilege('anon', to_regprocedure('public.verify_player_passport(text)'), 'EXECUTE') AS anon_can_verify_passport;