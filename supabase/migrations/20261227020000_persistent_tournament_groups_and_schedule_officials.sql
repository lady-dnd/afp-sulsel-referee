-- DRAFT OFFLINE: review and staging approval required before deployment.
-- Uses existing event_teams.group_name and event_matches tables; preserves cancelled matches as audit history.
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
    OR to_regclass('public.event_assignments') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regtype('public.event_team_status') IS NULL
    OR to_regtype('public.match_status') IS NULL
    OR to_regtype('public.tournament_stage_type') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament scheduling or authorization dependency is missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'created_by'), ('events', 'organizer_user_id'), ('events', 'kabupaten_kota_id'),
      ('event_categories', 'event_id'), ('event_teams', 'event_id'),
      ('event_teams', 'category_id'), ('event_teams', 'team_name'),
      ('event_teams', 'status'), ('event_teams', 'roster_locked'), ('event_teams', 'group_name'),
      ('event_teams', 'school_id'), ('event_teams', 'club_id'), ('event_teams', 'afk_regency_id'),
      ('event_matches', 'event_id'), ('event_matches', 'category_id'), ('event_matches', 'match_number'),
      ('event_matches', 'match_date'), ('event_matches', 'kickoff_time'), ('event_matches', 'scheduled_kickoff'),
      ('event_matches', 'home_team_id'), ('event_matches', 'away_team_id'),
      ('event_matches', 'team_a_name'), ('event_matches', 'team_b_name'), ('event_matches', 'group_name'),
      ('event_matches', 'stage_type'), ('event_matches', 'stage_round'), ('event_matches', 'round_number'),
      ('event_matches', 'status'), ('event_matches', 'status_code'),
      ('event_matches', 'referee_1_id'), ('event_matches', 'referee_2_id'),
      ('event_matches', 'referee_3_id'), ('event_matches', 'timekeeper_id'),
      ('event_matches', 'match_commissioner_id'), ('event_assignments', 'event_id'),
      ('event_assignments', 'referee_id'), ('event_assignments', 'status'), ('profiles', 'id')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required tournament scheduling or official assignment column is missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_tournament_groups_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_group_count integer,
  p_assignments jsonb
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
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event tidak ditemukan'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR v_event.created_by = v_actor
    OR v_event.organizer_user_id = v_actor
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id))
  ) THEN RAISE EXCEPTION 'Anda tidak memiliki hak untuk mengatur grup event ini'; END IF;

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
      AND status_code <> 'cancelled'::public.match_status
  ) THEN RAISE EXCEPTION 'Pembagian grup tidak dapat diubah saat jadwal aktif tersedia'; END IF;
  IF p_group_count IS NULL OR p_group_count < 2 OR p_assignments IS NULL
    OR jsonb_typeof(p_assignments) <> 'array' THEN
    RAISE EXCEPTION 'Jumlah grup dan daftar penempatan tim wajib diisi';
  END IF;

  SELECT count(*) INTO v_team_count
  FROM public.event_teams
  WHERE event_id = p_event_id AND category_id = p_category_id
    AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked;
  IF v_team_count < p_group_count * 2 THEN
    RAISE EXCEPTION 'Setiap grup wajib memiliki minimal dua tim resmi dengan roster terkunci';
  END IF;
  IF jsonb_array_length(p_assignments) <> v_team_count THEN
    RAISE EXCEPTION 'Setiap tim resmi harus ditempatkan tepat satu kali';
  END IF;
  IF EXISTS (
    SELECT assignment.value->>'team_id'
    FROM jsonb_array_elements(p_assignments) AS assignment(value)
    GROUP BY assignment.value->>'team_id'
    HAVING count(*) <> 1
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_assignments) AS assignment(value)
    LEFT JOIN public.event_teams AS team_row
      ON team_row.id = (assignment.value->>'team_id')::uuid
      AND team_row.event_id = p_event_id
      AND team_row.category_id = p_category_id
      AND team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status
      AND team_row.roster_locked
    WHERE team_row.id IS NULL
  ) OR EXISTS (
    SELECT 1
    FROM public.event_teams AS team_row
    WHERE team_row.event_id = p_event_id AND team_row.category_id = p_category_id
      AND team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND team_row.roster_locked
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_assignments) AS assignment(value)
        WHERE assignment.value->>'team_id' = team_row.id::text
      )
  ) THEN RAISE EXCEPTION 'Daftar tim tidak sesuai dengan tim resmi pada kategori ini'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_assignments) AS assignment(value)
    WHERE assignment.value->>'group_name' !~ '^G[1-9][0-9]*$'
      OR (assignment.value->>'group_name')::text NOT IN (
        SELECT pg_catalog.format('G%s', group_index)
        FROM pg_catalog.generate_series(1, p_group_count) AS group_index
      )
  ) THEN RAISE EXCEPTION 'Nama grup harus berurutan dari G1 sampai G%s', p_group_count; END IF;
  IF EXISTS (
    SELECT groups.group_name
    FROM (
      SELECT assignment.value->>'group_name' AS group_name, count(*) AS team_count
      FROM jsonb_array_elements(p_assignments) AS assignment(value)
      GROUP BY assignment.value->>'group_name'
    ) AS groups
    WHERE groups.team_count < 2
  ) OR (
    SELECT count(DISTINCT assignment.value->>'group_name')
    FROM jsonb_array_elements(p_assignments) AS assignment(value)
  ) <> p_group_count THEN
    RAISE EXCEPTION 'Setiap grup G1 sampai G%s harus berisi minimal dua tim', p_group_count;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_assignments) AS left_assignment(value)
    JOIN jsonb_array_elements(p_assignments) AS right_assignment(value)
      ON left_assignment.value->>'group_name' = right_assignment.value->>'group_name'
      AND left_assignment.value->>'team_id' < right_assignment.value->>'team_id'
    JOIN public.event_teams AS left_team
      ON left_team.id = (left_assignment.value->>'team_id')::uuid
    JOIN public.event_teams AS right_team
      ON right_team.id = (right_assignment.value->>'team_id')::uuid
    WHERE coalesce(
      CASE WHEN left_team.school_id IS NOT NULL THEN 'S:' || left_team.school_id::text
        WHEN left_team.club_id IS NOT NULL THEN 'C:' || left_team.club_id::text
        WHEN left_team.afk_regency_id IS NOT NULL THEN 'A:' || left_team.afk_regency_id::text END,
      'T:' || left_team.id::text
    ) = coalesce(
      CASE WHEN right_team.school_id IS NOT NULL THEN 'S:' || right_team.school_id::text
        WHEN right_team.club_id IS NOT NULL THEN 'C:' || right_team.club_id::text
        WHEN right_team.afk_regency_id IS NOT NULL THEN 'A:' || right_team.afk_regency_id::text END,
      'T:' || right_team.id::text
    )
  ) THEN RAISE EXCEPTION 'Tim dengan asal sekolah, klub, atau AFK yang sama harus berada di grup berbeda'; END IF;

  UPDATE public.event_teams AS team_row
  SET group_name = assignment.value->>'group_name'
  FROM jsonb_array_elements(p_assignments) AS assignment(value)
  WHERE team_row.id = (assignment.value->>'team_id')::uuid;

  RETURN jsonb_build_object('success', true, 'groups', p_assignments);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_tournament_schedule_from_groups_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_format text,
  p_courts text[],
  p_start_date date,
  p_daily_start_time time,
  p_end_time time,
  p_match_duration_minutes integer,
  p_break_minutes integer,
  p_matches_per_day_limit integer,
  p_group_count integer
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
  v_matches_today integer := 0;
  v_matches_created integer := 0;
  v_match_number integer;
  v_daily_capacity integer;
  v_daily_limit integer;
  v_start_minute integer;
  v_step_minutes integer;
  v_match_date date := p_start_date;
  v_slot_index integer;
  v_kickoff_minute integer;
  v_court_name text;
  v_match_id uuid;
  v_pair record;
  v_matches jsonb := '[]'::jsonb;
  v_byes jsonb := '[]'::jsonb;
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
    OR p_break_minutes IS NULL OR p_break_minutes < 0 OR p_matches_per_day_limit IS NULL
    OR p_matches_per_day_limit <= 0 THEN
    RAISE EXCEPTION 'Konfigurasi jadwal tidak valid';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event tidak ditemukan'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR v_event.created_by = v_actor
    OR v_event.organizer_user_id = v_actor
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id))
  ) THEN RAISE EXCEPTION 'Anda tidak memiliki hak membuat jadwal turnamen ini'; END IF;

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
        AND (group_name IS NULL OR group_name !~ '^G[1-9][0-9]*$')
    ) THEN RAISE EXCEPTION 'Simpan pembagian grup yang lengkap sebelum membuat jadwal'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
        AND group_name NOT IN (
          SELECT pg_catalog.format('G%s', group_index)
          FROM pg_catalog.generate_series(1, p_group_count) AS group_index
        )
    ) OR (SELECT count(DISTINCT group_name) FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked) <> p_group_count
    OR EXISTS (
      SELECT group_name FROM public.event_teams
      WHERE event_id = p_event_id AND category_id = p_category_id
        AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
      GROUP BY group_name HAVING count(*) < 2
    ) THEN RAISE EXCEPTION 'Grup tersimpan tidak cocok dengan jumlah grup yang dipilih'; END IF;
  ELSE
    UPDATE public.event_teams SET group_name = NULL
    WHERE event_id = p_event_id AND category_id = p_category_id
      AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked;
  END IF;

  v_step_minutes := p_match_duration_minutes + p_break_minutes;
  v_daily_capacity := floor((extract(epoch FROM (p_end_time - p_daily_start_time)) / 60) / v_step_minutes)::integer
    * cardinality(p_courts);
  IF v_daily_capacity < 1 THEN RAISE EXCEPTION 'Jam operasional tidak menyediakan slot pertandingan'; END IF;
  v_daily_limit := least(p_matches_per_day_limit, v_daily_capacity);
  v_start_minute := extract(hour FROM p_daily_start_time)::integer * 60
    + extract(minute FROM p_daily_start_time)::integer;
  SELECT coalesce(max(match_number), 0) + 1 INTO v_match_number
  FROM public.event_matches WHERE event_id = p_event_id;

  IF p_format = 'GROUP_AND_KNOCKOUT' THEN
    FOR v_pair IN
      SELECT first_team.id AS home_id, second_team.id AS away_id,
        first_team.team_name AS home_name, second_team.team_name AS away_name,
        first_team.group_name, 'Penyisihan ' || first_team.group_name AS stage_round,
        'GROUP_STAGE'::public.tournament_stage_type AS stage_type
      FROM public.event_teams AS first_team
      JOIN public.event_teams AS second_team
        ON second_team.event_id = first_team.event_id
        AND second_team.category_id = first_team.category_id
        AND second_team.group_name = first_team.group_name
        AND first_team.id < second_team.id
      WHERE first_team.event_id = p_event_id AND first_team.category_id = p_category_id
        AND first_team.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND first_team.roster_locked
        AND second_team.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND second_team.roster_locked
      ORDER BY first_team.group_name, first_team.team_name, second_team.team_name
    LOOP
      IF v_matches_created > 0 AND v_matches_today >= v_daily_limit THEN
        v_match_date := v_match_date + 1;
        v_matches_today := 0;
      END IF;
      v_slot_index := v_matches_today / cardinality(p_courts);
      v_kickoff_minute := v_start_minute + v_slot_index * v_step_minutes;
      v_court_name := p_courts[(v_matches_today % cardinality(p_courts)) + 1];
      INSERT INTO public.event_matches (
        event_id, category_id, match_number, match_date, kickoff_time, scheduled_kickoff,
        court_name, venue_court, home_team_id, away_team_id, team_a_name, team_b_name,
        group_name, score_team_a, score_team_b, score_a, score_b,
        fouls_a_half_1, fouls_b_half_1, fouls_a_half_2, fouls_b_half_2,
        status, status_code, stage_round, stage_type, round_number
      ) VALUES (
        p_event_id, p_category_id, v_match_number, v_match_date,
        make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0),
        (v_match_date + make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0)) AT TIME ZONE 'Asia/Makassar',
        v_court_name, v_court_name, v_pair.home_id, v_pair.away_id, v_pair.home_name, v_pair.away_name,
        v_pair.group_name, 0, 0, 0, 0, 0, 0, 0, 0,
        'scheduled', 'scheduled'::public.match_status, v_pair.stage_round, v_pair.stage_type, 1
      ) RETURNING id INTO v_match_id;
      v_matches := v_matches || jsonb_build_array(jsonb_build_object(
        'id', v_match_id, 'match_number', v_match_number, 'match_date', v_match_date,
        'kickoff_time', make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0),
        'court_name', v_court_name, 'team_a_name', v_pair.home_name,
        'team_b_name', v_pair.away_name, 'stage_round', v_pair.stage_round,
        'group_name', v_pair.group_name
      ));
      v_match_number := v_match_number + 1;
      v_matches_created := v_matches_created + 1;
      v_matches_today := v_matches_today + 1;
    END LOOP;
  ELSE
    IF p_format = 'ROUND_ROBIN' THEN
      FOR v_pair IN
        SELECT first_team.id AS home_id, second_team.id AS away_id,
          first_team.team_name AS home_name, second_team.team_name AS away_name,
          NULL::text AS group_name, 'Round Robin'::text AS stage_round,
          'GROUP_STAGE'::public.tournament_stage_type AS stage_type
        FROM public.event_teams AS first_team
        JOIN public.event_teams AS second_team
          ON second_team.event_id = first_team.event_id
          AND second_team.category_id = first_team.category_id AND first_team.id < second_team.id
        WHERE first_team.event_id = p_event_id AND first_team.category_id = p_category_id
          AND first_team.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND first_team.roster_locked
          AND second_team.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND second_team.roster_locked
        ORDER BY first_team.team_name, second_team.team_name
      LOOP
        IF v_matches_created > 0 AND v_matches_today >= v_daily_limit THEN
          v_match_date := v_match_date + 1;
          v_matches_today := 0;
        END IF;
        v_slot_index := v_matches_today / cardinality(p_courts);
        v_kickoff_minute := v_start_minute + v_slot_index * v_step_minutes;
        v_court_name := p_courts[(v_matches_today % cardinality(p_courts)) + 1];
        INSERT INTO public.event_matches (
          event_id, category_id, match_number, match_date, kickoff_time, scheduled_kickoff,
          court_name, venue_court, home_team_id, away_team_id, team_a_name, team_b_name,
          group_name, score_team_a, score_team_b, score_a, score_b,
          fouls_a_half_1, fouls_b_half_1, fouls_a_half_2, fouls_b_half_2,
          status, status_code, stage_round, stage_type, round_number
        ) VALUES (
          p_event_id, p_category_id, v_match_number, v_match_date,
          make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0),
          (v_match_date + make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0)) AT TIME ZONE 'Asia/Makassar',
          v_court_name, v_court_name, v_pair.home_id, v_pair.away_id, v_pair.home_name, v_pair.away_name,
          NULL, 0, 0, 0, 0, 0, 0, 0, 0,
          'scheduled', 'scheduled'::public.match_status, v_pair.stage_round, v_pair.stage_type, 1
        ) RETURNING id INTO v_match_id;
        v_matches := v_matches || jsonb_build_array(jsonb_build_object(
          'id', v_match_id, 'match_number', v_match_number, 'match_date', v_match_date,
          'kickoff_time', make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0),
          'court_name', v_court_name, 'team_a_name', v_pair.home_name,
          'team_b_name', v_pair.away_name, 'stage_round', v_pair.stage_round, 'group_name', NULL
        ));
        v_match_number := v_match_number + 1;
        v_matches_created := v_matches_created + 1;
        v_matches_today := v_matches_today + 1;
      END LOOP;
    ELSE
      SELECT coalesce(jsonb_agg(jsonb_build_object('team_id', team_row.id, 'team_name', team_row.team_name)
        ORDER BY team_row.created_at, team_row.id) FILTER (WHERE team_number % 2 = 1 AND team_number = v_team_count), '[]'::jsonb)
      INTO v_byes
      FROM (
        SELECT team_row.id, team_row.team_name, team_row.created_at,
          row_number() OVER (ORDER BY team_row.created_at, team_row.id) AS team_number
        FROM public.event_teams AS team_row
        WHERE team_row.event_id = p_event_id AND team_row.category_id = p_category_id
          AND team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND team_row.roster_locked
      ) AS team_row;
      FOR v_pair IN
        SELECT first_team.id AS home_id, second_team.id AS away_id,
          first_team.team_name AS home_name, second_team.team_name AS away_name,
          NULL::text AS group_name, 'Babak Gugur'::text AS stage_round,
          CASE
            WHEN v_team_count <= 2 THEN 'FINAL'
            WHEN v_team_count <= 4 THEN 'SEMI_FINAL'
            WHEN v_team_count <= 8 THEN 'QUARTER_FINAL'
            WHEN v_team_count <= 16 THEN 'ROUND_OF_16'
            ELSE 'ROUND_OF_32'
          END::public.tournament_stage_type AS stage_type
        FROM (
          SELECT team_row.*, row_number() OVER (ORDER BY team_row.created_at, team_row.id) AS team_number
          FROM public.event_teams AS team_row
          WHERE team_row.event_id = p_event_id AND team_row.category_id = p_category_id
            AND team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND team_row.roster_locked
        ) AS first_team
        JOIN (
          SELECT team_row.*, row_number() OVER (ORDER BY team_row.created_at, team_row.id) AS team_number
          FROM public.event_teams AS team_row
          WHERE team_row.event_id = p_event_id AND team_row.category_id = p_category_id
            AND team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND team_row.roster_locked
        ) AS second_team ON second_team.team_number = first_team.team_number + 1
        WHERE first_team.team_number % 2 = 1 AND second_team.team_number <= v_team_count
        ORDER BY first_team.team_number
      LOOP
        IF v_matches_created > 0 AND v_matches_today >= v_daily_limit THEN
          v_match_date := v_match_date + 1;
          v_matches_today := 0;
        END IF;
        v_slot_index := v_matches_today / cardinality(p_courts);
        v_kickoff_minute := v_start_minute + v_slot_index * v_step_minutes;
        v_court_name := p_courts[(v_matches_today % cardinality(p_courts)) + 1];
        INSERT INTO public.event_matches (
          event_id, category_id, match_number, match_date, kickoff_time, scheduled_kickoff,
          court_name, venue_court, home_team_id, away_team_id, team_a_name, team_b_name,
          group_name, score_team_a, score_team_b, score_a, score_b,
          fouls_a_half_1, fouls_b_half_1, fouls_a_half_2, fouls_b_half_2,
          status, status_code, stage_round, stage_type, round_number
        ) VALUES (
          p_event_id, p_category_id, v_match_number, v_match_date,
          make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0),
          (v_match_date + make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0)) AT TIME ZONE 'Asia/Makassar',
          v_court_name, v_court_name, v_pair.home_id, v_pair.away_id, v_pair.home_name, v_pair.away_name,
          NULL, 0, 0, 0, 0, 0, 0, 0, 0,
          'scheduled', 'scheduled'::public.match_status, v_pair.stage_round, v_pair.stage_type, 1
        ) RETURNING id INTO v_match_id;
        v_matches := v_matches || jsonb_build_array(jsonb_build_object(
          'id', v_match_id, 'match_number', v_match_number, 'match_date', v_match_date,
          'kickoff_time', make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0),
          'court_name', v_court_name, 'team_a_name', v_pair.home_name,
          'team_b_name', v_pair.away_name, 'stage_round', v_pair.stage_round, 'group_name', NULL
        ));
        v_match_number := v_match_number + 1;
        v_matches_created := v_matches_created + 1;
        v_matches_today := v_matches_today + 1;
      END LOOP;
    END IF;
  END IF;

  IF v_matches_created = 0 THEN RAISE EXCEPTION 'Tidak ada pasangan pertandingan yang dapat dijadwalkan'; END IF;
  RETURN jsonb_build_object('success', true, 'total_matches_created', v_matches_created,
    'matches', v_matches, 'bye_teams', v_byes);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_tournament_schedule_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_format text,
  p_courts text[],
  p_start_date date,
  p_daily_start_time time,
  p_match_duration_minutes integer,
  p_break_minutes integer,
  p_matches_per_day_limit integer,
  p_group_count integer DEFAULT 4
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.generate_tournament_schedule_from_groups_rpc(
    p_event_id, p_category_id, p_format, p_courts, p_start_date,
    p_daily_start_time, time '23:59', p_match_duration_minutes,
    p_break_minutes, p_matches_per_day_limit, p_group_count
  );
$$;

CREATE OR REPLACE FUNCTION public.cancel_tournament_schedule_rpc(p_event_id uuid, p_category_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_cancelled integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event tidak ditemukan'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR v_event.created_by = v_actor
    OR v_event.organizer_user_id = v_actor
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id))
  ) THEN RAISE EXCEPTION 'Anda tidak memiliki hak membatalkan jadwal ini'; END IF;
  PERFORM 1 FROM public.event_categories WHERE id = p_category_id AND event_id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kategori tidak ditemukan dalam event ini'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.event_matches
    WHERE event_id = p_event_id AND category_id = p_category_id
      AND status_code IN ('in_progress'::public.match_status, 'completed'::public.match_status)
  ) THEN RAISE EXCEPTION 'Jadwal tidak dapat dibatalkan setelah pertandingan dimulai atau selesai'; END IF;
  UPDATE public.event_matches
  SET status = 'cancelled', status_code = 'cancelled'::public.match_status
  WHERE event_id = p_event_id AND category_id = p_category_id
    AND status_code IN ('scheduled'::public.match_status, 'postponed'::public.match_status);
  GET DIAGNOSTICS v_cancelled = ROW_COUNT;
  IF v_cancelled = 0 THEN RAISE EXCEPTION 'Tidak ada laga belum dimulai untuk dibatalkan'; END IF;
  RETURN jsonb_build_object('success', true, 'cancelled_matches', v_cancelled);
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_match_officials_rpc(
  p_match_id uuid,
  p_referee_1_id uuid DEFAULT NULL,
  p_referee_2_id uuid DEFAULT NULL,
  p_referee_3_id uuid DEFAULT NULL,
  p_timekeeper_id uuid DEFAULT NULL,
  p_match_commissioner_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_match public.event_matches%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_ids uuid[] := ARRAY[p_referee_1_id, p_referee_2_id, p_referee_3_id, p_timekeeper_id, p_match_commissioner_id];
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  SELECT * INTO v_event FROM public.events WHERE id = v_match.event_id;
  IF NOT (
    NOT public.has_role(v_actor, 'panitia'::public.app_role)
    AND (public.is_admin_provinsi(v_actor)
      OR v_event.created_by = v_actor
      OR v_event.organizer_user_id = v_actor
      OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
        AND public.is_same_region(v_actor, v_event.kabupaten_kota_id)))
  ) THEN RAISE EXCEPTION 'Peran ini hanya dapat membaca penempatan perangkat pertandingan'; END IF;
  IF (SELECT count(DISTINCT official_id) FROM unnest(v_ids) AS official_id WHERE official_id IS NOT NULL)
    <> (SELECT count(*) FROM unnest(v_ids) AS official_id WHERE official_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Satu wasit tidak boleh mengisi lebih dari satu posisi pada pertandingan yang sama';
  END IF;
  IF EXISTS (
    SELECT official_id FROM unnest(v_ids) AS official_id
    WHERE official_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.event_assignments AS assignment
      WHERE assignment.event_id = v_match.event_id
        AND assignment.referee_id = official_id
        AND assignment.status = 'confirmed'
    )
  ) THEN RAISE EXCEPTION 'Setiap perangkat harus merupakan wasit terkonfirmasi pada event ini'; END IF;

  UPDATE public.event_matches
  SET referee_1_id = p_referee_1_id,
      referee_2_id = p_referee_2_id,
      referee_3_id = p_referee_3_id,
      timekeeper_id = p_timekeeper_id,
      match_commissioner_id = p_match_commissioner_id
  WHERE id = p_match_id;
  RETURN jsonb_build_object('success', true, 'match_id', p_match_id);
END;
$$;

REVOKE ALL ON FUNCTION public.save_tournament_groups_rpc(uuid, uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.generate_tournament_schedule_from_groups_rpc(uuid, uuid, text, text[], date, time, time, integer, integer, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.generate_tournament_schedule_rpc(uuid, uuid, text, text[], date, time, integer, integer, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_tournament_schedule_rpc(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_match_officials_rpc(uuid, uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_tournament_groups_rpc(uuid, uuid, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_tournament_schedule_from_groups_rpc(uuid, uuid, text, text[], date, time, time, integer, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_tournament_schedule_rpc(uuid, uuid, text, text[], date, time, integer, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_tournament_schedule_rpc(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_match_officials_rpc(uuid, uuid, uuid, uuid, uuid, uuid) TO authenticated;
COMMIT;