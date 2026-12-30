-- Read-only verification for database/migrations/0077_organization_verification_resubmission.sql.
DO $$
BEGIN
  IF to_regprocedure('public.get_my_organization_summary_v2_rpc(text)') IS NULL
    OR to_regprocedure('public.get_my_organization_verification_history_rpc(text,uuid)') IS NULL
    OR to_regprocedure('public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)') IS NULL
    OR to_regprocedure('public.set_entity_verification_status(text,uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Verification failed: one or more organization RPCs are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.schools'::regclass
      AND tgname = 'schools_log_verification_change' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.clubs'::regclass
      AND tgname = 'clubs_log_verification_change' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Verification failed: organization history triggers are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
      AND polname = 'Organization managers read own verification documents'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
      AND polname = 'Organization managers upload rejected verification documents'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'storage.objects'::regclass
      AND polname = 'Organization uploader removes own verification documents'
  ) THEN
    RAISE EXCEPTION 'Verification failed: private organization-document policies are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'organization-verification'
      AND public = false
      AND file_size_limit = 5242880
      AND allowed_mime_types = ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[]
  ) THEN
    RAISE EXCEPTION 'Verification failed: private organization-verification bucket has unexpected settings';
  END IF;

  IF has_table_privilege('authenticated', 'public.schools', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.clubs', 'UPDATE') THEN
    RAISE EXCEPTION 'Verification failed: authenticated retains unrestricted organization UPDATE';
  END IF;

  IF NOT has_column_privilege('authenticated', 'public.schools', 'address', 'UPDATE')
    OR NOT has_column_privilege('authenticated', 'public.clubs', 'address', 'UPDATE') THEN
    RAISE EXCEPTION 'Verification failed: profile-only UPDATE grants are missing';
  END IF;

  IF has_column_privilege('authenticated', 'public.schools', 'npsn', 'UPDATE')
    OR has_column_privilege('authenticated', 'public.clubs', 'code', 'UPDATE')
    OR has_column_privilege('authenticated', 'public.schools', 'verification_status', 'UPDATE')
    OR has_column_privilege('authenticated', 'public.clubs', 'verification_status', 'UPDATE') THEN
    RAISE EXCEPTION 'Verification failed: authenticated can directly edit organization identity or status';
  END IF;

  IF position('verification_status text' IN pg_get_function_result(
      'public.get_my_organization_summary_v2_rpc(text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Verification failed: owner summary does not expose explicit verification_status';
  END IF;

  IF position('A rejection reason is required' IN pg_get_functiondef(
      'public.set_entity_verification_status(text,uuid,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Verification failed: rejection notes are not enforced by the decision RPC';
  END IF;

  IF position('Only rejected schools can be resubmitted' IN pg_get_functiondef(
      'public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)'::regprocedure)) = 0
    OR position('Only rejected clubs can be resubmitted' IN pg_get_functiondef(
      'public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Verification failed: resubmission is not limited to rejected organizations';
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('schools', 'clubs')
  AND column_name = 'verification_document_path'
ORDER BY table_name;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'organization-verification';

SELECT
  has_function_privilege('authenticated', 'public.get_my_organization_summary_v2_rpc(text)', 'EXECUTE') AS summary_authenticated,
  has_function_privilege('anon', 'public.get_my_organization_summary_v2_rpc(text)', 'EXECUTE') AS summary_anon,
  has_function_privilege('authenticated', 'public.get_my_organization_verification_history_rpc(text,uuid)', 'EXECUTE') AS history_authenticated,
  has_function_privilege('anon', 'public.get_my_organization_verification_history_rpc(text,uuid)', 'EXECUTE') AS history_anon,
  has_function_privilege('authenticated', 'public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)', 'EXECUTE') AS resubmit_authenticated,
  has_function_privilege('anon', 'public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)', 'EXECUTE') AS resubmit_anon;

SELECT action, count(*) AS audit_rows
FROM public.audit_logs
WHERE entity_type IN ('school', 'club')
  AND action LIKE 'organization_verification_%'
GROUP BY action
ORDER BY action;
