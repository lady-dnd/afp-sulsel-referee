BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(5);

DO $fixture$
DECLARE
  v_province_id uuid := gen_random_uuid();
  v_region_id uuid := gen_random_uuid();
  v_coach_id uuid := gen_random_uuid();
  v_observer_id uuid := gen_random_uuid();
  v_player_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'Registration Review Test Province', left(v_province_id::text, 8));
  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES (v_region_id, 'Registration Review Test Region', v_province_id);

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_coach_id, 'review-coach-' || left(v_coach_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Review Test Coach', 'requested_role', 'pelatih', 'whatsapp_number', '6281200000021')),
    (v_observer_id, 'review-observer-' || left(v_observer_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Review Test Observer', 'requested_role', 'pemantau', 'whatsapp_number', '6281200000022')),
    (v_player_id, 'review-player-' || left(v_player_id::text, 8) || '@example.test', jsonb_build_object('full_name', 'Review Test Player', 'requested_role', 'pemain', 'whatsapp_number', '6281200000023'));

  UPDATE public.profiles
  SET full_name = CASE id
        WHEN v_coach_id THEN 'Review Test Coach'
        WHEN v_observer_id THEN 'Review Test Observer'
        ELSE 'Review Test Player'
      END,
      birth_date = current_date - interval '30 years',
      kabupaten_kota_id = v_region_id,
      requested_role = CASE id
        WHEN v_coach_id THEN 'pelatih'
        WHEN v_observer_id THEN 'pemantau'
        ELSE 'pemain'
      END,
      registration_status = 'pending',
      is_profile_complete = true,
      profile_photo_url = 'https://example.test/profile.jpg',
      ktp_photo_url = 'https://example.test/ktp.jpg'
  WHERE id IN (v_coach_id, v_observer_id, v_player_id);

  INSERT INTO public.registration_submissions (user_id, status, payload)
  VALUES
    (v_coach_id, 'draft', '{"nik":"1234567890123456"}'::jsonb),
    (v_observer_id, 'draft', '{}'::jsonb),
    (v_player_id, 'draft', '{"nik":"1234567890123457","birth_place":"Makassar","primary_position":"flank"}'::jsonb);

  PERFORM set_config('registration_review_role.coach_id', v_coach_id::text, true);
  PERFORM set_config('registration_review_role.observer_id', v_observer_id::text, true);
  PERFORM set_config('registration_review_role.player_id', v_player_id::text, true);
END;
$fixture$;

SELECT extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.submit_registration_review()', 'EXECUTE'),
  'authenticated users can invoke the submit review RPC'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.submit_registration_review()', 'EXECUTE'),
  'anonymous users cannot invoke the submit review RPC'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('registration_review_role.coach_id'), true);
SELECT extensions.throws_ok(
  $$SELECT public.submit_registration_review()$$,
  'P0001', 'INCOMPLETE_REGISTRATION:COACH_CREDENTIAL',
  'coach submission reaches coach credential validation'
);

SELECT set_config('request.jwt.claim.sub', current_setting('registration_review_role.observer_id'), true);
SELECT extensions.throws_ok(
  $$SELECT public.submit_registration_review()$$,
  'P0001', 'INCOMPLETE_REGISTRATION:OBSERVER_ASSIGNMENT',
  'observer submission reaches observer assignment validation'
);

SELECT set_config('request.jwt.claim.sub', current_setting('registration_review_role.player_id'), true);
SELECT extensions.throws_ok(
  $$SELECT public.submit_registration_review()$$,
  'P0001', 'INCOMPLETE_REGISTRATION:PLAYER_IDENTITY_DOCUMENT',
  'player submission reaches player identity document validation'
);

SELECT * FROM extensions.finish();
ROLLBACK;