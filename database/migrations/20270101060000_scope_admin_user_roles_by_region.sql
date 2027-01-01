BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.user_roles') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: profiles or user_roles is missing';
  END IF;
  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required role or regional authorization helpers are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'kabupaten_kota_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_roles'
      AND column_name IN ('user_id', 'role')
    GROUP BY table_name
    HAVING count(*) = 2
  ) THEN
    RAISE EXCEPTION 'Preflight failed: regional profile or role columns are missing';
  END IF;
END;
$preflight$;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can view all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admin provinsi can manage user_roles" ON public.user_roles;
DROP POLICY IF EXISTS user_roles_province_manage ON public.user_roles;
DROP POLICY IF EXISTS user_roles_regional_select ON public.user_roles;
DROP POLICY IF EXISTS user_roles_regional_insert ON public.user_roles;
DROP POLICY IF EXISTS user_roles_regional_delete ON public.user_roles;

CREATE POLICY user_roles_province_manage
  ON public.user_roles FOR ALL TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
  )
  WITH CHECK (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
  );

CREATE POLICY user_roles_regional_select
  ON public.user_roles FOR SELECT TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS target_profile
      WHERE target_profile.id = user_roles.user_id
        AND target_profile.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
    )
  );

CREATE POLICY user_roles_regional_insert
  ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND role IN (
      'wasit'::public.app_role,
      'panitia'::public.app_role,
      'manajer_klub'::public.app_role,
      'official_sekolah'::public.app_role
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS target_profile
      WHERE target_profile.id = user_roles.user_id
        AND target_profile.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
    )
  );

CREATE POLICY user_roles_regional_delete
  ON public.user_roles FOR DELETE TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND role IN (
      'wasit'::public.app_role,
      'panitia'::public.app_role,
      'manajer_klub'::public.app_role,
      'official_sekolah'::public.app_role
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS target_profile
      WHERE target_profile.id = user_roles.user_id
        AND target_profile.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
    )
  );

COMMIT;
