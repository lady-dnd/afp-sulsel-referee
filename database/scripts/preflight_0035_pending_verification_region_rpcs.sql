-- Read-only preflight for database/migrations/0035_pending_verification_region_rpcs.sql.
DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regtype('public.player_verification_status') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: pending verification objects are missing';
  END IF;

  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required authorization helpers are missing';
  END IF;
END;
$$;

SELECT
  to_regprocedure('public.get_pending_organization_verifications(text,uuid)') AS organization_pending_rpc,
  to_regprocedure('public.get_pending_player_verifications(text,uuid,text)') AS player_pending_rpc;

SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'schools' AND column_name IN ('id', 'name', 'npsn', 'kabupaten_kota_id', 'is_verified', 'created_at'))
    OR (table_name = 'clubs' AND column_name IN ('id', 'name', 'code', 'kabupaten_kota_id', 'is_verified', 'created_at'))
    OR (table_name = 'players' AND column_name IN ('id', 'player_id_number', 'full_name', 'nik', 'kabupaten_kota_id', 'verification_status', 'is_verified', 'created_at'))
  )
ORDER BY table_name, ordinal_position;
