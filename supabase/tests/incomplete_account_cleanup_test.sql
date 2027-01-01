BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(22);

DO $fixture$
DECLARE
  v_province_id uuid := gen_random_uuid();
  v_region_one_id uuid := gen_random_uuid();
  v_region_two_id uuid := gen_random_uuid();
  v_admin_province_id uuid := gen_random_uuid();
  v_super_admin_id uuid := gen_random_uuid();
  v_admin_region_one_id uuid := gen_random_uuid();
  v_admin_region_two_id uuid := gen_random_uuid();
  v_evaluator_id uuid := gen_random_uuid();
  v_regular_user_id uuid := gen_random_uuid();
  v_notification_id uuid;
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'Cleanup Test Province', left(v_province_id::text, 8));
  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES
    (v_region_one_id, 'Cleanup Test Region One', v_province_id),
    (v_region_two_id, 'Cleanup Test Region Two', v_province_id);

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_admin_province_id, 'cleanup-admin-prov-' || left(v_admin_province_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Cleanup Provincial Admin', 'requested_role', 'admin_provinsi', 'whatsapp_number', '6281200000101')),
    (v_super_admin_id, 'cleanup-super-' || left(v_super_admin_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Cleanup Super Admin', 'requested_role', 'super_admin', 'whatsapp_number', '6281200000102')),
    (v_admin_region_one_id, 'cleanup-region-one-' || left(v_admin_region_one_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Cleanup Region One Admin', 'requested_role', 'admin_kab_kota', 'kabupaten_kota_id', v_region_one_id, 'whatsapp_number', '6281200000103')),
    (v_admin_region_two_id, 'cleanup-region-two-' || left(v_admin_region_two_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Cleanup Region Two Admin', 'requested_role', 'admin_kab_kota', 'kabupaten_kota_id', v_region_two_id, 'whatsapp_number', '6281200000104')),
    (v_evaluator_id, 'cleanup-evaluator-' || left(v_evaluator_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Cleanup Evaluator', 'requested_role', 'evaluator')),
    (v_regular_user_id, 'cleanup-regular-' || left(v_regular_user_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Cleanup Regular User', 'requested_role', 'wasit', 'whatsapp_number', '6281200000105'));

  UPDATE public.profiles
  SET kabupaten_kota_id = CASE id
        WHEN v_admin_region_one_id THEN v_region_one_id
        WHEN v_admin_region_two_id THEN v_region_two_id
        ELSE NULL
      END,
      registration_status = 'approved',
      is_profile_complete = true
  WHERE id IN (v_admin_province_id, v_super_admin_id, v_admin_region_one_id, v_admin_region_two_id, v_evaluator_id);
  UPDATE public.profiles
  SET is_profile_complete = false
  WHERE id = v_evaluator_id;

  INSERT INTO public.user_roles (user_id, email, role)
  VALUES
    (v_admin_province_id, 'cleanup-admin-prov-' || left(v_admin_province_id::text, 8) || '@example.test', 'admin_provinsi'),
    (v_super_admin_id, 'cleanup-super-' || left(v_super_admin_id::text, 8) || '@example.test', 'super_admin'),
    (v_admin_region_one_id, 'cleanup-region-one-' || left(v_admin_region_one_id::text, 8) || '@example.test', 'admin_kab_kota'),
    (v_admin_region_two_id, 'cleanup-region-two-' || left(v_admin_region_two_id::text, 8) || '@example.test', 'admin_kab_kota'),
    (v_evaluator_id, 'cleanup-evaluator-' || left(v_evaluator_id::text, 8) || '@example.test', 'evaluator');

  INSERT INTO public.admin_whatsapp_notifications (
    notification_type, entity_id, recipient_phone_hash, recipient_role
  ) VALUES ('account_registration_pending', v_regular_user_id, repeat('a', 64), 'admin_provinsi')
  RETURNING id INTO v_notification_id;
  INSERT INTO public.account_cleanup_audit_logs (
    target_user_id, registration_status, outcome
  ) VALUES (v_regular_user_id, 'pending', 'warned');

  UPDATE public.profiles
  SET incomplete_warned_at = now(),
      incomplete_cleanup_after = now() + interval '7 days',
      incomplete_cleanup_status = 'warned',
      incomplete_cleanup_reason = 'test'
  WHERE id = v_regular_user_id;

  PERFORM set_config('incomplete_cleanup.admin_province_id', v_admin_province_id::text, true);
  PERFORM set_config('incomplete_cleanup.regular_user_id', v_regular_user_id::text, true);
  PERFORM set_config('incomplete_cleanup.evaluator_id', v_evaluator_id::text, true);
  PERFORM set_config('incomplete_cleanup.notification_id', v_notification_id::text, true);
  PERFORM set_config('incomplete_cleanup.region_one_id', v_region_one_id::text, true);
  PERFORM set_config('incomplete_cleanup.region_two_admin_id', v_admin_region_two_id::text, true);
END;
$fixture$;

SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('authenticated', 'public.resolve_admin_whatsapp_recipients(uuid)', 'EXECUTE'),
  'authenticated users cannot resolve private administrator phone numbers'
);
SELECT extensions.ok(
  pg_catalog.has_function_privilege('service_role', 'public.resolve_admin_whatsapp_recipients(uuid)', 'EXECUTE'),
  'service role can resolve administrator notification recipients'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('authenticated', 'public.claim_incomplete_account_warning(uuid)', 'EXECUTE')
  AND pg_catalog.has_function_privilege('service_role', 'public.claim_incomplete_account_warning(uuid)', 'EXECUTE'),
  'only service role can claim an incomplete account warning'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('authenticated', 'public.claim_due_incomplete_account_cleanup(uuid)', 'EXECUTE')
  AND pg_catalog.has_function_privilege('service_role', 'public.claim_due_incomplete_account_cleanup(uuid)', 'EXECUTE'),
  'only service role can claim overdue cleanup'
);
SELECT extensions.is(
  (SELECT count(*) FROM public.resolve_admin_whatsapp_recipients(current_setting('incomplete_cleanup.region_one_id')::uuid)),
  3::bigint,
  'recipient RPC includes province and super admins plus only the matching region admin'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1 FROM public.resolve_admin_whatsapp_recipients(current_setting('incomplete_cleanup.region_one_id')::uuid)
    WHERE user_id = current_setting('incomplete_cleanup.region_two_admin_id')::uuid
  ),
  'recipient RPC excludes administrators from other regions'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('authenticated', 'public.admin_whatsapp_notifications', 'INSERT,UPDATE,DELETE')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.account_cleanup_audit_logs', 'INSERT,UPDATE,DELETE'),
  'authenticated users cannot write outbox or cleanup audit records'
);

SET LOCAL ROLE service_role;
SELECT extensions.is(
  public.claim_incomplete_account_warning(current_setting('incomplete_cleanup.regular_user_id')::uuid),
  true,
  'service role atomically claims the pending warning once'
);
SELECT extensions.is(
  public.claim_incomplete_account_warning(current_setting('incomplete_cleanup.regular_user_id')::uuid),
  false,
  'a second concurrent-style claim cannot claim an active warning'
);
UPDATE public.profiles
SET incomplete_cleanup_claimed_at = now() - interval '16 minutes'
WHERE id = current_setting('incomplete_cleanup.regular_user_id')::uuid;
SELECT extensions.is(
  public.claim_incomplete_account_warning(current_setting('incomplete_cleanup.regular_user_id')::uuid),
  true,
  'an expired warning lease can be reclaimed'
);
SELECT extensions.is(
  public.claim_incomplete_account_warning(current_setting('incomplete_cleanup.evaluator_id')::uuid),
  false,
  'evaluator accounts are excluded from automatic cleanup'
);
UPDATE public.profiles
SET incomplete_cleanup_status = 'warned',
    incomplete_cleanup_claimed_at = NULL,
    incomplete_cleanup_after = now() - interval '1 minute'
WHERE id = current_setting('incomplete_cleanup.regular_user_id')::uuid;
SELECT extensions.is(
  public.claim_due_incomplete_account_cleanup(current_setting('incomplete_cleanup.regular_user_id')::uuid),
  true,
  'service role atomically claims an overdue cleanup'
);
SELECT extensions.is(
  public.claim_due_incomplete_account_cleanup(current_setting('incomplete_cleanup.regular_user_id')::uuid),
  false,
  'a second cleanup claim cannot claim an active cleanup'
);
SELECT extensions.is(
  public.claim_admin_whatsapp_notification(current_setting('incomplete_cleanup.notification_id')::uuid),
  true,
  'a pending administrator WhatsApp outbox row can be claimed'
);
UPDATE public.admin_whatsapp_notifications
SET whatsapp_status = 'sending', last_attempt_at = now() - interval '16 minutes'
WHERE id = current_setting('incomplete_cleanup.notification_id')::uuid;
SELECT extensions.is(
  public.claim_admin_whatsapp_notification(current_setting('incomplete_cleanup.notification_id')::uuid),
  true,
  'an expired sending lease can be reclaimed'
);
SELECT extensions.is(
  public.claim_admin_whatsapp_notification(current_setting('incomplete_cleanup.notification_id')::uuid),
  false,
  'a recent sending claim cannot be duplicated'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('incomplete_cleanup.regular_user_id'), true);
SELECT extensions.is(
  (SELECT count(*) FROM public.admin_whatsapp_notifications),
  0::bigint,
  'ordinary authenticated users cannot read admin WhatsApp outbox rows'
);
SELECT extensions.is(
  (SELECT count(*) FROM public.account_cleanup_audit_logs),
  0::bigint,
  'ordinary authenticated users cannot read cleanup audit rows'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('incomplete_cleanup.admin_province_id'), true);
SELECT extensions.is(
  (SELECT count(*) FROM public.admin_whatsapp_notifications),
  1::bigint,
  'provincial administrators can read admin WhatsApp outbox rows'
);
SELECT extensions.is(
  (SELECT count(*) FROM public.account_cleanup_audit_logs),
  1::bigint,
  'provincial administrators can read cleanup audit rows'
);
RESET ROLE;

UPDATE public.profiles
SET is_profile_complete = true
WHERE id = current_setting('incomplete_cleanup.regular_user_id')::uuid;
SELECT extensions.ok(
  (SELECT incomplete_warned_at IS NULL
      AND incomplete_cleanup_after IS NULL
      AND incomplete_cleanup_status IS NULL
      AND incomplete_cleanup_reason IS NULL
   FROM public.profiles
   WHERE id = current_setting('incomplete_cleanup.regular_user_id')::uuid),
  'completion trigger clears the warning cycle and cleanup deadline'
);

UPDATE public.profiles
SET incomplete_warned_at = now(),
    incomplete_cleanup_after = now() + interval '7 days',
    incomplete_cleanup_status = 'warned',
    incomplete_cleanup_reason = 'test',
    registration_status = 'rejected'
WHERE id = current_setting('incomplete_cleanup.regular_user_id')::uuid;
SELECT extensions.ok(
  (SELECT incomplete_warned_at IS NULL
      AND incomplete_cleanup_after IS NULL
      AND incomplete_cleanup_status IS NULL
      AND incomplete_cleanup_reason IS NULL
      AND auth_cleanup_after > now()
      AND auth_cleanup_after <= now() + interval '25 hours'
   FROM public.profiles
   WHERE id = current_setting('incomplete_cleanup.regular_user_id')::uuid),
  'rejected accounts keep the legacy 24-hour deadline and do not retain a seven-day cycle'
);

SELECT * FROM extensions.finish();
ROLLBACK;