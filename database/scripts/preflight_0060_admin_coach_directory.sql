DO $preflight$
DECLARE
  v_missing text[];
BEGIN
  WITH required_columns(table_name, column_name) AS (
    VALUES
      ('tournament_official_directory', 'id'),
      ('tournament_official_directory', 'full_name'),
      ('tournament_official_directory', 'phone'),
      ('tournament_official_directory', 'license_type'),
      ('tournament_official_directory', 'license_number'),
      ('tournament_official_directory', 'is_active'),
      ('tournament_official_directory', 'created_at'),
      ('tournament_official_directory', 'updated_at'),
      ('organization_official_affiliations', 'official_id'),
      ('organization_official_affiliations', 'school_id'),
      ('organization_official_affiliations', 'club_id'),
      ('organization_official_affiliations', 'role'),
      ('organization_official_affiliations', 'is_active'),
      ('schools', 'id'),
      ('schools', 'name'),
      ('schools', 'kabupaten_kota_id'),
      ('clubs', 'id'),
      ('clubs', 'name'),
      ('clubs', 'kabupaten_kota_id'),
      ('kabupaten_kota', 'id'),
      ('kabupaten_kota', 'name')
  )
  SELECT array_agg(required_columns.table_name || '.' || required_columns.column_name ORDER BY required_columns.table_name, required_columns.column_name)
  INTO v_missing
  FROM required_columns
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = required_columns.table_name
      AND column_name = required_columns.column_name
  );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: missing or mismatched columns: %', array_to_string(v_missing, ', ');
  END IF;

  IF to_regtype('public.app_role') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required role or region authorization helpers are missing';
  END IF;
END;
$preflight$;

SELECT 'Preflight dependencies and authorization helpers are present' AS result;