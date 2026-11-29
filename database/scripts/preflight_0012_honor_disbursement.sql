-- Read-only preflight before applying the approved local/staging 0012 draft.
-- Does not select profile data, account values, or honor amounts.

BEGIN READ ONLY;

SELECT
  to_regclass('public.profiles') IS NOT NULL AS profiles_exists,
  to_regclass('public.honors') IS NOT NULL AS honors_exists,
  to_regclass('public.events') IS NOT NULL AS events_exists,
  to_regclass('public.user_roles') IS NOT NULL AS user_roles_exists,
  to_regclass('storage.buckets') IS NOT NULL AS storage_buckets_exists,
  to_regprocedure('public.is_admin_provinsi(uuid)') IS NOT NULL AS province_admin_helper_exists,
  to_regprocedure('public.has_role(uuid,public.app_role)') IS NOT NULL AS role_helper_exists,
  to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NOT NULL AS region_helper_exists;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'profiles' AND column_name IN ('id', 'full_name', 'kabupaten_kota_id'))
    OR (table_name = 'honors' AND column_name IN ('id', 'referee_id', 'event_id', 'status'))
    OR (table_name = 'events' AND column_name IN ('id', 'kabupaten_kota_id'))
  )
ORDER BY table_name, ordinal_position;

SELECT id, public
FROM storage.buckets
WHERE id = 'honor-proofs';

SELECT to_regclass('public.honor_status_notification_outbox') IS NULL
  AS outbox_not_already_present;

ROLLBACK;