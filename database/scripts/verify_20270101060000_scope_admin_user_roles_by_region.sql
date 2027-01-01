BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = '';

DO $verify$
DECLARE
  v_policy_count integer;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.user_roles'::regclass) THEN
    RAISE EXCEPTION 'Verification failed: RLS is disabled on user_roles';
  END IF;
  SELECT count(*) INTO v_policy_count
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public' AND tablename = 'user_roles'
    AND policyname IN (
      'user_roles_province_manage',
      'user_roles_regional_select',
      'user_roles_regional_insert',
      'user_roles_regional_delete'
    );
  IF v_policy_count <> 4 THEN RAISE EXCEPTION 'Verification failed: scoped role policies are incomplete'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename = 'user_roles'
      AND policyname IN ('Admins can manage roles', 'Admins can view all roles', 'Admin provinsi can manage user_roles')
  ) THEN RAISE EXCEPTION 'Verification failed: legacy broad user_roles policies remain'; END IF;
END;
$verify$;

ROLLBACK;
