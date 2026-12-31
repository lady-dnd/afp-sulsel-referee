DO $$
BEGIN
  IF to_regclass('public.app_banners') IS NULL THEN
    RAISE EXCEPTION 'BANNER_PREFLIGHT_BLOCKED: public.app_banners is missing';
  END IF;
  IF to_regclass('public.app_banner_interactions') IS NULL THEN
    RAISE EXCEPTION 'BANNER_PREFLIGHT_BLOCKED: public.app_banner_interactions is missing';
  END IF;
  IF to_regprocedure('public.get_active_banners(text,uuid,text)') IS NULL
    OR to_regprocedure('public.record_banner_metric(uuid,text)') IS NULL
    OR to_regprocedure('public.review_banner(uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'BANNER_PREFLIGHT_BLOCKED: expected banner RPCs are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_enum e
    WHERE e.enumtypid = 'public.app_role'::regtype
      AND e.enumlabel = 'manajer_klub'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_enum e
    WHERE e.enumtypid = 'public.app_role'::regtype
      AND e.enumlabel = 'official_sekolah'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_enum e
    WHERE e.enumtypid = 'public.app_role'::regtype
      AND e.enumlabel = 'pelatih'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_enum e
    WHERE e.enumtypid = 'public.app_role'::regtype
      AND e.enumlabel = 'pemantau'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_enum e
    WHERE e.enumtypid = 'public.app_role'::regtype
      AND e.enumlabel = 'pemain'
  ) THEN
    RAISE EXCEPTION 'BANNER_PREFLIGHT_BLOCKED: organization roles are missing from app_role';
  END IF;
END;
$$;

SELECT
  count(*) AS banner_rows,
  count(*) FILTER (WHERE cardinality(target_roles) > 0 AND NOT (target_roles <@ ARRAY[
    'super_admin', 'admin_provinsi', 'admin_kab_kota', 'panitia', 'wasit',
    'evaluator', 'manajer_klub', 'official_sekolah', 'pelatih', 'pemantau', 'pemain'
  ]::text[])) AS rows_with_unknown_target_roles,
  count(*) FILTER (WHERE start_at IS NOT NULL AND end_at IS NOT NULL AND end_at <= start_at) AS rows_with_invalid_schedule,
  count(*) FILTER (WHERE category = 'sponsorship' AND NULLIF(btrim(sponsor_label), '') IS NULL) AS sponsorship_rows_without_label,
  count(*) FILTER (WHERE is_sponsor IS DISTINCT FROM (category = 'sponsorship')) AS rows_with_sponsor_flag_mismatch,
  count(*) FILTER (WHERE (cta_label IS NULL) <> (cta_url IS NULL)) AS rows_with_incomplete_cta,
  count(*) FILTER (WHERE desktop_image_path IS NOT NULL AND desktop_image_path NOT LIKE owner_id::text || '/' || id::text || '/%') AS rows_with_unexpected_desktop_path,
  count(*) FILTER (WHERE mobile_image_path IS NOT NULL AND mobile_image_path NOT LIKE owner_id::text || '/' || id::text || '/%') AS rows_with_unexpected_mobile_path
FROM public.app_banners;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'app-banners';

SELECT policyname, permissive, roles, cmd
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage' AND tablename = 'objects'
  AND policyname ILIKE '%banner%'
ORDER BY policyname;