BEGIN;
SET LOCAL statement_timeout = '30s';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.registration_submissions') IS NULL
    OR to_regclass('public.registration_documents') IS NULL
    OR to_regclass('public.affiliation_requests') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regclass('public.tournament_official_directory') IS NULL
    OR to_regclass('public.organization_official_affiliations') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: coach/player registration dependencies are missing';
  END IF;
  IF to_regtype('public.app_role') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: app-role or approval authorization dependencies are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'players'
      AND column_name IN ('user_id', 'nik', 'full_name', 'date_of_birth', 'registered_school_id')
    GROUP BY table_schema, table_name
    HAVING count(*) = 5
  ) THEN
    RAISE EXCEPTION 'Preflight failed: player identity/link columns are incomplete';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_enum enum_row
    JOIN pg_catalog.pg_type type_row ON type_row.oid = enum_row.enumtypid
    JOIN pg_catalog.pg_namespace namespace_row ON namespace_row.oid = type_row.typnamespace
    WHERE namespace_row.nspname = 'public' AND type_row.typname = 'app_role'
    GROUP BY namespace_row.nspname, type_row.typname
    HAVING count(*) FILTER (WHERE enum_row.enumlabel IN ('pelatih', 'pemantau', 'pemain')) = 3
  ) THEN
    RAISE EXCEPTION 'Preflight failed: coach/player app roles are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.registration_documents'::regclass
      AND conname = 'registration_documents_type_check'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%coach_recommendation%'
      AND pg_catalog.pg_get_constraintdef(oid) LIKE '%player_identity%'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: role-specific document types are not enabled';
  END IF;
END;
$preflight$;

ROLLBACK;