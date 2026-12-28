-- pgTAP fixture and role-matrix test for the match check-in and tournament jersey contracts.
-- Run only on an isolated test database after the 0072 draft is applied.
-- All synthetic auth, event, roster, and match rows are rolled back at the end.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT extensions.plan(47);

DO $fixture$
DECLARE
  v_province_id uuid := pg_catalog.gen_random_uuid();
  v_region_id uuid := pg_catalog.gen_random_uuid();
  v_other_region_id uuid := pg_catalog.gen_random_uuid();
  v_event_id uuid := pg_catalog.gen_random_uuid();
  v_category_id uuid := pg_catalog.gen_random_uuid();
  v_team_id uuid := pg_catalog.gen_random_uuid();
  v_live_match_id uuid := pg_catalog.gen_random_uuid();
  v_closed_match_id uuid := pg_catalog.gen_random_uuid();
  v_actor record;
  v_actor_id uuid;
  v_email text;
  v_player_index integer;
  v_player_id uuid;
  v_player_code text;
  v_player_nik text;
  v_eligible_player_id uuid;
  v_suspended_player_id uuid;
  v_unverified_player_id uuid;
  v_outside_match_player_id uuid;
  v_eligible_barcode text;
  v_suspended_barcode text;
  v_unverified_barcode text;
  v_outside_match_barcode text;
  v_panitia_id uuid;
  v_province_admin_id uuid;
  v_referee_one_id uuid;
  v_referee_two_id uuid;
  v_commissioner_id uuid;
  v_manager_id uuid;
BEGIN
  INSERT INTO public.provinsi (id, name, code)
  VALUES (v_province_id, 'PGTAP Check-in Province', 'PT');

  INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
  VALUES
    (v_region_id, 'PGTAP Check-in Region A', v_province_id),
    (v_other_region_id, 'PGTAP Check-in Region B', v_province_id);

  FOR v_actor IN
    SELECT actor_data.actor_key, actor_data.actor_role, actor_data.actor_region
    FROM (VALUES
      ('organizer', 'panitia'::public.app_role, v_region_id),
      ('province_admin', 'admin_provinsi'::public.app_role, v_region_id),
      ('regional_admin', 'admin_kab_kota'::public.app_role, v_region_id),
      ('remote_admin', 'admin_kab_kota'::public.app_role, v_other_region_id),
      ('referee_one', 'wasit'::public.app_role, v_region_id),
      ('referee_two', 'wasit'::public.app_role, v_region_id),
      ('commissioner', 'wasit'::public.app_role, v_region_id),
      ('manager', 'manajer_klub'::public.app_role, v_region_id)
    ) AS actor_data(actor_key, actor_role, actor_region)
  LOOP
    v_actor_id := pg_catalog.gen_random_uuid();
    v_email := pg_catalog.format(
      'checkin-%s-%s@example.test',
      v_actor.actor_key,
      pg_catalog.left(v_actor_id::text, 8)
    );

    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
      v_actor_id,
      v_email,
      pg_catalog.jsonb_build_object(
        'full_name', pg_catalog.format('PGTAP %s', v_actor.actor_key),
        'kabupaten_kota_id', v_actor.actor_region::text,
        'requested_role', v_actor.actor_role::text
      )
    );

    INSERT INTO public.user_roles (user_id, email, role)
    VALUES (v_actor_id, v_email, v_actor.actor_role);

    PERFORM pg_catalog.set_config(
      pg_catalog.format('checkin_fixture.%s_id', v_actor.actor_key),
      v_actor_id::text,
      true
    );
  END LOOP;

  v_panitia_id := current_setting('checkin_fixture.organizer_id')::uuid;
  v_province_admin_id := current_setting('checkin_fixture.province_admin_id')::uuid;
  v_referee_one_id := current_setting('checkin_fixture.referee_one_id')::uuid;
  v_referee_two_id := current_setting('checkin_fixture.referee_two_id')::uuid;
  v_commissioner_id := current_setting('checkin_fixture.commissioner_id')::uuid;
  v_manager_id := current_setting('checkin_fixture.manager_id')::uuid;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_province_admin_id::text, true);
  UPDATE public.profiles
  SET registration_status = 'approved',
      approved_at = pg_catalog.now(),
      approved_by = v_province_admin_id,
      is_active = true
  WHERE id IN (
    v_panitia_id,
    v_province_admin_id,
    current_setting('checkin_fixture.regional_admin_id')::uuid,
    current_setting('checkin_fixture.remote_admin_id')::uuid,
    v_referee_one_id,
    v_referee_two_id,
    v_commissioner_id,
    v_manager_id
  );

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_panitia_id::text, true);
  INSERT INTO public.events (
    id, name, date, status, kabupaten_kota_id, created_by, organizer_user_id
  ) VALUES (
    v_event_id,
    'PGTAP Match Check-in Event',
    CURRENT_DATE + 90,
    'DISETUJUI',
    v_region_id,
    v_panitia_id,
    v_panitia_id
  );

  INSERT INTO public.event_categories (
    id, event_id, category_type, name, gender, min_players, max_players,
    max_teams, is_active, registration_deadline
  ) VALUES (
    v_category_id,
    v_event_id,
    'KEJURDA_AFK'::public.tournament_category_type,
    'PGTAP Match Check-in Category',
    'PUTRA',
    1,
    2,
    4,
    true,
    pg_catalog.now() + INTERVAL '1 year'
  );

  INSERT INTO public.event_teams (
    id, event_id, category_id, afk_regency_id, team_name, manager_user_id,
    manager_name, manager_phone, status, payment_status
  ) VALUES (
    v_team_id,
    v_event_id,
    v_category_id,
    v_region_id,
    'PGTAP Check-in Team',
    v_manager_id,
    'PGTAP Manager',
    '620000000001',
    'OFFICIALLY_APPROVED'::public.event_team_status,
    'PAID'
  );

  FOR v_player_index IN 1..3 LOOP
    v_player_nik := pg_catalog.lpad(
      (
        9000000000000000::bigint
        + pg_catalog.floor(pg_catalog.random() * 999999999999999)::bigint
      )::text,
      16,
      '0'
    );

    INSERT INTO public.players (
      nik, full_name, gender, birth_place, date_of_birth,
      kabupaten_kota_id, primary_position, created_by
    ) VALUES (
      v_player_nik,
      pg_catalog.format('PGTAP Check-in Player %s', v_player_index),
      'M',
      'Makassar',
      (CURRENT_DATE - INTERVAL '20 years')::date,
      v_region_id,
      'flank',
      v_panitia_id
    )
    RETURNING id, barcode_value INTO v_player_id, v_player_code;

    INSERT INTO public.player_verification_documents (
      player_id, document_type, file_url, uploaded_by
    ) VALUES
      (
        v_player_id,
        'akta_kelahiran'::public.player_document_type,
        v_player_id::text || '/documents/pgtap-birth-certificate.pdf',
        v_panitia_id
      ),
      (
        v_player_id,
        'kartu_keluarga'::public.player_document_type,
        v_player_id::text || '/documents/pgtap-family-card.pdf',
        v_panitia_id
      );

    IF v_player_index = 1 THEN
      v_eligible_player_id := v_player_id;
      v_eligible_barcode := v_player_code;
      PERFORM pg_catalog.set_config(
        'checkin_fixture.eligible_player_id', v_player_id::text, true
      );
      PERFORM pg_catalog.set_config(
        'checkin_fixture.eligible_barcode', v_player_code, true
      );
    ELSIF v_player_index = 2 THEN
      v_suspended_player_id := v_player_id;
      v_suspended_barcode := v_player_code;
      PERFORM pg_catalog.set_config(
        'checkin_fixture.suspended_player_id', v_player_id::text, true
      );
      PERFORM pg_catalog.set_config(
        'checkin_fixture.suspended_barcode', v_player_code, true
      );
    ELSE
      v_unverified_player_id := v_player_id;
      v_unverified_barcode := v_player_code;
      PERFORM pg_catalog.set_config(
        'checkin_fixture.unverified_player_id', v_player_id::text, true
      );
      PERFORM pg_catalog.set_config(
        'checkin_fixture.unverified_barcode', v_player_code, true
      );
    END IF;
  END LOOP;

  INSERT INTO public.players (
    nik, full_name, gender, birth_place, date_of_birth,
    kabupaten_kota_id, primary_position, created_by
  ) VALUES (
    pg_catalog.lpad(
      (
        9000000000000000::bigint
        + pg_catalog.floor(pg_catalog.random() * 999999999999999)::bigint
      )::text,
      16,
      '0'
    ),
    'PGTAP Player Outside Match Teams',
    'M',
    'Makassar',
    (CURRENT_DATE - INTERVAL '20 years')::date,
    v_region_id,
    'flank',
    v_panitia_id
  ) RETURNING id, barcode_value INTO v_outside_match_player_id, v_outside_match_barcode;
  PERFORM pg_catalog.set_config(
    'checkin_fixture.outside_match_player_id', v_outside_match_player_id::text, true
  );
  PERFORM pg_catalog.set_config(
    'checkin_fixture.outside_match_barcode', v_outside_match_barcode, true
  );

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_province_admin_id::text, true);
  UPDATE public.player_verification_documents
  SET is_valid = true, notes = 'Synthetic pgTAP fixture'
  WHERE player_id IN (v_eligible_player_id, v_suspended_player_id);
  UPDATE public.players
  SET verification_status = 'verified'::public.player_verification_status
  WHERE id IN (v_eligible_player_id, v_suspended_player_id);

  INSERT INTO public.event_team_rosters (
    team_id, player_id, jersey_number, position, is_captain, screening_status
  ) VALUES
    (v_team_id, v_eligible_player_id, 1, 'FLANK', true, 'ELIGIBLE'::public.roster_player_status),
    (v_team_id, v_suspended_player_id, 2, 'PIVOT', false, 'SUSPENDED'::public.roster_player_status),
    (v_team_id, v_unverified_player_id, 3, 'ANKER', false, 'ELIGIBLE'::public.roster_player_status);

  UPDATE public.event_teams
  SET roster_locked = true,
      roster_locked_at = pg_catalog.now(),
      roster_locked_by = v_province_admin_id
  WHERE id = v_team_id;

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_panitia_id::text, true);
  INSERT INTO public.event_assignments (event_id, referee_id, status)
  VALUES
    (v_event_id, v_referee_one_id, 'confirmed'),
    (v_event_id, v_referee_two_id, 'confirmed');

  INSERT INTO public.event_matches (
    id, event_id, category_id, match_number, match_date, kickoff_time,
    scheduled_kickoff, team_a_name, team_b_name, home_team_id,
    referee_1_id, referee_2_id, match_commissioner_id, status, status_code
  ) VALUES
    (
      v_live_match_id, v_event_id, v_category_id, 1, CURRENT_DATE + 1,
      TIME '12:00', pg_catalog.now() + INTERVAL '1 day',
      'PGTAP Check-in Team', 'PGTAP Opponent', v_team_id,
      v_referee_one_id, v_referee_two_id, v_commissioner_id,
      'scheduled', 'scheduled'::public.match_status
    ),
    (
      v_closed_match_id, v_event_id, v_category_id, 2, CURRENT_DATE - 1,
      TIME '12:00', pg_catalog.now() - INTERVAL '1 day',
      'PGTAP Check-in Team', 'PGTAP Closed Opponent', v_team_id,
      v_referee_one_id, v_referee_two_id, NULL, 'scheduled', 'scheduled'::public.match_status
    );

  INSERT INTO public.match_lineups (
    match_id, team_id, player_id, roster_id, jersey_number, lineup_role, position, is_captain
  ) VALUES (
    v_live_match_id, v_team_id, v_eligible_player_id,
    (SELECT id FROM public.event_team_rosters WHERE team_id = v_team_id AND player_id = v_eligible_player_id),
    1, 'STARTER'::public.match_lineup_role, 'FLANK', true
  );

  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_province_admin_id::text, true);
  UPDATE public.event_matches
  SET status = 'postponed', status_code = 'postponed'::public.match_status
  WHERE id = v_closed_match_id;

  PERFORM pg_catalog.set_config(
    'checkin_fixture.live_match_id', v_live_match_id::text, true
  );
  PERFORM pg_catalog.set_config(
    'checkin_fixture.closed_match_id', v_closed_match_id::text, true
  );
  PERFORM pg_catalog.set_config('checkin_fixture.event_id', v_event_id::text, true);
  PERFORM pg_catalog.set_config('checkin_fixture.team_id', v_team_id::text, true);
END;
$fixture$;

SELECT extensions.ok(
  current_setting('checkin_fixture.eligible_barcode') ~ '^AFP-PL-[0-9]{4}-[0-9]{5}$',
  'player insert trigger generates a valid AFP barcode'
);
SELECT extensions.ok(
  current_setting('checkin_fixture.eligible_barcode')
    <> current_setting('checkin_fixture.suspended_barcode'),
  'player insert trigger generates unique barcodes'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.match_player_checkins'::regclass),
  'check-in table has RLS enabled'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated', 'public.match_player_checkins', 'SELECT'),
  'authenticated has no direct read grant on check-in rows'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon', 'public.check_in_match_player_rpc(uuid,text)', 'EXECUTE'),
  'anon cannot execute the check-in RPC'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon', 'public.get_match_player_checkin_roster_rpc(uuid)', 'EXECUTE'),
  'anon cannot execute the roster RPC'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.event_player_jersey_locks'::regclass),
  'jersey lock table has RLS enabled'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated', 'public.event_player_jersey_locks', 'SELECT'),
  'authenticated cannot read jersey locks directly'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated', 'public.event_player_jersey_locks', 'INSERT'),
  'authenticated cannot write jersey locks directly'
);
SELECT extensions.ok(
  has_table_privilege('service_role', 'public.event_player_jersey_locks', 'SELECT'),
  'service role can access jersey locks'
);
SELECT extensions.ok(
  has_function_privilege('authenticated', 'public.get_team_jersey_locks_rpc(uuid)', 'EXECUTE'),
  'authenticated can call the authorized lock projection'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated', 'public.match_player_ineligibility_reason(uuid,uuid)', 'EXECUTE'),
  'authenticated cannot call the internal eligibility helper'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.event_player_jersey_locks
   WHERE team_id = current_setting('checkin_fixture.team_id')::uuid),
  3,
  'approved roster backfills one jersey lock per player'
);

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.manager_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_team_jersey_locks_rpc(
    current_setting('checkin_fixture.team_id')::uuid
  )),
  3,
  'team manager reads only the authorized team jersey locks'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.province_admin_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_team_jersey_locks_rpc(
    current_setting('checkin_fixture.team_id')::uuid
  )),
  3,
  'provincial admin can inspect team jersey locks'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.regional_admin_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_team_jersey_locks_rpc(
    current_setting('checkin_fixture.team_id')::uuid
  )),
  3,
  'regional admin can inspect jersey locks in their region'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.organizer_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_team_jersey_locks_rpc(
    current_setting('checkin_fixture.team_id')::uuid
  )),
  3,
  'event organizer can inspect the event team jersey locks'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.remote_admin_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT * FROM public.get_team_jersey_locks_rpc(
    current_setting('checkin_fixture.team_id')::uuid
  )$sql$,
  'P0001',
  'Anda tidak berwenang melihat kunci nomor tim ini',
  'regional admin cannot inspect locks outside their region'
);
RESET ROLE;

SELECT extensions.throws_ok(
  $sql$UPDATE public.event_team_rosters SET jersey_number = 9
    WHERE team_id = current_setting('checkin_fixture.team_id')::uuid
      AND player_id = current_setting('checkin_fixture.eligible_player_id')::uuid$sql$,
  'P0001',
  'JERSEY_NUMBER_LOCKED: nomor pemain sudah tetap untuk turnamen ini',
  'an approved player cannot change their jersey number'
);
SELECT extensions.throws_ok(
  $sql$INSERT INTO public.event_team_rosters (team_id, player_id, jersey_number, position)
    VALUES (current_setting('checkin_fixture.team_id')::uuid,
      current_setting('checkin_fixture.outside_match_player_id')::uuid, 1, 'FLANK')$sql$,
  'P0001',
  'JERSEY_NUMBER_LOCKED: nomor ini sudah dicadangkan untuk pemain lain',
  'a replacement player cannot take a number reserved for another player'
);

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.province_admin_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$UPDATE public.event_matches SET status = 'in_progress'
    WHERE id = current_setting('checkin_fixture.live_match_id')::uuid$sql$,
  'P0001',
  'CHECKIN_MINIMUM_NOT_MET: Kedua tim pertandingan belum ditetapkan',
  'kickoff is blocked by the database when both match teams are not configured'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.referee_one_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  )),
  1,
  'assigned referee sees only the eligible player in the match roster'
);
SELECT extensions.is(
  (public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  ) ->> 'was_already_checked_in')::boolean,
  false,
  'first scan records the player as present'
);
SELECT extensions.is(
  (public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  ) ->> 'was_already_checked_in')::boolean,
  true,
  'repeat scan is idempotent'
);
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.outside_match_barcode')
  ) ->> 'reason_code',
  'WRONG_MATCH_TEAM',
  'a player outside both match teams gets a specific invalid reason'
);
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.unverified_barcode')
  ) ->> 'reason_code',
  'PLAYER_UNVERIFIED',
  'an unverified player gets a specific invalid reason'
);
RESET ROLE;
DELETE FROM public.match_lineups
WHERE match_id = current_setting('checkin_fixture.live_match_id')::uuid
  AND player_id = current_setting('checkin_fixture.eligible_player_id')::uuid;
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  ) ->> 'reason_code',
  'NOT_IN_DSP',
  'a roster player outside the match DSP is rejected'
);
RESET ROLE;
INSERT INTO public.match_lineups (
  match_id, team_id, player_id, roster_id, jersey_number, lineup_role, position, is_captain
) VALUES (
  current_setting('checkin_fixture.live_match_id')::uuid,
  current_setting('checkin_fixture.team_id')::uuid,
  current_setting('checkin_fixture.eligible_player_id')::uuid,
  (SELECT id FROM public.event_team_rosters
   WHERE team_id = current_setting('checkin_fixture.team_id')::uuid
     AND player_id = current_setting('checkin_fixture.eligible_player_id')::uuid),
  1, 'STARTER'::public.match_lineup_role, 'FLANK', true
);
INSERT INTO public.match_card_fines (
  event_id, match_id, team_id, player_id, card_type, fine_amount, payment_status
) VALUES (
  current_setting('checkin_fixture.event_id')::uuid,
  current_setting('checkin_fixture.closed_match_id')::uuid,
  current_setting('checkin_fixture.team_id')::uuid,
  current_setting('checkin_fixture.eligible_player_id')::uuid,
  'yellow_card', 5000, 'UNPAID'::public.fine_payment_status
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  ) ->> 'reason_code',
  'UNPAID_FINE',
  'an unpaid prior card fine blocks player check-in'
);
RESET ROLE;
DELETE FROM public.match_card_fines
WHERE player_id = current_setting('checkin_fixture.eligible_player_id')::uuid
  AND event_id = current_setting('checkin_fixture.event_id')::uuid;
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  public.undo_match_player_checkin_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_player_id')::uuid,
    'Salah pindai'
  ) ->> 'undo_reason',
  'Salah pindai',
  'undo stores the required reason'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  ) WHERE checked_in_at IS NOT NULL),
  0,
  'undo removes the player from the active attendance count'
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  ) ->> 'verdict'),
  'VALID',
  'an undone player can be checked in again'
);
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.suspended_barcode')
  ) ->> 'reason_code',
  'SUSPENDED',
  'suspended roster entry returns a specific invalid reason'
);
SELECT extensions.is(
  (
    SELECT count(*)::integer
    FROM public.get_match_player_checkin_roster_rpc(
      current_setting('checkin_fixture.live_match_id')::uuid
    )
    WHERE checked_in_at IS NOT NULL
  ),
  1,
  'roster RPC reflects the completed check-in'
);
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    'AFP-PL-9999-99999'
  ) ->> 'reason_code',
  'PLAYER_NOT_FOUND',
  'unregistered player receives a specific invalid reason'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.province_admin_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  )),
  1,
  'provincial admin can view the match check-in roster'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.regional_admin_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  )),
  1,
  'regional admin can view a match in their region'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.remote_admin_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  )$sql$,
  'P0001',
  NULL::text,
  'regional admin cannot view a match outside their region'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.commissioner_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  )),
  1,
  'assigned match commissioner can view the check-in roster'
);
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  ) ->> 'verdict',
  'WARNING',
  'assigned match commissioner can perform check-in'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.manager_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  )$sql$,
  'P0001',
  NULL::text,
  'team manager cannot perform official match check-in'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.organizer_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  )),
  1,
  'event organizer can view the check-in roster'
);
SELECT extensions.is(
  public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  ) ->> 'verdict',
  'WARNING',
  'event organizer can perform check-in'
);
RESET ROLE;

SELECT pg_catalog.set_config(
  'request.jwt.claim.sub', current_setting('checkin_fixture.referee_one_id'), true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT public.check_in_match_player_rpc(
    current_setting('checkin_fixture.closed_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  )$sql$,
  'P0001',
  NULL::text,
  'postponed match rejects new check-ins'
);
RESET ROLE;

SET LOCAL ROLE anon;
SELECT extensions.throws_ok(
  $sql$SELECT public.get_match_player_checkin_roster_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid
  )$sql$,
  '42501',
  NULL::text,
  'anon cannot call the roster RPC'
);
SELECT extensions.throws_ok(
  $sql$SELECT public.check_in_match_player_rpc(
    current_setting('checkin_fixture.live_match_id')::uuid,
    current_setting('checkin_fixture.eligible_barcode')
  )$sql$,
  '42501',
  NULL::text,
  'anon cannot call the check-in RPC'
);
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $sql$SELECT * FROM public.match_player_checkins$sql$,
  '42501',
  NULL::text,
  'authenticated cannot read the check-in table directly'
);
RESET ROLE;

UPDATE public.event_teams
SET status = 'REJECTED'::public.event_team_status
WHERE id = current_setting('checkin_fixture.team_id')::uuid;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.event_player_jersey_locks
   WHERE team_id = current_setting('checkin_fixture.team_id')::uuid),
  0,
  'rejected team releases its jersey reservations'
);

SELECT * FROM extensions.finish();
ROLLBACK;