-- Read-only verification for database/migrations/0037_event_organizer_account_link.sql.
SELECT
  has_function_privilege('authenticated', search_oid, 'EXECUTE') AS authenticated_can_search,
  NOT has_function_privilege('anon', search_oid, 'EXECUTE') AS anon_cannot_search,
  position('Only Admin Provinsi may search event organizers' IN pg_get_functiondef(search_oid)) > 0 AS search_checks_admin,
  position('panitia' IN pg_get_functiondef(search_oid)) > 0 AS search_filters_panitia,
  position('Admin Provinsi must select a panitia organizer' IN pg_get_functiondef(trigger_oid)) > 0 AS trigger_requires_organizer,
  position('Only Admin Provinsi may assign an event organizer' IN pg_get_functiondef(trigger_oid)) > 0 AS trigger_restricts_assignment,
  position('profile.deleted_at IS NULL' IN pg_get_functiondef(trigger_oid)) > 0 AS trigger_rejects_inactive_accounts,
  position('organizer_user_id' IN coalesce((
    SELECT pg_catalog.pg_get_expr(policy.polqual, policy.polrelid)
      || coalesce(' ' || pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid), '')
    FROM pg_catalog.pg_policy AS policy
    WHERE policy.oid = contact_policy_oid
  ), '')) > 0 AS contacts_visible_to_organizer,
  position('organizer_user_id' IN coalesce((
    SELECT pg_catalog.pg_get_expr(policy.polqual, policy.polrelid)
      || coalesce(' ' || pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid), '')
    FROM pg_catalog.pg_policy AS policy
    WHERE policy.oid = document_policy_oid
  ), '')) > 0 AS documents_visible_to_organizer
FROM (
  SELECT
    'public.search_event_organizers(text)'::regprocedure AS search_oid,
    'public.validate_event_organizer()'::regprocedure AS trigger_oid,
    (
      SELECT oid FROM pg_catalog.pg_policy
      WHERE polrelid = 'public.event_applicant_contacts'::regclass
        AND polname = 'Admins and event creators can view applicant contacts'
    ) AS contact_policy_oid,
    (
      SELECT oid FROM pg_catalog.pg_policy
      WHERE polrelid = 'public.issued_documents'::regclass
        AND polname = 'Event creators can view their event issued documents'
    ) AS document_policy_oid
) AS objects;

SELECT
  EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'events'
      AND column_name = 'organizer_user_id'
      AND data_type = 'uuid'
      AND is_nullable = 'YES'
  ) AS organizer_column_is_nullable_uuid,
  EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.events'::regclass
      AND conname = 'events_organizer_user_id_fkey'
      AND contype = 'f'
  ) AS organizer_profile_fk_exists,
  EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.events'::regclass
      AND tgname = 'validate_event_organizer'
      AND NOT tgisinternal
  ) AS organizer_validation_trigger_exists,
  to_regclass('public.idx_events_organizer_user_id') IS NOT NULL AS organizer_lookup_index_exists;