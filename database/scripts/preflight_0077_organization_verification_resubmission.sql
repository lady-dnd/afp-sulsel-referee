-- Read-only preflight for database/migrations/0077_organization_verification_resubmission.sql.
DO $$
DECLARE
  missing_columns text;
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.audit_logs') IS NULL
    OR to_regclass('storage.objects') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required organization, audit, storage, or authorization objects are missing';
  END IF;

  SELECT string_agg(required.table_name || '.' || required.column_name, ', ')
  INTO missing_columns
  FROM (VALUES
    ('schools', 'verification_status'), ('schools', 'verification_notes'),
    ('schools', 'owner_user_id'), ('schools', 'kabupaten_kota_id'),
    ('schools', 'npsn'), ('clubs', 'verification_status'),
    ('clubs', 'verification_notes'), ('clubs', 'owner_user_id'),
    ('clubs', 'kabupaten_kota_id'), ('clubs', 'code'),
    ('audit_logs', 'id'), ('audit_logs', 'action'), ('audit_logs', 'entity_type'),
    ('audit_logs', 'entity_id'), ('audit_logs', 'actor_id'), ('audit_logs', 'old_data'),
    ('audit_logs', 'new_data'), ('audit_logs', 'metadata'), ('audit_logs', 'created_at')
  ) AS required(table_name, column_name)
  LEFT JOIN information_schema.columns AS actual
    ON actual.table_schema = 'public'
    AND actual.table_name = required.table_name
    AND actual.column_name = required.column_name
  WHERE actual.column_name IS NULL;

  IF missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: required columns are missing: %', missing_columns;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('schools', 'clubs')
      AND column_name = 'verification_status'
      AND data_type <> 'text'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: verification_status must be text';
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'organization-verification'
      AND (public OR file_size_limit <> 5242880
        OR allowed_mime_types IS DISTINCT FROM ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[])
  ) THEN
    RAISE EXCEPTION 'Preflight failed: organization-verification bucket exists with unsafe settings';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class
    WHERE oid IN ('public.schools'::regclass, 'public.clubs'::regclass, 'public.audit_logs'::regclass)
      AND NOT relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Preflight failed: RLS must be enabled on schools, clubs, and audit_logs';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.schools'::regclass
      AND tgname = 'protect_school_verification_columns' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.clubs'::regclass
      AND tgname = 'protect_club_verification_columns' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Preflight failed: verification protection triggers are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('schools', 'clubs')
      AND column_name = 'verification_document_path'
      AND (data_type <> 'text' OR is_nullable <> 'YES')
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing verification_document_path columns must be nullable text';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.schools'::regclass AND polname = 'School owners update profiles'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.clubs'::regclass AND polname = 'Club owners update profiles'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: owner profile update policies are missing';
  END IF;

END;
$$;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('schools', 'clubs', 'audit_logs')
  AND column_name IN ('verification_status', 'verification_notes', 'verification_document_path', 'action', 'entity_type', 'entity_id', 'actor_id', 'old_data', 'new_data', 'metadata', 'created_at')
ORDER BY table_name, ordinal_position;

SELECT table_name, count(*) AS organization_rows
FROM (
  SELECT 'schools' AS table_name FROM public.schools
  UNION ALL
  SELECT 'clubs' FROM public.clubs
) AS organizations
GROUP BY table_name
ORDER BY table_name;

SELECT schemaname, tablename, policyname, cmd, roles
FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN ('schools', 'clubs', 'audit_logs'))
  OR (schemaname = 'storage' AND tablename = 'objects' AND policyname ILIKE '%verification documents%')
ORDER BY schemaname, tablename, policyname;

SELECT
  has_table_privilege('authenticated', 'public.schools', 'UPDATE') AS authenticated_school_update,
  has_table_privilege('authenticated', 'public.clubs', 'UPDATE') AS authenticated_club_update;
