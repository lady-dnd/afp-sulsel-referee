-- DRAFT OFFLINE: review, preflight, and staging approval required before deployment.
-- Adds a validated persistence RPC for schedules produced by the multi-field engine.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_matches') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament scheduling dependencies are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'end_date'),
      ('event_categories', 'match_duration_minutes'),
      ('event_teams', 'event_id'), ('event_teams', 'category_id'),
      ('event_teams', 'team_name'), ('event_teams', 'status'),
      ('event_teams', 'roster_locked'), ('event_teams', 'group_name'), ('event_teams', 'created_at'),
      ('event_matches', 'event_id'), ('event_matches', 'category_id'),
      ('event_matches', 'match_number'), ('event_matches', 'match_date'),
      ('event_matches', 'kickoff_time'), ('event_matches', 'scheduled_kickoff'),
      ('event_matches', 'court_name'), ('event_matches', 'venue_court'),
      ('event_matches', 'home_team_id'), ('event_matches', 'away_team_id'),
      ('event_matches', 'team_a_name'), ('event_matches', 'team_b_name'),
      ('event_matches', 'status'), ('event_matches', 'status_code'),
      ('event_matches', 'stage_round'), ('event_matches', 'stage_type'), ('event_matches', 'round_number')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN RAISE EXCEPTION 'Preflight failed: required scheduling columns are missing'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_tournament_schedule_with_constraints_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_format text,
  p_courts text[],
  p_start_date date,
  p_daily_start_time time,
  p_end_time time,
  p_match_duration_minutes integer,
  p_minimum_rest_minutes integer,
  p_matches_per_day_limit integer,
  p_group_count integer,
  p_schedule jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_team_count integer;
  v_expected_count integer;
  v_match_number integer;
  v_match_id uuid;
  v_match record;
  v_home public.event_teams%ROWTYPE;
  v_away public.event_teams%ROWTYPE;
  v_matches jsonb := '[]'::jsonb;
  v_byes jsonb := '[]'::jsonb;
  v_pairing_mismatch boolean;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_format NOT IN ('GROUP_AND_KNOCKOUT', 'SINGLE_ELIMINATION', 'ROUND_ROBIN') THEN
    RAISE EXCEPTION 'Format turnamen tidak didukung';
  END IF;
  IF p_courts IS NULL OR cardinality(p_courts) = 0
    OR EXISTS (SELECT 1 FROM unnest(p_courts) AS court(value) WHERE nullif(btrim(court.value), '') IS NULL)
    OR p_start_date IS NULL OR p_daily_start_time IS NULL OR p_end_time IS NULL
    OR p_end_time <= p_daily_start_time THEN
    RAISE EXCEPTION 'Lapangan dan rentang jam operasional wajib valid';
  END IF;
  IF p_match_duration_minutes IS NULL OR p_match_duration_minutes <= 0
    OR p_minimum_rest_minutes IS NULL OR p_minimum_rest_minutes < 0
    OR p_matches_per_day_limit IS NULL OR p_matches_per_day_limit <= 0
    OR p_schedule IS NULL OR jsonb_typeof(p_schedule) <> 'array' THEN
    RAISE EXCEPTION 'Konfigurasi jadwal tidak valid';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event tidak ditemukan'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR v_event.created_by = v_actor
    OR v_event.organizer_user_id = v_actor
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id))
  ) THEN RAISE EXCEPTION 'Anda tidak memiliki hak membuat jadwal turnamen ini'; END IF;
  IF v_event.end_date IS NOT NULL AND p_start_date > v_event.end_date THEN
    RAISE EXCEPTION 'Tanggal mulai jadwal melewati tanggal selesai event';
  END IF;

  PERFORM 1 FROM public.event_categories
  WHERE id = p_category_id AND event_id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kategori tidak ditemukan dalam event ini'; END IF;
  PERFORM 1 FROM public.event_teams
  WHERE event_id = p_event_id AND category_id = p_category_id
    AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
  FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.event_matches
    WHERE event_id = p_event_id AND category_id = p_category_id
      AND status_code IN ('in_progress'::public.match_status, 'completed'::public.match_status)
  ) THEN RAISE EXCEPTION 'Jadwal tidak dapat dibuat ulang setelah pertandingan dimulai atau selesai'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.event_matches
    WHERE event_id = p_event_id AND category_id = p_category_id
      AND status_code <> 'cancelled'::public.match_status
  ) THEN RAISE EXCEPTION 'Batalkan jadwal lama melalui alur resmi sebelum membuat jadwal baru'; END IF;

  SELECT count(*) INTO v_team_count
  FROM public.event_teams
  WHERE event_id = p_event_id AND category_id = p_category_id
    AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked;
  IF v_team_count < 2 THEN RAISE EXCEPTION 'Minimal dua tim resmi dengan roster terkunci diperlukan'; END IF;

  IF p_format = 'GROUP_AND_KNOCKOUT' THEN
    IF p_group_count IS NULL OR p_group_count < 2 OR v_team_count < p_group_count * 2 THEN
      RAISE EXCEPTION 'Jumlah grup atau jumlah tim tidak memenuhi syarat';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
        AND (group_name IS NULL OR group_name !~ '^G[1-9][0-9]*$'
          OR group_name NOT IN (
            SELECT pg_catalog.format('G%s', group_index)
            FROM pg_catalog.generate_series(1, p_group_count) AS group_index
          ))
    ) OR (SELECT count(DISTINCT group_name) FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked) <> p_group_count
    OR EXISTS (
      SELECT group_name FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
      GROUP BY group_name HAVING count(*) < 2
    ) THEN RAISE EXCEPTION 'Grup tersimpan tidak cocok dengan jumlah grup yang dipilih'; END IF;
    SELECT coalesce(sum(group_size * (group_size - 1) / 2), 0)::integer INTO v_expected_count
    FROM (
      SELECT count(*)::integer AS group_size FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
      GROUP BY group_name
    ) AS group_sizes;
  ELSIF p_format = 'ROUND_ROBIN' THEN
    SELECT (v_team_count * (v_team_count - 1) / 2)::integer INTO v_expected_count;
  ELSE
    SELECT floor(v_team_count / 2.0)::integer INTO v_expected_count;
  END IF;

  IF jsonb_array_length(p_schedule) <> v_expected_count THEN
    RAISE EXCEPTION 'Jumlah fixture jadwal tidak sesuai dengan format turnamen';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_schedule) AS scheduled(
      match_id text, home_team_id uuid, away_team_id uuid, match_date date,
      kickoff_time time, court_name text
    )
    LEFT JOIN public.event_teams AS home_team
      ON home_team.id = scheduled.home_team_id AND home_team.event_id = p_event_id
      AND home_team.category_id = p_category_id
      AND home_team.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND home_team.roster_locked
    LEFT JOIN public.event_teams AS away_team
      ON away_team.id = scheduled.away_team_id AND away_team.event_id = p_event_id
      AND away_team.category_id = p_category_id
      AND away_team.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND away_team.roster_locked
    WHERE scheduled.match_id IS NULL OR scheduled.match_id = ''
      OR scheduled.home_team_id IS NULL OR scheduled.away_team_id IS NULL
      OR scheduled.home_team_id = scheduled.away_team_id
      OR home_team.id IS NULL OR away_team.id IS NULL
      OR scheduled.match_date < p_start_date
      OR (v_event.end_date IS NOT NULL AND scheduled.match_date > v_event.end_date)
      OR scheduled.kickoff_time < p_daily_start_time
      OR scheduled.kickoff_time - p_daily_start_time + make_interval(mins => p_match_duration_minutes)
        > p_end_time - p_daily_start_time
      OR scheduled.court_name IS NULL OR scheduled.court_name <> ALL(p_courts)
  ) THEN RAISE EXCEPTION 'Jadwal memuat tim, lapangan, atau waktu yang tidak valid'; END IF;

  IF (SELECT count(DISTINCT scheduled.match_id)
      FROM jsonb_to_recordset(p_schedule) AS scheduled(match_id text)) <> v_expected_count THEN
    RAISE EXCEPTION 'ID fixture jadwal harus unik';
  END IF;

  IF p_format IN ('GROUP_AND_KNOCKOUT', 'ROUND_ROBIN') THEN
    WITH eligible AS (
      SELECT id, group_name FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
    ), expected_pairs AS (
      SELECT least(first_team.id, second_team.id) AS team_low,
        greatest(first_team.id, second_team.id) AS team_high
      FROM eligible AS first_team
      JOIN eligible AS second_team ON first_team.id < second_team.id
        AND (p_format = 'ROUND_ROBIN' OR first_team.group_name = second_team.group_name)
    ), supplied_pairs AS (
      SELECT least(scheduled.home_team_id, scheduled.away_team_id) AS team_low,
        greatest(scheduled.home_team_id, scheduled.away_team_id) AS team_high
      FROM jsonb_to_recordset(p_schedule) AS scheduled(home_team_id uuid, away_team_id uuid)
    )
    SELECT EXISTS (
      SELECT 1 FROM expected_pairs AS expected
      WHERE NOT EXISTS (SELECT 1 FROM supplied_pairs AS supplied
        WHERE supplied.team_low = expected.team_low AND supplied.team_high = expected.team_high)
    ) OR EXISTS (
      SELECT 1 FROM supplied_pairs AS supplied
      WHERE NOT EXISTS (SELECT 1 FROM expected_pairs AS expected
        WHERE expected.team_low = supplied.team_low AND expected.team_high = supplied.team_high)
    ) INTO v_pairing_mismatch;
  ELSE
    WITH ranked_teams AS (
      SELECT id, row_number() OVER (ORDER BY created_at, id) AS team_number
      FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
    ), expected_pairs AS (
      SELECT least(first_team.id, second_team.id) AS team_low,
        greatest(first_team.id, second_team.id) AS team_high
      FROM ranked_teams AS first_team
      JOIN ranked_teams AS second_team ON second_team.team_number = first_team.team_number + 1
      WHERE first_team.team_number % 2 = 1
    ), supplied_pairs AS (
      SELECT least(scheduled.home_team_id, scheduled.away_team_id) AS team_low,
        greatest(scheduled.home_team_id, scheduled.away_team_id) AS team_high
      FROM jsonb_to_recordset(p_schedule) AS scheduled(home_team_id uuid, away_team_id uuid)
    )
    SELECT EXISTS (
      SELECT 1 FROM expected_pairs AS expected
      WHERE NOT EXISTS (SELECT 1 FROM supplied_pairs AS supplied
        WHERE supplied.team_low = expected.team_low AND supplied.team_high = expected.team_high)
    ) OR EXISTS (
      SELECT 1 FROM supplied_pairs AS supplied
      WHERE NOT EXISTS (SELECT 1 FROM expected_pairs AS expected
        WHERE expected.team_low = supplied.team_low AND expected.team_high = supplied.team_high)
    ) INTO v_pairing_mismatch;
  END IF;
  IF v_pairing_mismatch THEN RAISE EXCEPTION 'Fixture jadwal tidak sesuai dengan format dan tim kategori'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_schedule) AS scheduled(match_date date)
    GROUP BY scheduled.match_date HAVING count(*) > p_matches_per_day_limit
  ) THEN RAISE EXCEPTION 'Batas pertandingan per hari terlampaui'; END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_schedule) AS first_match(
      match_id text, home_team_id uuid, away_team_id uuid, match_date date, kickoff_time time, court_name text
    )
    JOIN jsonb_to_recordset(p_schedule) AS second_match(
      match_id text, home_team_id uuid, away_team_id uuid, match_date date, kickoff_time time, court_name text
    ) ON first_match.match_id < second_match.match_id
    WHERE first_match.court_name = second_match.court_name
      AND (first_match.match_date + first_match.kickoff_time)
        < (second_match.match_date + second_match.kickoff_time) + make_interval(mins => p_match_duration_minutes)
      AND (first_match.match_date + first_match.kickoff_time) + make_interval(mins => p_match_duration_minutes)
        > (second_match.match_date + second_match.kickoff_time)
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_schedule) AS scheduled(
      match_date date, kickoff_time time, court_name text
    )
    JOIN public.event_matches AS existing
      ON existing.event_id = p_event_id
    LEFT JOIN public.event_categories AS existing_category ON existing_category.id = existing.category_id
    WHERE existing.status_code <> 'cancelled'::public.match_status
      AND coalesce(existing.court_name, existing.venue_court) = scheduled.court_name
      AND ((scheduled.match_date + scheduled.kickoff_time) AT TIME ZONE 'Asia/Makassar')
        < existing.scheduled_kickoff
        + make_interval(mins => coalesce(existing_category.match_duration_minutes, p_match_duration_minutes))
      AND ((scheduled.match_date + scheduled.kickoff_time) AT TIME ZONE 'Asia/Makassar')
        + make_interval(mins => p_match_duration_minutes)
        > existing.scheduled_kickoff
  ) THEN RAISE EXCEPTION 'Lapangan sudah digunakan pada interval tersebut'; END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_schedule) AS first_match(
      match_id text, home_team_id uuid, away_team_id uuid, match_date date, kickoff_time time
    )
    JOIN jsonb_to_recordset(p_schedule) AS second_match(
      match_id text, home_team_id uuid, away_team_id uuid, match_date date, kickoff_time time
    ) ON first_match.match_id < second_match.match_id
    WHERE (first_match.home_team_id IN (second_match.home_team_id, second_match.away_team_id)
      OR first_match.away_team_id IN (second_match.home_team_id, second_match.away_team_id))
      AND (first_match.match_date + first_match.kickoff_time)
        < (second_match.match_date + second_match.kickoff_time)
          + make_interval(mins => p_match_duration_minutes + p_minimum_rest_minutes)
      AND (first_match.match_date + first_match.kickoff_time)
          + make_interval(mins => p_match_duration_minutes + p_minimum_rest_minutes)
        > (second_match.match_date + second_match.kickoff_time)
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_schedule) AS scheduled(
      home_team_id uuid, away_team_id uuid, match_date date, kickoff_time time
    )
    JOIN public.event_matches AS existing
      ON existing.event_id = p_event_id
    LEFT JOIN public.event_categories AS existing_category ON existing_category.id = existing.category_id
    WHERE existing.status_code <> 'cancelled'::public.match_status
      AND (scheduled.home_team_id IN (existing.home_team_id, existing.away_team_id)
        OR scheduled.away_team_id IN (existing.home_team_id, existing.away_team_id))
      AND ((scheduled.match_date + scheduled.kickoff_time) AT TIME ZONE 'Asia/Makassar')
        < existing.scheduled_kickoff
        + make_interval(mins => coalesce(existing_category.match_duration_minutes, p_match_duration_minutes) + p_minimum_rest_minutes)
      AND ((scheduled.match_date + scheduled.kickoff_time) AT TIME ZONE 'Asia/Makassar')
        + make_interval(mins => p_match_duration_minutes + p_minimum_rest_minutes) > existing.scheduled_kickoff
  ) THEN RAISE EXCEPTION 'Waktu istirahat minimum tim tidak terpenuhi'; END IF;

  SELECT coalesce(max(match_number), 0) + 1 INTO v_match_number
  FROM public.event_matches WHERE event_id = p_event_id;

  FOR v_match IN
    SELECT scheduled.*
    FROM jsonb_to_recordset(p_schedule) AS scheduled(
      match_id text, home_team_id uuid, away_team_id uuid, match_date date,
      kickoff_time time, court_name text
    )
    ORDER BY scheduled.match_date, scheduled.kickoff_time, scheduled.court_name, scheduled.match_id
  LOOP
    SELECT * INTO v_home FROM public.event_teams WHERE id = v_match.home_team_id;
    SELECT * INTO v_away FROM public.event_teams WHERE id = v_match.away_team_id;
    INSERT INTO public.event_matches (
      event_id, category_id, match_number, match_date, kickoff_time, scheduled_kickoff,
      court_name, venue_court, home_team_id, away_team_id, team_a_name, team_b_name,
      group_name, score_team_a, score_team_b, score_a, score_b,
      fouls_a_half_1, fouls_b_half_1, fouls_a_half_2, fouls_b_half_2,
      status, status_code, stage_round, stage_type, round_number
    ) VALUES (
      p_event_id, p_category_id, v_match_number, v_match.match_date, v_match.kickoff_time,
      (v_match.match_date + v_match.kickoff_time) AT TIME ZONE 'Asia/Makassar',
      v_match.court_name, v_match.court_name, v_home.id, v_away.id, v_home.team_name, v_away.team_name,
      CASE WHEN p_format = 'GROUP_AND_KNOCKOUT' THEN v_home.group_name ELSE NULL END,
      0, 0, 0, 0, 0, 0, 0, 0,
      'scheduled', 'scheduled'::public.match_status,
      CASE WHEN p_format = 'GROUP_AND_KNOCKOUT' THEN 'Penyisihan ' || v_home.group_name
        WHEN p_format = 'ROUND_ROBIN' THEN 'Round Robin' ELSE 'Babak Gugur' END,
      CASE WHEN p_format IN ('GROUP_AND_KNOCKOUT', 'ROUND_ROBIN') THEN 'GROUP_STAGE'
        WHEN v_team_count <= 2 THEN 'FINAL'
        WHEN v_team_count <= 4 THEN 'SEMI_FINAL'
        WHEN v_team_count <= 8 THEN 'QUARTER_FINAL'
        WHEN v_team_count <= 16 THEN 'ROUND_OF_16'
        ELSE 'ROUND_OF_32' END::public.tournament_stage_type,
      1
    ) RETURNING id INTO v_match_id;
    v_matches := v_matches || jsonb_build_array(jsonb_build_object(
      'id', v_match_id, 'match_number', v_match_number, 'match_date', v_match.match_date,
      'kickoff_time', v_match.kickoff_time, 'court_name', v_match.court_name,
      'team_a_name', v_home.team_name, 'team_b_name', v_away.team_name,
      'stage_round', CASE WHEN p_format = 'GROUP_AND_KNOCKOUT' THEN 'Penyisihan ' || v_home.group_name
        WHEN p_format = 'ROUND_ROBIN' THEN 'Round Robin' ELSE 'Babak Gugur' END,
      'group_name', CASE WHEN p_format = 'GROUP_AND_KNOCKOUT' THEN v_home.group_name ELSE NULL END
    ));
    v_match_number := v_match_number + 1;
  END LOOP;

  IF p_format = 'SINGLE_ELIMINATION' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('team_id', id, 'team_name', team_name)
      ORDER BY created_at, id), '[]'::jsonb) INTO v_byes
    FROM (
      SELECT id, team_name, created_at,
        row_number() OVER (ORDER BY created_at, id) AS team_number
      FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
    ) AS ranked
    WHERE team_number = v_team_count AND team_number % 2 = 1;
  END IF;

  RETURN jsonb_build_object('success', true, 'total_matches_created', v_expected_count,
    'matches', v_matches, 'bye_teams', v_byes);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_tournament_schedule_with_constraints_rpc(
  uuid, uuid, text, text[], date, time, time, integer, integer, integer, integer, jsonb
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.generate_tournament_schedule_from_groups_rpc(
  uuid, uuid, text, text[], date, time, time, integer, integer, integer, integer
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_tournament_schedule_rpc(
  uuid, uuid, text, text[], date, time, integer, integer, integer, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_tournament_schedule_with_constraints_rpc(
  uuid, uuid, text, text[], date, time, time, integer, integer, integer, integer, jsonb
) TO authenticated;

COMMIT;