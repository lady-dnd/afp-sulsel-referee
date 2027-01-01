BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(18);

DO $fixture$
DECLARE
  v_province_id uuid := gen_random_uuid();
  v_region_id uuid := gen_random_uuid();
  v_away_region_id uuid := gen_random_uuid();
  v_manager_id uuid := gen_random_uuid();
  v_player_manager_id uuid := gen_random_uuid();
  v_admin_id uuid := gen_random_uuid();
  v_outsider_id uuid := gen_random_uuid();
  v_event_id uuid := gen_random_uuid();
  v_category_id uuid := gen_random_uuid();
  v_club_id uuid := gen_random_uuid();
  v_home_team_id uuid := gen_random_uuid();
  v_away_team_id uuid := gen_random_uuid();
  v_match_id uuid := gen_random_uuid();
  v_email text;
  v_player_id uuid;
  v_roster_id uuid;
  v_player_ids uuid[] := ARRAY[]::uuid[];
  v_players jsonb;
  v_index integer;
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'DSP Deadline Test Province', left(v_province_id::text, 8));
  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES
    (v_region_id, 'DSP Deadline Test Region', v_province_id),
    (v_away_region_id, 'DSP Deadline Away Region', v_province_id);

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_manager_id, 'dsp-manager-' || left(v_manager_id::text, 8) || '@example.test',
      '{"full_name":"DSP Manager","whatsapp_number":"6281200000301"}'::jsonb),
    (v_admin_id, 'dsp-admin-' || left(v_admin_id::text, 8) || '@example.test',
      '{"full_name":"DSP Province Admin","whatsapp_number":"6281200000302"}'::jsonb),
    (v_player_manager_id, 'dsp-player-manager-' || left(v_player_manager_id::text, 8) || '@example.test',
      '{"full_name":"DSP Player Manager","whatsapp_number":"6281200000305"}'::jsonb),
    (v_outsider_id, 'dsp-outsider-' || left(v_outsider_id::text, 8) || '@example.test',
      '{"full_name":"DSP Outsider","whatsapp_number":"6281200000303"}'::jsonb);

  INSERT INTO public.user_roles (user_id, email, role)
  VALUES
    (v_manager_id, 'dsp-manager-' || left(v_manager_id::text, 8) || '@example.test', 'panitia'),
    (v_manager_id, 'dsp-manager-' || left(v_manager_id::text, 8) || '@example.test', 'manajer_klub'),
    (v_admin_id, 'dsp-admin-' || left(v_admin_id::text, 8) || '@example.test', 'admin_provinsi'),
    (v_player_manager_id, 'dsp-player-manager-' || left(v_player_manager_id::text, 8) || '@example.test', 'manajer_klub'),
    (v_outsider_id, 'dsp-outsider-' || left(v_outsider_id::text, 8) || '@example.test', 'wasit');

  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  UPDATE public.profiles
  SET registration_status = 'approved',
      approved_at = now(),
      approved_by = v_admin_id,
      is_active = true,
      kabupaten_kota_id = v_region_id
  WHERE id IN (v_manager_id, v_player_manager_id, v_admin_id, v_outsider_id);

  INSERT INTO public.clubs (id, name, kabupaten_kota_id, owner_user_id)
  VALUES (v_club_id, 'DSP Deadline Test Club', v_region_id, v_player_manager_id);
  INSERT INTO public.club_managers (club_id, user_id, is_active)
  VALUES (v_club_id, v_player_manager_id, true);

  INSERT INTO public.events (
    id, name, date, status, kabupaten_kota_id, created_by, organizer_user_id
  ) VALUES (
    v_event_id, 'DSP Deadline Test Event', current_date + 90, 'DISETUJUI',
    v_region_id, v_manager_id, v_manager_id
  );

  INSERT INTO public.event_categories (
    id, event_id, category_type, name, gender, min_players, max_players,
    max_teams, is_active, registration_deadline
  ) VALUES (
    v_category_id, v_event_id, 'KEJURDA_AFK'::public.tournament_category_type,
    'DSP Deadline Test Category', 'PUTRA', 5, 14, 4, true, now() + interval '1 year'
  );

  INSERT INTO public.event_teams (
    id, event_id, category_id, afk_regency_id, team_name, manager_user_id,
    manager_name, manager_phone, status, payment_status, roster_locked
  ) VALUES
    (v_home_team_id, v_event_id, v_category_id, v_region_id, 'DSP Home', v_manager_id,
      'DSP Manager', '6281200000301', 'OFFICIALLY_APPROVED'::public.event_team_status, 'PAID', false),
    (v_away_team_id, v_event_id, v_category_id, v_away_region_id, 'DSP Away', v_outsider_id,
      'DSP Away Manager', '6281200000304', 'OFFICIALLY_APPROVED'::public.event_team_status, 'PAID', true);

  PERFORM set_config('request.jwt.claim.sub', v_player_manager_id::text, true);
  FOR v_index IN 1..5 LOOP
    INSERT INTO public.players (
      nik, full_name, gender, birth_place, date_of_birth,
      kabupaten_kota_id, primary_position, created_by, registered_club_id
    ) VALUES (
      lpad((9000000000000000::bigint + v_index)::text, 16, '0'),
      format('DSP Deadline Player %s', v_index), 'M', 'Makassar',
      (current_date - interval '20 years')::date, v_region_id, 'flank',
      v_player_manager_id, v_club_id
    ) RETURNING id INTO v_player_id;
    v_player_ids := array_append(v_player_ids, v_player_id);

    INSERT INTO public.player_verification_documents (
      player_id, document_type, file_url, uploaded_by
    ) VALUES
      (v_player_id, 'akta_kelahiran'::public.player_document_type,
        v_player_id::text || '/documents/dsp-birth-certificate.pdf', v_player_manager_id),
      (v_player_id, 'kartu_keluarga'::public.player_document_type,
        v_player_id::text || '/documents/dsp-family-card.pdf', v_player_manager_id);

    INSERT INTO public.event_team_rosters (
      team_id, player_id, jersey_number, position, is_captain, screening_status
    ) VALUES (
      v_home_team_id, v_player_id, v_index,
      CASE WHEN v_index = 1 THEN 'GK' ELSE 'FLANK' END,
      v_index = 1, 'ELIGIBLE'::public.roster_player_status
    ) RETURNING id INTO v_roster_id;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', v_admin_id::text, true);
  UPDATE public.player_verification_documents
  SET is_valid = true, notes = 'Synthetic deadline fixture'
  WHERE player_id = ANY(v_player_ids);
  UPDATE public.players
  SET verification_status = 'verified'::public.player_verification_status,
      is_verified = true
  WHERE id = ANY(v_player_ids);
  UPDATE public.event_teams
  SET roster_locked = true,
      roster_locked_at = now(),
      roster_locked_by = v_admin_id
  WHERE id = v_home_team_id;

  INSERT INTO public.event_matches (
    id, event_id, category_id, match_number, match_date, kickoff_time,
    scheduled_kickoff, team_a_name, team_b_name, home_team_id, away_team_id,
    status, status_code
  ) VALUES (
    v_match_id, v_event_id, v_category_id, 1, current_date + 1,
    time '12:00', clock_timestamp() + interval '1 hour',
    'DSP Home', 'DSP Away', v_home_team_id, v_away_team_id,
    'scheduled', 'scheduled'::public.match_status
  );

  INSERT INTO public.match_lineups (
    match_id, team_id, player_id, roster_id, jersey_number,
    lineup_role, position, is_captain
  )
  SELECT v_match_id, roster_row.team_id, roster_row.player_id, roster_row.id,
    roster_row.jersey_number, 'STARTER'::public.match_lineup_role,
    CASE WHEN roster_row.jersey_number = 1 THEN 'GK' ELSE 'FLANK' END,
    roster_row.jersey_number = 1
  FROM public.event_team_rosters roster_row
  WHERE roster_row.team_id = v_home_team_id;

  SELECT jsonb_agg(jsonb_build_object(
    'player_id', roster_row.player_id,
    'roster_id', roster_row.id,
    'lineup_role', 'STARTER',
    'position', CASE WHEN roster_row.jersey_number = 1 THEN 'GK' ELSE 'FLANK' END,
    'is_captain', roster_row.jersey_number = 1
  ) ORDER BY roster_row.jersey_number)
  INTO v_players
  FROM public.event_team_rosters roster_row
  WHERE roster_row.team_id = v_home_team_id;

  PERFORM set_config('dsp_deadline.manager_id', v_manager_id::text, true);
  PERFORM set_config('dsp_deadline.admin_id', v_admin_id::text, true);
  PERFORM set_config('dsp_deadline.outsider_id', v_outsider_id::text, true);
  PERFORM set_config('dsp_deadline.event_id', v_event_id::text, true);
  PERFORM set_config('dsp_deadline.match_id', v_match_id::text, true);
  PERFORM set_config('dsp_deadline.home_team_id', v_home_team_id::text, true);
  PERFORM set_config('dsp_deadline.players', v_players::text, true);
END;
$fixture$;

SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_catalog.pg_class
   WHERE oid = 'public.match_lineup_change_requests'::regclass)
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'SELECT')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'INSERT')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'UPDATE')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.match_lineup_change_requests', 'DELETE'),
  'request records are protected by RLS and have no direct client access'
);
SELECT extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.request_match_lineup_change_rpc(uuid,uuid,jsonb)', 'EXECUTE')
  AND NOT pg_catalog.has_function_privilege('anon', 'public.request_match_lineup_change_rpc(uuid,uuid,jsonb)', 'EXECUTE')
  AND pg_catalog.has_function_privilege('authenticated', 'public.review_match_lineup_change_rpc(uuid,text,text)', 'EXECUTE')
  AND NOT pg_catalog.has_function_privilege('anon', 'public.review_match_lineup_change_rpc(uuid,text,text)', 'EXECUTE'),
  'only authenticated callers can execute request and review RPCs'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('dsp_deadline.manager_id'), true);
SELECT extensions.is(
  public.get_match_lineup_change_status_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid
  )->>'submission_state',
  'OPEN'::text,
  'the team manager can read the open state before T-30'
);
SELECT extensions.throws_ok(
  $$SELECT public.request_match_lineup_change_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid,
    current_setting('dsp_deadline.players')::jsonb
  )$$,
  'P0001', NULL::text,
  'valid lineup changes are rejected before T-30'
);
RESET ROLE;

UPDATE public.event_matches
SET scheduled_kickoff = clock_timestamp() + interval '30 minutes'
WHERE id = current_setting('dsp_deadline.match_id')::uuid;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('dsp_deadline.manager_id'), true);
SELECT extensions.is(
  public.get_match_lineup_change_status_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid
  )->>'submission_state',
  'APPROVAL_REQUIRED'::text,
  'the exact T-30 boundary requires staff approval'
);
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', current_setting('dsp_deadline.manager_id'), true);
SELECT extensions.throws_ok(
  $$UPDATE public.match_lineups SET position = 'PIVOT'
    WHERE match_id = current_setting('dsp_deadline.match_id')::uuid
      AND team_id = current_setting('dsp_deadline.home_team_id')::uuid
      AND jersey_number = 2$$,
  'P0001',
  'DSP_APPROVAL_REQUIRED: Lewat batas T-30, perubahan DSP harus disetujui Panitia, Wasit, atau Match Commissioner',
  'direct lineup mutations are blocked after T-30'
);

SET LOCAL ROLE authenticated;
SELECT set_config(
  'dsp_deadline.request_id',
  public.request_match_lineup_change_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid,
    current_setting('dsp_deadline.players')::jsonb
  )->>'request_id',
  true
);
SELECT extensions.is(
  public.get_match_lineup_change_status_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid
  )->'latest_request'->>'status',
  'PENDING'::text,
  'the team manager can submit a valid change request after T-30'
);
SELECT extensions.throws_ok(
  $$SELECT public.request_match_lineup_change_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid,
    current_setting('dsp_deadline.players')::jsonb
  )$$,
  'P0001',
  'DSP_CHANGE_ALREADY_PENDING: Tunggu keputusan petugas atau batalkan permintaan sebelumnya',
  'a team cannot create a second pending request'
);
SELECT extensions.throws_ok(
  $$SELECT public.review_match_lineup_change_rpc(
    current_setting('dsp_deadline.request_id')::uuid, 'APPROVE', NULL
  )$$,
  'P0001',
  'DSP_SELF_APPROVAL_BLOCKED: Pemohon tidak dapat menyetujui permintaannya sendiri',
  'a manager who is also event panitia cannot approve their own request'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('dsp_deadline.outsider_id'), true);
SELECT extensions.throws_ok(
  $$SELECT public.get_pending_match_lineup_change_requests_rpc(
    current_setting('dsp_deadline.match_id')::uuid
  )$$,
  'P0001',
  'Anda tidak berwenang meninjau perubahan DSP pertandingan ini',
  'an unassigned referee cannot read the review queue'
);
SELECT set_config('request.jwt.claim.sub', current_setting('dsp_deadline.admin_id'), true);
SELECT extensions.is(
  jsonb_array_length(public.get_pending_match_lineup_change_requests_rpc(
    current_setting('dsp_deadline.match_id')::uuid
  )),
  1,
  'a provincial admin can read the pending review queue'
);
SELECT extensions.is(
  public.review_match_lineup_change_rpc(
    current_setting('dsp_deadline.request_id')::uuid, 'APPROVE', 'Approved in fixture'
  )->>'approved',
  'true'::text,
  'an authorized reviewer can approve through the existing lineup save RPC'
);
RESET ROLE;

SELECT extensions.is(
  (SELECT status FROM public.match_lineup_change_requests
   WHERE id = current_setting('dsp_deadline.request_id')::uuid),
  'APPROVED'::text,
  'the approved decision is persisted'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.match_lineups
   WHERE match_id = current_setting('dsp_deadline.match_id')::uuid
     AND team_id = current_setting('dsp_deadline.home_team_id')::uuid),
  5,
  'approval saves the five-player lineup'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.audit_logs
   WHERE action = 'MATCH_LINEUP_CHANGE_APPROVED'
     AND entity_id = current_setting('dsp_deadline.match_id')::uuid
     AND actor_id = current_setting('dsp_deadline.admin_id')::uuid),
  1,
  'approval is recorded in the audit log'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('dsp_deadline.manager_id'), true);
SELECT extensions.is(
  public.get_match_lineup_change_status_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid
  )->'latest_request'->>'status',
  'APPROVED'::text,
  'the manager can read the final request status'
);
RESET ROLE;

UPDATE public.event_matches
SET scheduled_kickoff = clock_timestamp() - interval '1 minute'
WHERE id = current_setting('dsp_deadline.match_id')::uuid;
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  public.get_match_lineup_change_status_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid
  )->>'submission_state',
  'CLOSED'::text,
  'lineup changes close at kickoff'
);
SELECT extensions.throws_ok(
  $$SELECT public.request_match_lineup_change_rpc(
    current_setting('dsp_deadline.match_id')::uuid,
    current_setting('dsp_deadline.home_team_id')::uuid,
    current_setting('dsp_deadline.players')::jsonb
  )$$,
  'P0001',
  'DSP_KICKOFF_PASSED: Perubahan DSP tidak dapat diajukan setelah jadwal kick-off',
  'a lineup change request is rejected after kickoff'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;