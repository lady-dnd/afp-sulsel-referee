-- Read-only metadata verification after approved staging/local deployment.
-- Does not select account values, honor amounts, proof paths, or personal data.

BEGIN READ ONLY;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'profiles' AND column_name IN ('bank_name', 'bank_account_number', 'bank_account_holder'))
    OR (table_name = 'honors' AND column_name IN (
      'transfer_reference', 'payment_reference', 'transfer_proof_url', 'transfer_date',
      'disbursement_notes', 'verification_notes', 'disbursed_at', 'disbursed_by'
    ))
  )
ORDER BY table_name, ordinal_position;

SELECT
  has_table_privilege('anon', 'public.profiles', 'SELECT') AS anon_can_select_all_profile_columns,
  has_table_privilege('authenticated', 'public.profiles', 'SELECT') AS authenticated_can_select_all_profile_columns,
  has_column_privilege('authenticated', 'public.profiles', 'full_name', 'SELECT') AS authenticated_can_read_profile_name,
  has_column_privilege('authenticated', 'public.profiles', 'bank_account_number', 'SELECT') AS authenticated_can_read_bank_account,
  has_column_privilege('authenticated', 'public.profiles', 'bank_account_number', 'UPDATE') AS authenticated_can_update_bank_account,
  has_column_privilege('anon', 'public.profiles', 'bank_account_number', 'SELECT') AS anon_can_read_bank_account;

SELECT c.relname AS table_name, c.relrowsecurity AS row_level_security_enabled
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname = 'honor_status_notification_outbox';

SELECT schemaname, tablename, policyname, cmd, roles
FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN ('honors', 'honor_status_notification_outbox'))
   OR (schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'Honor %')
ORDER BY schemaname, tablename, policyname;

SELECT
  has_table_privilege('anon', 'public.honor_status_notification_outbox', 'SELECT,INSERT,UPDATE,DELETE') AS anon_can_access_outbox,
  has_table_privilege('authenticated', 'public.honor_status_notification_outbox', 'SELECT,INSERT,UPDATE,DELETE') AS authenticated_can_access_outbox,
  has_table_privilege('service_role', 'public.honor_status_notification_outbox', 'SELECT,INSERT,UPDATE,DELETE') AS service_role_can_access_outbox;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'honor-proofs';

SELECT trigger_name, event_manipulation
FROM information_schema.triggers
WHERE event_object_schema = 'public'
  AND (
    (event_object_table = 'profiles' AND trigger_name = 'protect_profile_bank_fields_trigger')
    OR (event_object_table = 'honors' AND trigger_name IN (
      'validate_honor_status_transition_trigger',
      'enqueue_honor_status_notifications_trigger',
      'log_honor_status_change_trigger'
    ))
  )
ORDER BY event_object_table, trigger_name;

ROLLBACK;