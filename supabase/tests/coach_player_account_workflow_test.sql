BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(12);

DO $fixture$
DECLARE
  v_province_id uuid := gen_random_uuid();
  v_region_id uuid := gen_random_uuid();
  v_school_id uuid := gen_random_uuid();
  v_manager_id uuid := gen_random_uuid();
  v_player_user_id uuid := gen_random_uuid();
  v_unmatched_user_id uuid := gen_random_uuid();
  v_coach_user_id uuid := gen_random_uuid();
  v_player_nik text := lpad((9000000000000000::bigint + floor(random() * 999999999999999)::bigint)::text, 16, '0');
  v_unmatched_nik text := lpad((9000000000000000::bigint + floor(random() * 999999999999999)::bigint)::text, 16, '0');
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'PGTAP Account Workflow Province', 'PAW');
  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES (v_region_id, 'PGTAP Account Workflow Region', v_province_id);
  PERFORM set_config('coach_player_workflow.region_id', v_region_id::text, true);
  PERFORM set_config('coach_player_workflow.school_id', v_school_id::text, true);
  PERFORM set_config('coach_player_workflow.player_nik', v_player_nik, true);
  PERFORM set_config('coach_player_workflow.unmatched_nik', v_unmatched_nik, true);

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_manager_id, 'workflow-manager-' || left(v_manager_id::text, 8) || '@example.test',
      jsonb_build_object('full_name', 'Workflow School Manager', 'kabupaten_kota_id', v_region_id, 'requested_role', 'official_sekolah', 'whatsapp_number', '6281200000011')),
    (v_player_user_id, 'workflow-player-' || left(v_player_user_id::text, 8) || '@example.test',
      jsonb_build_object('full_name', 'Workflow Player', 'kabupaten_kota_id', v_region_id, 'requested_role', 'pemain', 'whatsapp_number', '6281200000012')),
    (v_unmatched_user_id, 'workflow-unmatched-' || left(v_unmatched_user_id::text, 8) || '@example.test',
      jsonb_build_object('full_name', 'Unmatched Player', 'kabupaten_kota_id', v_region_id, 'requested_role', 'pemain', 'whatsapp_number', '6281200000013')),
    (v_coach_user_id, 'workflow-coach-' || left(v_coach_user_id::text, 8) || '@example.test',
      jsonb_build_object('full_name', 'Workflow Coach', 'kabupaten_kota_id', v_region_id, 'requested_role', 'pelatih', 'whatsapp_number', '6281200000014'));

  INSERT INTO public.user_roles (user_id, email, role)
  VALUES (v_manager_id, 'workflow-manager-' || left(v_manager_id::text, 8) || '@example.test', 'official_sekolah');

  UPDATE public.profiles
  SET full_name = 'Workflow School Manager', kabupaten_kota_id = v_region_id,
      registration_status = 'approved', registration_review_status = 'approved',
      is_profile_complete = true, approved_at = now()
  WHERE id = v_manager_id;
  UPDATE public.profiles
  SET full_name = 'Workflow Player', birth_date = current_date - interval '12 years',
      kabupaten_kota_id = v_region_id, requested_role = 'pemain', registration_status = 'approved',
      registration_review_status = 'approved', is_profile_complete = true, approved_at = now()
  WHERE id = v_player_user_id;
  UPDATE public.profiles
  SET full_name = 'Unmatched Player', birth_date = current_date - interval '13 years',
      kabupaten_kota_id = v_region_id, requested_role = 'pemain', registration_status = 'approved',
      registration_review_status = 'approved', is_profile_complete = true, approved_at = now()
  WHERE id = v_unmatched_user_id;
  UPDATE public.profiles
  SET full_name = 'Workflow Coach', birth_date = current_date - interval '35 years',
      kabupaten_kota_id = v_region_id, requested_role = 'pelatih', registration_status = 'pending',
      is_profile_complete = true
  WHERE id = v_coach_user_id;

  INSERT INTO public.registration_submissions (user_id, status, payload)
  VALUES
    (v_player_user_id, 'approved', jsonb_build_object('nik', v_player_nik)),
    (v_unmatched_user_id, 'approved', jsonb_build_object('nik', v_unmatched_nik)),
    (v_coach_user_id, 'draft', '{}'::jsonb);

  INSERT INTO public.schools (id, name, kabupaten_kota_id, owner_user_id, is_verified, verification_status)
  VALUES (v_school_id, 'PGTAP Workflow School', v_region_id, v_manager_id, true, 'verified');
  INSERT INTO public.school_managers (school_id, user_id, is_active)
  VALUES (v_school_id, v_manager_id, true);

  PERFORM set_config('coach_player_workflow.manager_id', v_manager_id::text, true);
  PERFORM set_config('coach_player_workflow.player_user_id', v_player_user_id::text, true);
  PERFORM set_config('coach_player_workflow.unmatched_user_id', v_unmatched_user_id::text, true);
  PERFORM set_config('coach_player_workflow.coach_user_id', v_coach_user_id::text, true);
END;
$fixture$;

SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('authenticated', 'public.registration_submissions', 'UPDATE'),
  'authenticated users cannot bypass registration submission RPC validation'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('authenticated', 'public.registration_documents', 'INSERT'),
  'authenticated users cannot bypass registration document RPC validation'
);

SELECT set_config('request.jwt.claim.sub', current_setting('coach_player_workflow.coach_user_id'), true);
SELECT extensions.throws_ok(
  $$UPDATE public.registration_submissions SET status = 'submitted' WHERE user_id = current_setting('coach_player_workflow.coach_user_id')::uuid$$,
  'P0001', 'INCOMPLETE_REGISTRATION:COACH_NIK',
  'coach submission requires a valid 16 digit NIK'
);
SELECT extensions.lives_ok(
  $$UPDATE public.registration_submissions SET status = 'submitted', payload = '{"nik":"1234567890123456"}'::jsonb WHERE user_id = current_setting('coach_player_workflow.coach_user_id')::uuid$$,
  'a valid coach NIK in the canonical payload passes the submission identity gate'
);

SELECT set_config('request.jwt.claim.sub', current_setting('coach_player_workflow.manager_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$SELECT set_config(
    'coach_player_workflow.player_id',
    public.register_player_for_organization_rpc(
      'school'::text, current_setting('coach_player_workflow.school_id')::uuid,
      current_setting('coach_player_workflow.player_nik')::text, NULL::text,
      'Workflow Player'::text, NULL::text, 'M'::text, 'Makassar'::text,
      (current_date - interval '12 years')::date, NULL::text,
      NULL::integer, NULL::integer, NULL::text, 'flank'::text
    )::text, false
  )$$,
  'school manager can create the roster record used for account affiliation'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', current_setting('coach_player_workflow.player_user_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$SELECT set_config(
    'coach_player_workflow.request_id',
    public.create_affiliation_request_rpc(
      'player'::text, 'school'::text, NULL::uuid, current_setting('coach_player_workflow.school_id')::uuid, NULL::text
    )::text, false
  )$$,
  'approved player can request the matching registered school'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', current_setting('coach_player_workflow.manager_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$SELECT public.respond_affiliation_request_rpc(
    current_setting('coach_player_workflow.request_id')::uuid, 'accepted'
  )$$,
  'school acceptance links the verified account to its existing roster record'
);
RESET ROLE;

SELECT extensions.is(
  (SELECT user_id FROM public.players WHERE id = current_setting('coach_player_workflow.player_id')::uuid),
  current_setting('coach_player_workflow.player_user_id')::uuid,
  'accepted affiliation links the player account by NIK and matching identity'
);
SELECT extensions.is(
  (SELECT status FROM public.affiliation_requests WHERE id = current_setting('coach_player_workflow.request_id')::uuid),
  'accepted'::text,
  'the matching affiliation request is marked accepted'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', current_setting('coach_player_workflow.unmatched_user_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$SELECT set_config(
    'coach_player_workflow.unmatched_request_id',
    public.create_affiliation_request_rpc(
      'player'::text, 'school'::text, NULL::uuid, current_setting('coach_player_workflow.school_id')::uuid, NULL::text
    )::text, false
  )$$,
  'player without a roster row can submit a request for review'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', current_setting('coach_player_workflow.manager_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT public.respond_affiliation_request_rpc(
    current_setting('coach_player_workflow.unmatched_request_id')::uuid, 'accepted'
  )$$,
  'P0001', 'PLAYER_RECORD_NOT_FOUND_FOR_AFFILIATION',
  'acceptance fails clearly when there is no matching roster record'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT status FROM public.affiliation_requests WHERE id = current_setting('coach_player_workflow.unmatched_request_id')::uuid),
  'pending'::text,
  'failed linking rolls back the accepted state'
);

SELECT * FROM extensions.finish();
ROLLBACK;