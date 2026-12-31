DO $$
DECLARE
  v_banners_rls boolean;
  v_interactions_rls boolean;
  v_trigger_count integer;
  v_security_definer boolean;
  v_search_path boolean;
  v_internal_writes_rls boolean;
BEGIN
  SELECT c.relrowsecurity INTO v_banners_rls
  FROM pg_catalog.pg_class c WHERE c.oid = 'public.app_banners'::regclass;
  SELECT c.relrowsecurity INTO v_interactions_rls
  FROM pg_catalog.pg_class c WHERE c.oid = 'public.app_banner_interactions'::regclass;
  SELECT count(*) INTO v_trigger_count
  FROM pg_catalog.pg_trigger t
  WHERE t.tgrelid = 'public.app_banners'::regclass
    AND t.tgname = 'enforce_app_banner_write_boundaries'
    AND NOT t.tgisinternal;
  SELECT p.prosecdef, COALESCE(p.proconfig @> ARRAY['search_path=public'], false)
    INTO v_security_definer, v_search_path
  FROM pg_catalog.pg_proc p
  WHERE p.oid = 'public.get_active_banners(text,uuid,text)'::regprocedure;

  IF NOT COALESCE(v_banners_rls, false) OR NOT COALESCE(v_interactions_rls, false) THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: RLS is not enabled';
  END IF;
  IF v_trigger_count <> 1 THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: write-boundary trigger is missing';
  END IF;
  IF NOT COALESCE(v_security_definer, false) OR NOT COALESCE(v_search_path, false) THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: active-banner RPC security settings are incorrect';
  END IF;
  IF to_regclass('public.app_banner_internal_writes') IS NULL THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: internal write marker table is missing';
  END IF;
  SELECT c.relrowsecurity INTO v_internal_writes_rls
  FROM pg_catalog.pg_class c WHERE c.oid = 'public.app_banner_internal_writes'::regclass;
  IF NOT COALESCE(v_internal_writes_rls, false)
    OR has_table_privilege('anon', 'public.app_banner_internal_writes', 'SELECT')
    OR has_table_privilege('authenticated', 'public.app_banner_internal_writes', 'SELECT')
    OR has_table_privilege('authenticated', 'public.app_banner_internal_writes', 'INSERT') THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: internal write marker table is exposed to client roles';
  END IF;
  IF to_regprocedure('public.banner_audience_matches(boolean,text[],uuid[],uuid)') IS NULL
    OR to_regprocedure('public.can_read_banner_media(text)') IS NULL
    OR to_regprocedure('public.record_banner_metric(uuid,text,text)') IS NULL
    OR to_regprocedure('public.set_banner_delivery_status(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: one or more hardened RPCs are missing';
  END IF;
  IF pg_catalog.has_function_privilege('anon', 'public.record_banner_metric(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: anon can execute the legacy metric RPC';
  END IF;
  IF NOT pg_catalog.has_function_privilege('authenticated', 'public.record_banner_metric(uuid,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: authenticated metric RPC grant is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies p
    WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
      AND p.policyname = 'Banner audiences and managers read media'
  ) THEN
    RAISE EXCEPTION 'BANNER_VERIFY_FAILED: scoped banner storage policy is missing';
  END IF;
END;
$$;

SELECT
  pg_catalog.has_function_privilege('anon', 'public.get_active_banners(text,uuid,text)', 'EXECUTE') AS anon_can_query_public_banners,
  pg_catalog.has_function_privilege('anon', 'public.can_read_banner_media(text)', 'EXECUTE') AS anon_can_request_storage_policy_check,
  pg_catalog.has_function_privilege('authenticated', 'public.review_banner(uuid,text,text)', 'EXECUTE') AS authenticated_can_request_review,
  pg_catalog.has_function_privilege('authenticated', 'public.set_banner_delivery_status(uuid,text)', 'EXECUTE') AS authenticated_can_request_delivery_status,
  (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.app_banner_internal_writes'::regclass) AS internal_writes_rls_enabled,
  pg_catalog.has_table_privilege('authenticated', 'public.app_banner_internal_writes', 'SELECT') AS authenticated_can_read_internal_writes;