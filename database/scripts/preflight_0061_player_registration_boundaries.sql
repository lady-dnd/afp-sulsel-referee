BEGIN;
SET LOCAL statement_timeout = '30s';

DO $preflight$
DECLARE
  v_missing text[];
BEGIN
  WITH required_tables(table_name) AS (
    VALUES
      ('players'),
      ('schools'),
      ('clubs'),
      ('school_managers'),
      ('club_managers'),
      ('player_academic_history'),
      ('player_club_affiliations'),
      ('player_verification_documents')
  )
  SELECT array_agg(required_tables.table_name ORDER BY required_tables.table_name)
  INTO v_missing
  FROM required_tables
  WHERE to_regclass('public.' || required_tables.table_name) IS NULL;

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: missing tables: %', array_to_string(v_missing, ', ');
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL
    OR to_regtype('public.player_document_type') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required role, region, or document helpers are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'players'
      AND column_name = 'nik' AND data_type = 'character varying'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schools'
      AND column_name = 'owner_user_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clubs'
      AND column_name = 'owner_user_id' AND data_type = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: player or organization identity columns differ';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.players
    WHERE nisn IS NOT NULL
    GROUP BY nisn
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: duplicate NISN values need reconciliation before the unique index';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'players'
      AND column_name = 'registered_school_id' AND data_type <> 'uuid'
  ) OR EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'players'
      AND column_name = 'registered_club_id' AND data_type <> 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: registration source columns already exist with incompatible types';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.players'::regclass) THEN
    RAISE EXCEPTION 'Preflight failed: RLS is not enabled on public.players';
  END IF;
END;
$preflight$;

SELECT 'Preflight passed: dependencies, UUID ownership columns, RLS, and NISN uniqueness are ready' AS result;
ROLLBACK;