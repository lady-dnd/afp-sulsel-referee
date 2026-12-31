BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(12);

DO $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_email text;
BEGIN
  v_email := 'registration-resumable-' || left(v_user_id::text, 8) || '@example.test';
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES (
    v_user_id,
    v_email,
    jsonb_build_object(
      'full_name', 'PGTAP Resumable Registration',
      'requested_role', 'wasit',
      'whatsapp_number', '6281200000011'
    )
  );
  PERFORM set_config('registration_resumable.user_id', v_user_id::text, true);
END;
$$;

SELECT extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.save_registration_onboarding_payload(jsonb)', 'EXECUTE'),
  'authenticated users can save onboarding payloads'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.save_registration_onboarding_payload(jsonb)', 'EXECUTE'),
  'anonymous users cannot save onboarding payloads'
);

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('registration_resumable.user_id'), true);

SELECT extensions.lives_ok(
  $$SELECT public.save_registration_onboarding_payload('{"step":"first"}'::jsonb)$$,
  'a pending account can save its first draft'
);
SELECT extensions.is(
  (SELECT payload FROM public.registration_submissions WHERE user_id = auth.uid()),
  '{"step":"first"}'::jsonb,
  'the first payload is persisted'
);
SELECT extensions.is(
  (SELECT status FROM public.registration_submissions WHERE user_id = auth.uid()),
  'draft'::text,
  'the initial submission remains a draft'
);
SELECT extensions.lives_ok(
  $$SELECT public.save_registration_onboarding_payload('{"step":"updated"}'::jsonb)$$,
  'a draft payload can be updated'
);
SELECT extensions.is(
  (SELECT payload FROM public.registration_submissions WHERE user_id = auth.uid()),
  '{"step":"updated"}'::jsonb,
  'the latest draft payload replaces the earlier payload'
);

RESET ROLE;
UPDATE public.registration_submissions
SET status = 'needs_revision'
WHERE user_id = current_setting('registration_resumable.user_id')::uuid;
SET LOCAL ROLE authenticated;

SELECT extensions.lives_ok(
  $$SELECT public.save_registration_onboarding_payload('{"step":"revised"}'::jsonb)$$,
  'a needs-revision submission can be resumed'
);
SELECT extensions.is(
  (SELECT payload FROM public.registration_submissions WHERE user_id = auth.uid()),
  '{"step":"revised"}'::jsonb,
  'the revised payload is persisted'
);

RESET ROLE;
UPDATE public.registration_submissions
SET status = 'submitted', submitted_at = now()
WHERE user_id = current_setting('registration_resumable.user_id')::uuid;
UPDATE public.profiles
SET registration_review_status = 'submitted'
WHERE id = current_setting('registration_resumable.user_id')::uuid;
SET LOCAL ROLE authenticated;

SELECT extensions.throws_ok(
  $$SELECT public.save_registration_onboarding_payload('{"step":"late"}'::jsonb)$$,
  'P0001', 'REGISTRATION_ALREADY_SUBMITTED',
  'a submitted registration cannot be changed through the save RPC'
);
SELECT extensions.is(
  public.submit_registration_review(),
  true,
  'resubmitting an already-submitted registration is an idempotent success'
);
SELECT extensions.is(
  (SELECT status FROM public.registration_submissions WHERE user_id = auth.uid()),
  'submitted'::text,
  'an idempotent submit leaves the submission state unchanged'
);

SELECT * FROM extensions.finish();
ROLLBACK;
