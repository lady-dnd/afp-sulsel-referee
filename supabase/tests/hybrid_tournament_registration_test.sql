-- pgTAP role-matrix test for the hybrid tournament and player workflow migrations.
-- Run only on an isolated test database after drafts 0055, 0056, and 0059 are applied.
-- All synthetic auth, event, school, player, and team rows roll back at the end.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(16);

DO $fixture$
DECLARE
  v_province_id uuid := pg_catalog.gen_random_uuid();
  v_region_id uuid := pg_catalog.gen_random_uuid();
  v_other_region_id uuid := pg_catalog.gen_random_uuid();
  v_event_id uuid := pg_catalog.gen_random_uuid();
  v_organizer_category_id uuid := pg_catalog.gen_random_uuid();
  v_manager_category_id uuid := pg_catalog.gen_random_uuid();
  v_local_school_id uuid := pg_catalog.gen_random_uuid();
  v_remote_school_id uuid := pg_catalog.gen_random_uuid();
  v_actor record;
  v_actor_id uuid;
  v_email text;
  v_organizer_id uuid;
  v_other_panitia_id uuid;
  v_province_admin_id uuid;
  v_region_admin_id uuid;
  v_school_manager_id uuid;
  v_player_id uuid;
  v_player_nik text;
  v_player_ids uuid[] := ARRAY[]::uuid[];
  v_player_index integer;
  v_roster jsonb;
  v_officials jsonb := pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'role', 'HEAD_COACH', 'full_name', 'Pelatih Hybrid', 'phone', '620000000001',
      'id_card_number', 'HYBRID-KTP-COACH', 'license_type', 'FFI', 'license_number', 'HYBRID-001'
    ),
    pg_catalog.jsonb_build_object(
      'role', 'TEAM_MANAGER', 'full_name', 'Manager Peserta', 'phone', '620000000002'
    )
  );
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'PGTAP Hybrid Province', 'PH');
  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES
    (v_region_id, 'PGTAP Hybrid Local Region', v_province_id),
    (v_other_region_id, 'PGTAP Hybrid Remote Region', v_province_id);

  FOR v_actor IN
    SELECT actor_data.actor_key, actor_data.actor_role
    FROM (VALUES
      ('organizer', 'panitia'::public.app_role),
      ('other_panitia', 'panitia'::public.app_role),
      ('province_admin', 'admin_provinsi'::public.app_role),
      ('region_admin', 'admin_kab_kota'::public.app_role),
      ('school_manager', 'official_sekolah'::public.app_role)
    ) AS actor_data(actor_key, actor_role)
  LOOP
    v_actor_id := pg_catalog.gen_random_uuid();
    v_email := pg_catalog.format('hybrid-%s-%s@example.test', v_actor.actor_key, pg_catalog.left(v_actor_id::text, 8));
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      v_actor_id,
      v_email,
      pg_catalog.jsonb_build_object(
        'full_name', pg_catalog.format('PGTAP Hybrid %s', v_actor.actor_key),
        'kabupaten_kota_id', v_region_id::text,
        'requested_role', v_actor.actor_role::text
      )
    );
    INSERT INTO public.user_roles (user_id, email, role)
    VALUES (v_actor_id, v_email, v_actor.actor_role);
    PERFORM pg_catalog.set_config(pg_catalog.format('hybrid_fixture.%s_id', v_actor.actor_key), v_actor_id::text, true);
  END LOOP;

  v_organizer_id := current_setting('hybrid_fixture.organizer_id')::uuid;
  v_other_panitia_id := current_setting('hybrid_fixture.other_panitia_id')::uuid;
  v_province_admin_id := current_setting('hybrid_fixture.province_admin_id')::uuid;
  v_region_admin_id := current_setting('hybrid_fixture.region_admin_id')::uuid;
  v_school_manager_id := current_setting('hybrid_fixture.school_manager_id')::uuid;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_province_admin_id::text, true);
  UPDATE public.profiles
  SET registration_status = 'approved',
      approved_at = pg_catalog.now(),
      approved_by = v_province_admin_id,
      is_active = true
  WHERE id IN (v_organizer_id, v_other_panitia_id, v_province_admin_id, v_region_admin_id, v_school_manager_id);

  INSERT INTO public.schools (id, name, npsn, kabupaten_kota_id, owner_user_id, is_verified)
  VALUES
    (v_local_school_id, 'PGTAP Hybrid Local School', 'HYB-' || pg_catalog.left(v_local_school_id::text, 8), v_region_id, v_school_manager_id, true),
    (v_remote_school_id, 'PGTAP Hybrid Remote School', 'HYB-' || pg_catalog.left(v_remote_school_id::text, 8), v_other_region_id, v_school_manager_id, true);
  INSERT INTO public.school_managers (school_id, user_id, is_active)
  VALUES
    (v_local_school_id, v_school_manager_id, true),
    (v_remote_school_id, v_school_manager_id, true);

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_organizer_id::text, true);
  INSERT INTO public.events (
    id, name, date, status, kabupaten_kota_id, created_by, organizer_user_id,
    tournament_scope, allowed_regency_ids
  ) VALUES (
    v_event_id,
    'PGTAP Hybrid Registration Event',
    CURRENT_DATE + 90,
    'DISETUJUI',
    v_region_id,
    v_organizer_id,
    v_organizer_id,
    'LOKAL_KABUPATEN'::public.tournament_scope,
    NULL
  );

  INSERT INTO public.event_categories (
    id, event_id, category_type, name, gender, min_players, max_players,
    max_officials, max_teams, is_active, registration_deadline
  ) VALUES
    (v_organizer_category_id, v_event_id, 'SEKOLAH_SMA'::public.tournament_category_type,
      'PGTAP Organizer School Category', 'PUTRA', 10, 14, 4, 4, true, pg_catalog.now() + INTERVAL '1 year'),
    (v_manager_category_id, v_event_id, 'SEKOLAH_SMA'::public.tournament_category_type,
      'PGTAP Manager School Category', 'PUTRA', 10, 14, 4, 4, true, pg_catalog.now() + INTERVAL '1 year');

  FOR v_player_index IN 1..10 LOOP
    v_player_nik := pg_catalog.lpad((8000000000000000::bigint + v_player_index)::text, 16, '0');
    INSERT INTO public.players (
      nik, full_name, gender, birth_place, date_of_birth,
      kabupaten_kota_id, primary_position, created_by
    ) VALUES (
      v_player_nik,
      pg_catalog.format('PGTAP Hybrid Player %s', pg_catalog.lpad(v_player_index::text, 2, '0')),
      'M', 'Makassar', (CURRENT_DATE - INTERVAL '16 years')::date,
      v_region_id, CASE WHEN v_player_index <= 2 THEN 'goalkeeper' ELSE 'flank' END,
      v_organizer_id
    ) RETURNING id INTO v_player_id;
    v_player_ids := pg_catalog.array_append(v_player_ids, v_player_id);

    INSERT INTO public.player_verification_documents (
      player_id, document_type, file_url, uploaded_by
    ) VALUES
      (v_player_id, 'akta_kelahiran'::public.player_document_type,
        v_player_id::text || '/documents/hybrid-birth.pdf', v_organizer_id),
      (v_player_id, 'kartu_keluarga'::public.player_document_type,
        v_player_id::text || '/documents/hybrid-family.pdf', v_organizer_id);
  END LOOP;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_province_admin_id::text, true);
  UPDATE public.player_verification_documents
  SET is_valid = true, notes = 'Synthetic hybrid registration fixture'
  WHERE player_id = ANY(v_player_ids);
  UPDATE public.players
  SET verification_status = 'verified'::public.player_verification_status
  WHERE id = ANY(v_player_ids);

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_organizer_id::text, true);
  FOR v_player_index IN 1..10 LOOP
    INSERT INTO public.player_academic_history (
      player_id, tier, institution_name, npsn_or_code, year_start,
      is_current, status, school_id
    ) VALUES (
      v_player_ids[v_player_index], 'SMA'::public.player_academic_tier,
      'PGTAP Hybrid Local School', 'HYBRID-FIXTURE', 2024,
      true, 'aktif', v_local_school_id
    );
  END LOOP;

  SELECT pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'player_id', player_id,
      'jersey_number', player_index,
      'position', CASE WHEN player_index <= 2 THEN 'GK' ELSE 'FLANK' END,
      'is_captain', player_index = 3
    ) ORDER BY player_index
  ) INTO v_roster
  FROM unnest(v_player_ids) WITH ORDINALITY AS player_data(player_id, player_index);

  PERFORM pg_catalog.set_config('hybrid_fixture.event_id', v_event_id::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.local_region_id', v_region_id::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.remote_region_id', v_other_region_id::text, true);
  PERFORM pg_catalog.set_config(
    'hybrid_fixture.first_barcode',
    (SELECT barcode_value FROM public.players WHERE id = v_player_ids[1]),
    true
  );
  PERFORM pg_catalog.set_config('hybrid_fixture.organizer_category_id', v_organizer_category_id::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.manager_category_id', v_manager_category_id::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.local_school_id', v_local_school_id::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.remote_school_id', v_remote_school_id::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.school_manager_id', v_school_manager_id::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.roster', v_roster::text, true);
  PERFORM pg_catalog.set_config('hybrid_fixture.officials', v_officials::text, true);
END;
$fixture$;

SELECT extensions.plan(33);

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('hybrid_fixture.organizer_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_event_tournament_registration_context_rpc(
    current_setting('hybrid_fixture.event_id')::uuid
  )),
  1,
  'event organizer receives the safe registration context'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_event_registration_entities_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.organizer_category_id')::uuid,
    NULL
  )),
  1,
  'organizer sees the verified local school participant'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_event_registration_entities_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.organizer_category_id')::uuid,
    NULL
  ) WHERE entity_id = current_setting('hybrid_fixture.remote_school_id')::uuid),
  0,
  'organizer does not see a school outside local event scope'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_event_registration_roster_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.organizer_category_id')::uuid,
    'school',
    current_setting('hybrid_fixture.local_school_id')::uuid,
    NULL
  )),
  10,
  'organizer receives only the eligible affiliated roster projection'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_event_registration_roster_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.organizer_category_id')::uuid,
    'school',
    current_setting('hybrid_fixture.remote_school_id')::uuid,
    NULL
  )),
  0,
  'organizer cannot read an out-of-scope participant roster'
);
SELECT extensions.ok(
  pg_catalog.set_config(
    'hybrid_fixture.organizer_submission',
    public.submit_tournament_entry_rpc(
      current_setting('hybrid_fixture.event_id')::uuid,
      current_setting('hybrid_fixture.organizer_category_id')::uuid,
      current_setting('hybrid_fixture.local_school_id')::uuid,
      NULL,
      NULL,
      'PGTAP Hybrid Organizer Team',
      'Participant Team Manager',
      '620000000101',
      'Merah',
      'Putih',
      current_setting('hybrid_fixture.roster')::jsonb,
      current_setting('hybrid_fixture.officials')::jsonb,
      NULL
    )::text,
    true
  ) <> '',
  'event organizer can submit a verified participant team'
);
SELECT extensions.is(
  (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'manager_user_id')::uuid,
  current_setting('hybrid_fixture.school_manager_id')::uuid,
  'hybrid submission keeps manager_user_id on the participant organization manager'
);
SELECT extensions.is(
  current_setting('hybrid_fixture.organizer_submission')::jsonb->>'registered_by',
  current_setting('hybrid_fixture.organizer_id'),
  'submission result records the organizer as registrar'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.get_team_screening_details_rpc(
    (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid
  )$sql$,
  'P0001',
  NULL::text,
  'panitia cannot read detailed player screening records'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.verify_team_screening_rpc(
    (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid,
    'NEEDS_REVISION', 'Panitia cannot decide player eligibility', '[]'::jsonb
  )$sql$,
  'P0001',
  NULL::text,
  'panitia cannot mutate team screening decisions'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('hybrid_fixture.province_admin_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  public.verify_team_screening_rpc(
    (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid,
    'OFFICIALLY_APPROVED',
    'Synthetic AFP verification',
    (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'roster_id', roster_row.id,
      'screening_status', 'ELIGIBLE',
      'screening_reason', NULL
    )) FROM public.event_team_rosters AS roster_row
     WHERE roster_row.team_id = (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid)
  )->>'status',
  'OFFICIALLY_APPROVED',
  'AFP can approve the competition roster'
);
SELECT extensions.is(
  public.verify_team_payment_rpc(
    (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid,
    'WAIVED',
    'Synthetic test payment waiver'
  )->>'payment_status',
  'WAIVED',
  'AFP can complete the payment prerequisite'
);
SELECT extensions.is(
  public.lock_team_roster_rpc(
    (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid,
    true
  )->>'roster_locked',
  'true',
  'AFP can lock the approved roster'
);
SELECT extensions.is(
  public.get_player_admin_directory_rpc(
    'verified', current_setting('hybrid_fixture.local_region_id')::uuid, NULL, NULL, 2, 0
  )->>'total',
  '10',
  'AFP directory filters verified players by region and reports total rows'
);
SELECT extensions.is(
  pg_catalog.jsonb_array_length(public.get_player_admin_directory_rpc(
    'verified', current_setting('hybrid_fixture.local_region_id')::uuid, NULL, NULL, 2, 0
  )->'items'),
  2,
  'AFP directory applies server-side pagination'
);
SELECT extensions.is(
  pg_catalog.jsonb_array_length(public.get_team_screening_details_rpc(
    (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid
  )->'roster'),
  10,
  'AFP can inspect the detailed player screening records'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('hybrid_fixture.region_admin_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (public.get_player_admin_directory_rpc(
    'verified', NULL, NULL, NULL, 50, 0
  )->>'total')::integer,
  10,
  'AFK directory is scoped to the administrator profile region'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.get_player_admin_directory_rpc(
    'all', current_setting('hybrid_fixture.remote_region_id')::uuid, NULL, NULL, 50, 0
  )$sql$,
  'P0001',
  NULL::text,
  'AFK cannot request another region directory'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('hybrid_fixture.organizer_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  public.screen_event_player_barcode_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.first_barcode')
  )->>'is_valid',
  'true',
  'authorized event panitia can scan an AFP/AFK-verified player on the locked roster'
);
SELECT extensions.is(
  public.screen_event_player_barcode_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.first_barcode')
  )->>'player_name',
  'PGTAP Hybrid Player 01',
  'valid scan returns the minimum player identity needed at the desk'
);
SELECT extensions.is(
  public.screen_event_player_barcode_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    'AFP-PL-2026-99999'
  )->>'is_valid',
  'false',
  'barcode outside this competition roster is not accepted'
);
SELECT extensions.ok(
  NOT (public.screen_event_player_barcode_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    'AFP-PL-2026-99999'
  ) ? 'player_name'),
  'invalid scan does not reveal player existence or details'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('hybrid_fixture.other_panitia_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT * FROM public.get_event_tournament_registration_context_rpc(
    current_setting('hybrid_fixture.event_id')::uuid
  )$sql$,
  'P0001',
  NULL::text,
  'unrelated panitia cannot access organizer registration context'
);
SELECT extensions.throws_ok(
  $sql$SELECT * FROM public.get_event_registration_entities_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.organizer_category_id')::uuid,
    NULL
  )$sql$,
  'P0001',
  NULL::text,
  'unrelated panitia cannot list participant organizations'
);
SELECT extensions.throws_ok(
  $sql$SELECT * FROM public.get_event_registration_roster_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.organizer_category_id')::uuid,
    'school',
    current_setting('hybrid_fixture.local_school_id')::uuid,
    NULL
  )$sql$,
  'P0001',
  NULL::text,
  'unrelated panitia cannot read participant roster'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.submit_tournament_entry_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.organizer_category_id')::uuid,
    current_setting('hybrid_fixture.local_school_id')::uuid,
    NULL, NULL, 'PGTAP Unauthorized Team', 'Manager', '620000000102',
    'Merah', 'Putih', current_setting('hybrid_fixture.roster')::jsonb,
    current_setting('hybrid_fixture.officials')::jsonb, NULL
  )$sql$,
  'P0001',
  NULL::text,
  'unrelated panitia cannot submit a participant team'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.screen_event_player_barcode_rpc(
    current_setting('hybrid_fixture.event_id')::uuid,
    current_setting('hybrid_fixture.first_barcode')
  )$sql$,
  'P0001',
  NULL::text,
  'unrelated panitia cannot screen another event'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.lock_team_roster_rpc(
    (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid,
    false
  )$sql$,
  'P0001',
  NULL::text,
  'unrelated panitia cannot unlock a locked tournament roster'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub', current_setting('hybrid_fixture.school_manager_id'), true);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(
  pg_catalog.set_config(
    'hybrid_fixture.manager_submission',
    public.submit_tournament_entry_rpc(
      current_setting('hybrid_fixture.event_id')::uuid,
      current_setting('hybrid_fixture.manager_category_id')::uuid,
      current_setting('hybrid_fixture.local_school_id')::uuid,
      NULL,
      NULL,
      'PGTAP Hybrid Manager Team',
      'Participant Team Manager',
      '620000000103',
      'Biru',
      'Putih',
      current_setting('hybrid_fixture.roster')::jsonb,
      current_setting('hybrid_fixture.officials')::jsonb,
      NULL
    )::text,
    true
  ) <> '',
  'organization manager self-registration still succeeds'
);
SELECT extensions.is(
  (current_setting('hybrid_fixture.manager_submission')::jsonb->>'manager_user_id')::uuid,
  current_setting('hybrid_fixture.school_manager_id')::uuid,
  'self-registration keeps the manager as team owner'
);
SELECT extensions.results_eq(
  $sql$INSERT INTO public.players (
    nik, full_name, gender, birth_place, date_of_birth, kabupaten_kota_id, created_by
  ) VALUES (
    '7999999999999999', 'PGTAP Manager Pending Player', 'M', 'Makassar',
    CURRENT_DATE - INTERVAL '15 years',
    current_setting('hybrid_fixture.local_region_id')::uuid,
    current_setting('hybrid_fixture.school_manager_id')::uuid
  ) RETURNING verification_status::text$sql$,
  ARRAY['pending']::text[],
  'active school manager can register a pending player'
);
SELECT extensions.throws_ok(
  $sql$UPDATE public.players SET verification_status = 'verified'::public.player_verification_status
    WHERE nik = '7999999999999999'$sql$,
  '42501',
  NULL::text,
  'organization manager cannot self-verify a player'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.event_teams
   WHERE id = (current_setting('hybrid_fixture.organizer_submission')::jsonb->>'team_id')::uuid),
  1,
  'participant manager can access the organizer-created team'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;