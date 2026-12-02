-- Read-only preflight for database/migrations/0036_organization_verification_status.sql.
DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL OR to_regclass('public.clubs') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: schools or clubs table is missing';
  END IF;

  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.verify_entity_rpc(text,uuid,boolean,text)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required authorization or verification RPC is missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('schools', 'id'), ('schools', 'name'), ('schools', 'kabupaten_kota_id'),
      ('schools', 'npsn'), ('schools', 'address'), ('schools', 'phone'),
      ('schools', 'email'), ('schools', 'is_verified'), ('schools', 'verification_notes'),
      ('schools', 'created_at'), ('schools', 'updated_at'),
      ('clubs', 'id'), ('clubs', 'name'), ('clubs', 'kabupaten_kota_id'),
      ('clubs', 'code'), ('clubs', 'address'), ('clubs', 'phone'),
      ('clubs', 'email'), ('clubs', 'is_verified'), ('clubs', 'verification_notes'),
      ('clubs', 'created_at'), ('clubs', 'updated_at')
    ) AS required_columns(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual_columns
      ON actual_columns.table_schema = 'public'
      AND actual_columns.table_name = required_columns.table_name
      AND actual_columns.column_name = required_columns.column_name
    WHERE actual_columns.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required organization columns are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.schools'::regclass
      AND tgname = 'protect_school_verification_columns'
      AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.clubs'::regclass
      AND tgname = 'protect_club_verification_columns'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Preflight failed: organization verification protection triggers are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('schools', 'clubs')
      AND column_name = 'is_verified'
      AND (data_type <> 'boolean' OR is_nullable <> 'NO')
  ) THEN
    RAISE EXCEPTION 'Preflight failed: is_verified must be a non-null boolean';
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('schools', 'clubs')
  AND column_name IN ('id', 'kabupaten_kota_id', 'is_verified', 'verification_notes', 'updated_at', 'verification_status')
ORDER BY table_name, ordinal_position;

SELECT
  'schools' AS table_name,
  count(*) FILTER (WHERE is_verified) AS verified_rows,
  count(*) FILTER (WHERE NOT is_verified) AS unverified_rows,
  pg_total_relation_size('public.schools'::regclass) AS total_bytes
FROM public.schools
UNION ALL
SELECT
  'clubs',
  count(*) FILTER (WHERE is_verified),
  count(*) FILTER (WHERE NOT is_verified),
  pg_total_relation_size('public.clubs'::regclass)
FROM public.clubs;