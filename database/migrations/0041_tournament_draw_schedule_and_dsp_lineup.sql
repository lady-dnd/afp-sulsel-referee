-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0024, 0025, 0026, 0038, 0039, and 0040 drafts.
-- Adds category-scoped draw constraints, roster-locked schedules, and authorized DSP data.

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
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.event_team_officials') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regtype('public.event_team_status') IS NULL
    OR to_regtype('public.tournament_stage_type') IS NULL
    OR to_regtype('public.match_status') IS NULL
    OR to_regtype('public.match_lineup_role') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required tournament, lineup, region, or authorization objects are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'created_by'), ('events', 'organizer_user_id'), ('events', 'kabupaten_kota_id'),
      ('event_categories', 'event_id'), ('event_categories', 'name'),
      ('event_categories', 'gender'), ('event_categories', 'match_duration_minutes'),
      ('event_teams', 'event_id'), ('event_teams', 'category_id'), ('event_teams', 'status'),
      ('event_teams', 'roster_locked'), ('event_teams', 'school_id'),
      ('event_teams', 'club_id'), ('event_teams', 'afk_regency_id'), ('event_teams', 'group_name'),
      ('event_matches', 'event_id'), ('event_matches', 'category_id'),
      ('event_matches', 'match_number'), ('event_matches', 'match_date'),
      ('event_matches', 'kickoff_time'), ('event_matches', 'scheduled_kickoff'),
      ('event_matches', 'team_a_name'), ('event_matches', 'team_b_name'),
      ('event_matches', 'home_team_id'), ('event_matches', 'away_team_id'),
      ('event_matches', 'stage_type'), ('event_matches', 'stage_round'), ('event_matches', 'round_number'),
      ('event_matches', 'status'), ('event_matches', 'status_code'),
      ('event_matches', 'referee_1_id'), ('event_matches', 'referee_2_id'),
      ('event_matches', 'referee_3_id'), ('event_matches', 'timekeeper_id'),
      ('event_matches', 'match_commissioner_id'), ('event_matches', 'court_name'),
      ('event_matches', 'venue_court'), ('event_matches', 'score_team_a'), ('event_matches', 'score_team_b'),
      ('event_team_rosters', 'team_id'), ('event_team_rosters', 'player_id'),
      ('event_team_rosters', 'screening_status'),
      ('event_teams', 'team_name'), ('event_teams', 'official_color_primary'), ('event_teams', 'manager_name'),
      ('event_team_officials', 'team_id'), ('event_team_officials', 'role'),
      ('event_team_officials', 'full_name'), ('event_team_officials', 'license_type'),
      ('event_team_officials', 'license_number'), ('event_team_officials', 'phone'),
      ('match_lineups', 'match_id'), ('match_lineups', 'team_id'), ('match_lineups', 'player_id'),
      ('match_lineups', 'roster_id'), ('match_lineups', 'jersey_number'),
      ('match_lineups', 'lineup_role'), ('match_lineups', 'position'), ('match_lineups', 'is_captain'),
      ('profiles', 'id'), ('profiles', 'full_name'), ('kabupaten_kota', 'id')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required draw, schedule, or DSP columns are missing';
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.key_column_usage AS key_row
    JOIN information_schema.constraint_column_usage AS target_row
      USING (constraint_catalog, constraint_schema, constraint_name)
    WHERE key_row.constraint_schema = 'public'
      AND key_row.table_name = 'event_matches'
      AND key_row.column_name = 'category_id'
      AND target_row.table_schema = 'public'
      AND target_row.table_name = 'event_categories'
      AND target_row.column_name = 'id'
  ) THEN
    ALTER TABLE public.event_matches
      ADD CONSTRAINT fk_event_matches_category
      FOREIGN KEY (category_id) REFERENCES public.event_categories(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.key_column_usage AS key_row
    JOIN information_schema.constraint_column_usage AS target_row
      USING (constraint_catalog, constraint_schema, constraint_name)
    WHERE key_row.constraint_schema = 'public'
      AND key_row.table_name = 'event_matches'
      AND key_row.column_name = 'home_team_id'
      AND target_row.table_schema = 'public'
      AND target_row.table_name = 'event_teams'
      AND target_row.column_name = 'id'
  ) THEN
    ALTER TABLE public.event_matches
      ADD CONSTRAINT fk_event_matches_home_team
      FOREIGN KEY (home_team_id) REFERENCES public.event_teams(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.key_column_usage AS key_row
    JOIN information_schema.constraint_column_usage AS target_row
      USING (constraint_catalog, constraint_schema, constraint_name)
    WHERE key_row.constraint_schema = 'public'
      AND key_row.table_name = 'event_matches'
      AND key_row.column_name = 'away_team_id'
      AND target_row.table_schema = 'public'
      AND target_row.table_name = 'event_teams'
      AND target_row.column_name = 'id'
  ) THEN
    ALTER TABLE public.event_matches
      ADD CONSTRAINT fk_event_matches_away_team
      FOREIGN KEY (away_team_id) REFERENCES public.event_teams(id) ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_event_matches_category_schedule
  ON public.event_matches (category_id, scheduled_kickoff, status_code);
CREATE INDEX IF NOT EXISTS idx_event_teams_draw_origin
  ON public.event_teams (event_id, category_id, school_id, club_id, afk_regency_id, status, roster_locked);

DROP FUNCTION IF EXISTS public.generate_tournament_schedule_rpc(uuid, uuid, text, text[], date, time, integer, integer, integer);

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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_team record;
  v_pair record;
  v_team_ids uuid[] := ARRAY[]::uuid[];
  v_team_names text[] := ARRAY[]::text[];
  v_assignments jsonb := '[]'::jsonb;
  v_pairings jsonb := '[]'::jsonb;
  v_byes jsonb := '[]'::jsonb;
  v_group_count integer;
  v_group_counts integer[];
  v_team_count integer := 0;
  v_group_index integer;
  v_first_index integer;
  v_selected_group integer;
  v_group_label text;
  v_origin text;
  v_match_number integer;
  v_match_count integer := 0;
  v_matches_today integer := 0;
  v_court_index integer;
  v_slot_index integer;
  v_start_minute integer;
  v_kickoff_minute integer;
  v_match_date date := p_start_date;
  v_kickoff_time time;
  v_court_name text;
  v_stage_type public.tournament_stage_type;
  v_stage_round text;
  v_first_team_id uuid;
  v_second_team_id uuid;
  v_first_team_name text;
  v_second_team_name text;
  v_first_group text;
  v_second_group text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_format IS NULL OR p_format NOT IN ('GROUP_AND_KNOCKOUT', 'SINGLE_ELIMINATION', 'ROUND_ROBIN') THEN
    RAISE EXCEPTION 'Format turnamen tidak didukung';
  END IF;
  IF p_courts IS NULL OR cardinality(p_courts) = 0
    OR EXISTS (SELECT 1 FROM unnest(p_courts) AS court(value) WHERE nullif(pg_catalog.btrim(court.value), '') IS NULL)
    OR p_start_date IS NULL OR p_daily_start_time IS NULL THEN
    RAISE EXCEPTION 'Lapangan, tanggal mulai, dan jam mulai wajib diisi';
  END IF;
  IF p_match_duration_minutes IS NULL OR p_match_duration_minutes <= 0
    OR p_break_minutes IS NULL OR p_break_minutes < 0
    OR p_matches_per_day_limit IS NULL OR p_matches_per_day_limit <= 0 THEN
    RAISE EXCEPTION 'Konfigurasi jadwal tidak valid';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event tidak ditemukan'; END IF;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR v_event.created_by = v_actor
    OR v_event.organizer_user_id = v_actor
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id)
    )
  ) THEN RAISE EXCEPTION 'Anda tidak memiliki hak akses untuk membuat jadwal turnamen ini'; END IF;

  SELECT * INTO v_category
  FROM public.event_categories
  WHERE id = p_category_id AND event_id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kategori tidak ditemukan dalam event ini'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.event_matches
    WHERE event_id = p_event_id AND category_id = p_category_id
      AND status_code IN ('in_progress', 'completed')
  ) THEN RAISE EXCEPTION 'Jadwal tidak dapat dibuat ulang setelah pertandingan dimulai atau selesai'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.event_matches
    WHERE event_id = p_event_id AND category_id = p_category_id
  ) THEN RAISE EXCEPTION 'Jadwal kategori ini sudah dibuat; hapus atau batalkan jadwal lama melalui alur resmi terlebih dahulu'; END IF;

  FOR v_team IN
    SELECT team_row.id, team_row.team_name, team_row.school_id, team_row.club_id,
      team_row.afk_regency_id, team_row.pot_number, team_row.seed_number, team_row.created_at,
      CASE
        WHEN team_row.school_id IS NOT NULL THEN 'S:' || team_row.school_id::text
        WHEN team_row.club_id IS NOT NULL THEN 'C:' || team_row.club_id::text
        WHEN team_row.afk_regency_id IS NOT NULL THEN 'A:' || team_row.afk_regency_id::text
        ELSE 'T:' || team_row.id::text
      END AS draw_origin
    FROM public.event_teams AS team_row
    WHERE team_row.event_id = p_event_id
      AND team_row.category_id = p_category_id
      AND team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status
      AND team_row.roster_locked
    ORDER BY
      CASE WHEN p_format = 'SINGLE_ELIMINATION' THEN pg_catalog.random() END,
      coalesce(team_row.pot_number, 1), coalesce(team_row.seed_number, 2147483647), team_row.created_at, team_row.id
  LOOP
    v_team_ids := array_append(v_team_ids, v_team.id);
    v_team_names := array_append(v_team_names, v_team.team_name);
    v_team_count := v_team_count + 1;
  END LOOP;
  IF v_team_count < 2 THEN
    RAISE EXCEPTION 'Minimal 2 tim OFFICIALLY_APPROVED dengan roster terkunci diperlukan (saat ini: %)', v_team_count;
  END IF;

  IF p_format = 'GROUP_AND_KNOCKOUT' THEN
    IF p_group_count IS NULL OR p_group_count < 2 OR p_group_count > v_team_count THEN
      RAISE EXCEPTION 'Jumlah grup harus antara 2 dan jumlah tim yang memenuhi syarat';
    END IF;
    IF v_team_count < p_group_count * 2 THEN
      RAISE EXCEPTION 'Setiap grup penyisihan wajib memiliki minimal dua tim';
    END IF;
    v_group_count := p_group_count;
    IF EXISTS (
      SELECT 1
      FROM (
        SELECT CASE
          WHEN school_id IS NOT NULL THEN 'S:' || school_id::text
          WHEN club_id IS NOT NULL THEN 'C:' || club_id::text
          WHEN afk_regency_id IS NOT NULL THEN 'A:' || afk_regency_id::text
          ELSE 'T:' || id::text
        END AS draw_origin, pg_catalog.count(*) AS origin_count
        FROM public.event_teams
        WHERE event_id = p_event_id AND category_id = p_category_id
          AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked
        GROUP BY 1
      ) AS origin_counts
      WHERE origin_counts.origin_count > v_group_count
    ) THEN
      RAISE EXCEPTION 'Undian anti-collision tidak mungkin: jumlah tim dari satu entitas melebihi jumlah grup';
    END IF;

    v_group_counts := array_fill(0, ARRAY[v_group_count]);
    FOR v_team IN
      SELECT eligible.*,
        (SELECT pg_catalog.count(*) FROM public.event_teams AS same_origin
         WHERE same_origin.event_id = p_event_id AND same_origin.category_id = p_category_id
           AND same_origin.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND same_origin.roster_locked
           AND (
             (eligible.school_id IS NOT NULL AND same_origin.school_id = eligible.school_id)
             OR (eligible.club_id IS NOT NULL AND same_origin.club_id = eligible.club_id)
             OR (eligible.afk_regency_id IS NOT NULL AND same_origin.afk_regency_id = eligible.afk_regency_id)
             OR (eligible.school_id IS NULL AND eligible.club_id IS NULL AND eligible.afk_regency_id IS NULL AND same_origin.id = eligible.id)
           )) AS origin_count,
        CASE
          WHEN eligible.school_id IS NOT NULL THEN 'S:' || eligible.school_id::text
          WHEN eligible.club_id IS NOT NULL THEN 'C:' || eligible.club_id::text
          WHEN eligible.afk_regency_id IS NOT NULL THEN 'A:' || eligible.afk_regency_id::text
          ELSE 'T:' || eligible.id::text
        END AS draw_origin
      FROM public.event_teams AS eligible
      WHERE eligible.event_id = p_event_id AND eligible.category_id = p_category_id
        AND eligible.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND eligible.roster_locked
      ORDER BY origin_count DESC, coalesce(eligible.pot_number, 1),
        coalesce(eligible.seed_number, 2147483647), pg_catalog.random()
    LOOP
      v_selected_group := NULL;
      FOR v_group_index IN 1..v_group_count LOOP
        v_group_label := pg_catalog.format('G%s', v_group_index);
        IF NOT EXISTS (
          SELECT 1 FROM pg_catalog.jsonb_array_elements(v_assignments) AS assigned(value)
          WHERE assigned.value->>'group_name' = v_group_label
            AND assigned.value->>'draw_origin' = v_team.draw_origin
        ) AND (v_selected_group IS NULL OR v_group_counts[v_group_index] < v_group_counts[v_selected_group]) THEN
          v_selected_group := v_group_index;
        END IF;
      END LOOP;
      IF v_selected_group IS NULL THEN
        RAISE EXCEPTION 'Undian anti-collision gagal menempatkan tim %', v_team.team_name;
      END IF;
      v_group_label := pg_catalog.format('G%s', v_selected_group);
      v_group_counts[v_selected_group] := v_group_counts[v_selected_group] + 1;
      v_assignments := v_assignments || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'team_id', v_team.id, 'team_name', v_team.team_name,
        'draw_origin', v_team.draw_origin, 'group_name', v_group_label
      ));
      UPDATE public.event_teams
      SET group_name = v_group_label
      WHERE id = v_team.id;
    END LOOP;

    FOR v_pair IN
      SELECT first_team.value->>'team_id' AS first_id,
        second_team.value->>'team_id' AS second_id,
        first_team.value->>'team_name' AS first_name,
        second_team.value->>'team_name' AS second_name,
        first_team.value->>'group_name' AS group_label
      FROM pg_catalog.jsonb_array_elements(v_assignments) AS first_team(value)
      JOIN pg_catalog.jsonb_array_elements(v_assignments) AS second_team(value)
        ON first_team.value->>'group_name' = second_team.value->>'group_name'
        AND first_team.value->>'team_id' < second_team.value->>'team_id'
      ORDER BY first_team.value->>'group_name', first_team.value->>'team_name', second_team.value->>'team_name'
    LOOP
      v_pairings := v_pairings || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'home_team_id', v_pair.first_id, 'away_team_id', v_pair.second_id,
        'home_team_name', v_pair.first_name, 'away_team_name', v_pair.second_name,
        'group_name', v_pair.group_label, 'stage_round', 'Penyisihan ' || v_pair.group_label,
        'stage_type', 'GROUP_STAGE', 'round_number', 1
      ));
    END LOOP;
  ELSIF p_format = 'ROUND_ROBIN' THEN
    UPDATE public.event_teams SET group_name = NULL
    WHERE event_id = p_event_id AND category_id = p_category_id
      AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked;
    FOR v_pair IN
      SELECT first_row.id AS first_id, second_row.id AS second_id,
        first_row.team_name AS first_name, second_row.team_name AS second_name
      FROM public.event_teams AS first_row
      JOIN public.event_teams AS second_row
        ON first_row.event_id = second_row.event_id
        AND first_row.category_id = second_row.category_id
        AND first_row.id < second_row.id
      WHERE first_row.event_id = p_event_id AND first_row.category_id = p_category_id
        AND first_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND first_row.roster_locked
        AND second_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status AND second_row.roster_locked
      ORDER BY first_row.team_name, second_row.team_name
    LOOP
      v_pairings := v_pairings || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'home_team_id', v_pair.first_id, 'away_team_id', v_pair.second_id,
        'home_team_name', v_pair.first_name, 'away_team_name', v_pair.second_name,
        'group_name', NULL, 'stage_round', 'Round Robin',
        'stage_type', 'GROUP_STAGE', 'round_number', 1
      ));
    END LOOP;
  ELSE
    UPDATE public.event_teams SET group_name = NULL
    WHERE event_id = p_event_id AND category_id = p_category_id
      AND status = 'OFFICIALLY_APPROVED'::public.event_team_status AND roster_locked;
    v_first_index := 1;
    IF v_team_count % 2 = 1 THEN
      v_byes := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'team_id', v_team_ids[1], 'team_name', v_team_names[1]
      ));
      v_first_index := 2;
    END IF;
    FOR v_group_index IN 1..(v_team_count / 2) LOOP
      v_pairings := v_pairings || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'home_team_id', v_team_ids[v_first_index + ((v_group_index - 1) * 2)],
        'away_team_id', v_team_ids[v_first_index + ((v_group_index - 1) * 2) + 1],
        'home_team_name', v_team_names[v_first_index + ((v_group_index - 1) * 2)],
        'away_team_name', v_team_names[v_first_index + ((v_group_index - 1) * 2) + 1],
        'group_name', NULL, 'stage_round', 'Babak Gugur',
        'stage_type', CASE
          WHEN v_team_count <= 2 THEN 'FINAL'
          WHEN v_team_count <= 4 THEN 'SEMI_FINAL'
          WHEN v_team_count <= 8 THEN 'QUARTER_FINAL'
          WHEN v_team_count <= 16 THEN 'ROUND_OF_16'
          ELSE 'ROUND_OF_32'
        END,
        'round_number', 1
      ));
    END LOOP;
  END IF;

  IF pg_catalog.jsonb_array_length(v_pairings) = 0 THEN
    RAISE EXCEPTION 'Tidak ada pasangan pertandingan yang dapat dijadwalkan';
  END IF;

  SELECT coalesce(pg_catalog.max(match_number), 0) + 1 INTO v_match_number
  FROM public.event_matches WHERE event_id = p_event_id;
  v_start_minute := (pg_catalog.date_part('hour', p_daily_start_time)::integer * 60)
    + pg_catalog.date_part('minute', p_daily_start_time)::integer;

  FOR v_pair IN SELECT value FROM pg_catalog.jsonb_array_elements(v_pairings)
  LOOP
    IF v_matches_today >= p_matches_per_day_limit THEN
      v_match_date := v_match_date + 1;
      v_matches_today := 0;
    END IF;
    v_court_index := (v_matches_today % cardinality(p_courts)) + 1;
    v_slot_index := v_matches_today / cardinality(p_courts);
    v_kickoff_minute := v_start_minute + v_slot_index * (p_match_duration_minutes + p_break_minutes);
    IF v_kickoff_minute >= 1440 THEN
      v_match_date := v_match_date + (v_kickoff_minute / 1440);
      v_kickoff_minute := v_kickoff_minute % 1440;
    END IF;
    v_kickoff_time := pg_catalog.make_time(v_kickoff_minute / 60, v_kickoff_minute % 60, 0);
    v_court_name := p_courts[v_court_index];
    v_first_team_id := (v_pair.value->>'home_team_id')::uuid;
    v_second_team_id := (v_pair.value->>'away_team_id')::uuid;
    v_first_team_name := v_pair.value->>'home_team_name';
    v_second_team_name := v_pair.value->>'away_team_name';
    v_group_label := v_pair.value->>'group_name';
    v_stage_round := v_pair.value->>'stage_round';
    v_stage_type := (v_pair.value->>'stage_type')::public.tournament_stage_type;

    INSERT INTO public.event_matches (
      event_id, category_id, match_number, match_date, kickoff_time, scheduled_kickoff,
      court_name, venue_court, home_team_id, away_team_id, team_a_name, team_b_name,
      group_name, score_team_a, score_team_b, score_a, score_b,
      fouls_a_half_1, fouls_b_half_1, fouls_a_half_2, fouls_b_half_2,
      status, status_code, stage_round, stage_type, round_number
    ) VALUES (
      p_event_id, p_category_id, v_match_number, v_match_date, v_kickoff_time,
      (v_match_date + v_kickoff_time) AT TIME ZONE 'Asia/Makassar',
      v_court_name, v_court_name, v_first_team_id, v_second_team_id,
      v_first_team_name, v_second_team_name, v_group_label,
      0, 0, 0, 0, 0, 0, 0, 0,
      'scheduled', 'scheduled'::public.match_status, v_stage_round, v_stage_type, 1
    );
    v_match_number := v_match_number + 1;
    v_matches_today := v_matches_today + 1;
    v_match_count := v_match_count + 1;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'total_matches_created', v_match_count,
    'teams_scheduled', v_team_count,
    'groups', CASE WHEN p_format = 'GROUP_AND_KNOCKOUT' THEN v_assignments ELSE '[]'::jsonb END,
    'bye_teams', v_byes,
    'category_name', v_category.name,
    'matches', coalesce((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'match_number', match_row.match_number,
        'match_date', match_row.match_date,
        'kickoff_time', match_row.kickoff_time,
        'court_name', coalesce(match_row.court_name, match_row.venue_court),
        'team_a_name', match_row.team_a_name,
        'team_b_name', match_row.team_b_name,
        'stage_round', match_row.stage_round,
        'group_name', match_row.group_name
      ) ORDER BY match_row.match_number)
      FROM public.event_matches AS match_row
      WHERE match_row.event_id = p_event_id AND match_row.category_id = p_category_id
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_match_dsp_official_document_rpc(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_match public.event_matches%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_home public.event_teams%ROWTYPE;
  v_away public.event_teams%ROWTYPE;
  v_document jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_match FROM public.event_matches WHERE id = p_match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pertandingan tidak ditemukan'; END IF;
  IF v_match.home_team_id IS NULL OR v_match.away_team_id IS NULL THEN
    RAISE EXCEPTION 'DSP resmi hanya tersedia setelah kedua tim ditetapkan';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_match.event_id;
  SELECT * INTO v_category FROM public.event_categories WHERE id = v_match.category_id;
  SELECT * INTO v_home FROM public.event_teams WHERE id = v_match.home_team_id;
  SELECT * INTO v_away FROM public.event_teams WHERE id = v_match.away_team_id;
  IF NOT (
    public.is_admin_provinsi(v_actor)
    OR v_event.created_by = v_actor
    OR v_event.organizer_user_id = v_actor
    OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id))
    OR v_match.referee_1_id = v_actor
    OR v_match.referee_2_id = v_actor
    OR v_match.referee_3_id = v_actor
    OR v_match.timekeeper_id = v_actor
    OR v_match.match_commissioner_id = v_actor
    OR EXISTS (
      SELECT 1 FROM public.event_teams AS managed_team
      WHERE managed_team.id IN (v_home.id, v_away.id)
        AND managed_team.manager_user_id = v_actor
    )
  ) THEN RAISE EXCEPTION 'Anda tidak berwenang melihat DSP pertandingan ini'; END IF;

  SELECT pg_catalog.jsonb_build_object(
    'match', pg_catalog.jsonb_build_object(
      'id', v_match.id,
      'match_number', v_match.match_number,
      'match_date', v_match.match_date,
      'kickoff_time', v_match.kickoff_time,
      'scheduled_kickoff', v_match.scheduled_kickoff,
      'court_name', coalesce(v_match.court_name, v_match.venue_court, 'Lapangan 1'),
      'stage_round', coalesce(v_match.stage_round, 'Babak Penyisihan'),
      'status', v_match.status
    ),
    'event', pg_catalog.jsonb_build_object('id', v_event.id, 'name', v_event.name, 'location', v_event.location),
    'category', pg_catalog.jsonb_build_object(
      'id', v_category.id, 'name', v_category.name, 'gender', v_category.gender,
      'match_duration_minutes', v_category.match_duration_minutes
    ),
    'officials_match', pg_catalog.jsonb_build_object(
      'referee_1', coalesce((SELECT profile_row.full_name FROM public.profiles AS profile_row WHERE profile_row.id = v_match.referee_1_id), 'Belum ditentukan'),
      'referee_2', coalesce((SELECT profile_row.full_name FROM public.profiles AS profile_row WHERE profile_row.id = v_match.referee_2_id), 'Belum ditentukan'),
      'referee_3', coalesce((SELECT profile_row.full_name FROM public.profiles AS profile_row WHERE profile_row.id = v_match.referee_3_id), 'Belum ditentukan'),
      'timekeeper', coalesce((SELECT profile_row.full_name FROM public.profiles AS profile_row WHERE profile_row.id = v_match.timekeeper_id), 'Belum ditentukan'),
      'match_commissioner', coalesce((SELECT profile_row.full_name FROM public.profiles AS profile_row WHERE profile_row.id = v_match.match_commissioner_id), 'Belum ditentukan')
    ),
    'team_a', pg_catalog.jsonb_build_object(
      'id', v_home.id, 'name', v_home.team_name, 'jersey_color', v_home.official_color_primary,
      'manager_name', v_home.manager_name,
      'lineup', coalesce((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'lineup_id', lineup_row.id, 'player_id', lineup_row.player_id,
          'jersey_number', lineup_row.jersey_number, 'player_name', player_row.full_name,
          'lineup_role', lineup_row.lineup_role, 'position', lineup_row.position,
          'is_captain', lineup_row.is_captain
        ) ORDER BY (lineup_row.lineup_role = 'STARTER') DESC, lineup_row.jersey_number)
        FROM public.match_lineups AS lineup_row
        JOIN public.event_team_rosters AS roster_row
          ON roster_row.id = lineup_row.roster_id
          AND roster_row.team_id = v_home.id
          AND roster_row.player_id = lineup_row.player_id
          AND roster_row.screening_status = 'ELIGIBLE'::public.roster_player_status
        JOIN public.players AS player_row ON player_row.id = lineup_row.player_id
        WHERE lineup_row.match_id = p_match_id AND lineup_row.team_id = v_home.id
      ), '[]'::jsonb),
      'officials', coalesce((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'role', official_row.role, 'full_name', official_row.full_name,
          'license_type', official_row.license_type, 'license_number', official_row.license_number,
          'phone', official_row.phone
        ) ORDER BY official_row.role)
        FROM public.event_team_officials AS official_row
        WHERE official_row.team_id = v_home.id
          AND official_row.role IN ('HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC')
      ), '[]'::jsonb)
    ),
    'team_b', pg_catalog.jsonb_build_object(
      'id', v_away.id, 'name', v_away.team_name, 'jersey_color', v_away.official_color_primary,
      'manager_name', v_away.manager_name,
      'lineup', coalesce((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'lineup_id', lineup_row.id, 'player_id', lineup_row.player_id,
          'jersey_number', lineup_row.jersey_number, 'player_name', player_row.full_name,
          'lineup_role', lineup_row.lineup_role, 'position', lineup_row.position,
          'is_captain', lineup_row.is_captain
        ) ORDER BY (lineup_row.lineup_role = 'STARTER') DESC, lineup_row.jersey_number)
        FROM public.match_lineups AS lineup_row
        JOIN public.event_team_rosters AS roster_row
          ON roster_row.id = lineup_row.roster_id
          AND roster_row.team_id = v_away.id
          AND roster_row.player_id = lineup_row.player_id
          AND roster_row.screening_status = 'ELIGIBLE'::public.roster_player_status
        JOIN public.players AS player_row ON player_row.id = lineup_row.player_id
        WHERE lineup_row.match_id = p_match_id AND lineup_row.team_id = v_away.id
      ), '[]'::jsonb),
      'officials', coalesce((
        SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'role', official_row.role, 'full_name', official_row.full_name,
          'license_type', official_row.license_type, 'license_number', official_row.license_number,
          'phone', official_row.phone
        ) ORDER BY official_row.role)
        FROM public.event_team_officials AS official_row
        WHERE official_row.team_id = v_away.id
          AND official_row.role IN ('HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC')
      ), '[]'::jsonb)
    )
  ) INTO v_document;

  RETURN coalesce(v_document, pg_catalog.jsonb_build_object('match', pg_catalog.jsonb_build_object('id', v_match.id)));
END;
$$;

REVOKE ALL ON FUNCTION public.generate_tournament_schedule_rpc(uuid, uuid, text, text[], date, time, integer, integer, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_match_dsp_official_document_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_tournament_schedule_rpc(uuid, uuid, text, text[], date, time, integer, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_match_dsp_official_document_rpc(uuid) TO authenticated;

COMMIT;