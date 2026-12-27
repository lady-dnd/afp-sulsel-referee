-- Adds complete GROUP_AND_KNOCKOUT slots and advances qualifiers after valid results.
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
    OR to_regprocedure('public.get_tournament_standings_rpc(uuid,uuid,character varying)') IS NULL
    OR to_regprocedure('public.generate_tournament_schedule_with_constraints_rpc(uuid,uuid,text,text[],date,time,time,integer,integer,integer,integer,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament standings or constrained scheduling dependencies are missing';
  END IF;

  IF EXISTS (
    SELECT required.column_name
    FROM (VALUES
      ('event_matches', 'home_placeholder'), ('event_matches', 'away_placeholder'),
      ('event_matches', 'home_team_id'), ('event_matches', 'away_team_id'),
      ('event_matches', 'team_a_name'), ('event_matches', 'team_b_name'),
      ('event_matches', 'stage_type'), ('event_matches', 'stage_round'),
      ('event_matches', 'round_number'), ('event_matches', 'scheduled_kickoff'),
      ('event_matches', 'score_a'), ('event_matches', 'score_b')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN RAISE EXCEPTION 'Preflight failed: event_matches does not support bracket placeholders'; END IF;

  IF to_regclass('public.match_bracket_slots') IS NOT NULL THEN
    IF EXISTS (
      SELECT required.column_name
      FROM (VALUES
        ('match_id', 'uuid', 'NO'),
        ('slot_side', 'text', 'NO'),
        ('source_type', 'text', 'NO'),
        ('source_group_name', 'character varying', 'YES'),
        ('source_rank', 'integer', 'YES'),
        ('source_match_id', 'uuid', 'YES'),
        ('resolved_at', 'timestamp with time zone', 'YES')
      ) AS required(column_name, data_type, is_nullable)
      LEFT JOIN information_schema.columns AS actual
        ON actual.table_schema = 'public'
        AND actual.table_name = 'match_bracket_slots'
        AND actual.column_name = required.column_name
        AND actual.data_type = required.data_type
        AND actual.is_nullable = required.is_nullable
      WHERE actual.column_name IS NULL
    ) OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint
      WHERE conrelid = 'public.match_bracket_slots'::regclass
        AND contype = 'p'
        AND pg_catalog.pg_get_constraintdef(oid) = 'PRIMARY KEY (match_id, slot_side)'
    ) OR EXISTS (
      SELECT required.conname, required.contype
      FROM (VALUES
        ('match_bracket_slots_slot_side_check', 'c'),
        ('match_bracket_slots_source_type_check', 'c'),
        ('match_bracket_slots_source_shape', 'c'),
        ('match_bracket_slots_match_id_fkey', 'f'),
        ('match_bracket_slots_source_match_id_fkey', 'f')
      ) AS required(conname, contype)
      LEFT JOIN pg_catalog.pg_constraint AS actual
        ON actual.conrelid = 'public.match_bracket_slots'::regclass
        AND actual.conname = required.conname
        AND actual.contype = required.contype
      WHERE actual.oid IS NULL
    ) THEN
      RAISE EXCEPTION 'Preflight failed: existing match_bracket_slots is structurally incompatible';
    END IF;
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.match_bracket_slots (
  match_id uuid NOT NULL REFERENCES public.event_matches(id) ON DELETE CASCADE,
  slot_side text NOT NULL CHECK (slot_side IN ('home', 'away')),
  source_type text NOT NULL CHECK (source_type IN ('group_rank', 'match_winner', 'match_loser')),
  source_group_name varchar(10),
  source_rank integer,
  source_match_id uuid REFERENCES public.event_matches(id) ON DELETE CASCADE,
  resolved_at timestamptz,
  PRIMARY KEY (match_id, slot_side),
  CONSTRAINT match_bracket_slots_source_shape CHECK (
    (source_type = 'group_rank' AND source_group_name IS NOT NULL
      AND source_rank IN (1, 2) AND source_match_id IS NULL)
    OR
    (source_type IN ('match_winner', 'match_loser') AND source_group_name IS NULL
      AND source_rank IS NULL AND source_match_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_match_bracket_slots_source_match
  ON public.match_bracket_slots (source_match_id)
  WHERE source_match_id IS NOT NULL;
ALTER TABLE public.match_bracket_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.match_bracket_slots FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.generate_group_knockout_schedule_with_constraints_rpc(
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
  p_schedule jsonb,
  p_bracket_schedule jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
  v_bracket_matches jsonb := '[]'::jsonb;
  v_bracket_ids jsonb := '{}'::jsonb;
  v_match_number integer;
  v_match_id uuid;
  v_expected_rounds integer;
  v_round integer;
  v_expected_round_count integer;
  v_actual_round_count integer;
  v_expected_stage_type text;
  v_actual_stage_count integer;
  v_distinct_source_count integer;
  v_previous_round_end timestamptz;
  v_event_end_date date;
  v_new_match_count integer;
  v_slot record;
BEGIN
  IF p_format <> 'GROUP_AND_KNOCKOUT' THEN
    RAISE EXCEPTION 'RPC hanya menerima format Grup + Gugur';
  END IF;
  IF p_group_count IS NULL OR p_group_count NOT IN (2, 4, 8)
    OR p_bracket_schedule IS NULL OR jsonb_typeof(p_bracket_schedule) <> 'array' THEN
    RAISE EXCEPTION 'Bagan gugur mendukung 2, 4, atau 8 grup';
  END IF;
  IF jsonb_array_length(p_bracket_schedule) <> (p_group_count * 2) THEN
    RAISE EXCEPTION 'Jumlah slot bagan gugur tidak sesuai jumlah grup';
  END IF;

  v_result := public.generate_tournament_schedule_with_constraints_rpc(
    p_event_id, p_category_id, p_format, p_courts, p_start_date,
    p_daily_start_time, p_end_time, p_match_duration_minutes,
    p_minimum_rest_minutes, p_matches_per_day_limit, p_group_count, p_schedule
  );
  SELECT end_date INTO v_event_end_date FROM public.events WHERE id = p_event_id;

  v_expected_rounds := CASE p_group_count WHEN 2 THEN 2 WHEN 4 THEN 3 ELSE 4 END;
  FOR v_round IN 1..v_expected_rounds LOOP
    v_expected_round_count := p_group_count / (2 ^ (v_round - 1));
    v_expected_stage_type := CASE
      WHEN v_round = v_expected_rounds THEN 'FINAL'
      WHEN p_group_count = 8 AND v_round = 1 THEN 'ROUND_OF_16'
      WHEN (p_group_count = 8 AND v_round = 2)
        OR (p_group_count = 4 AND v_round = 1) THEN 'QUARTER_FINAL'
      ELSE 'SEMI_FINAL'
    END;
    SELECT count(*), count(*) FILTER (WHERE slot.stage_type = v_expected_stage_type)
    INTO v_actual_round_count, v_actual_stage_count
    FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
      round_number integer, stage_type text
    )
    WHERE slot.round_number = v_round;
    IF v_round = v_expected_rounds THEN
      IF v_actual_round_count <> 2
        OR v_actual_stage_count <> 1
        OR NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(p_bracket_schedule) AS slot(stage_type text)
          WHERE slot.stage_type = 'THIRD_PLACE'
            AND slot.round_number = v_round
        ) THEN
        RAISE EXCEPTION 'Susunan babak gugur tidak lengkap pada ronde %', v_round;
      END IF;
    ELSIF v_actual_round_count <> v_expected_round_count
      OR v_actual_stage_count <> v_expected_round_count THEN
      RAISE EXCEPTION 'Susunan babak gugur tidak lengkap pada ronde %', v_round;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
      match_key text, stage_type text, stage_round text, round_number integer,
      home_placeholder text, away_placeholder text,
      home_source_type text, home_source_group_name text, home_source_rank integer, home_source_match_key text,
      away_source_type text, away_source_group_name text, away_source_rank integer, away_source_match_key text,
      match_date date, kickoff_time time, court_name text
    )
    WHERE nullif(btrim(slot.match_key), '') IS NULL
      OR slot.round_number IS NULL OR slot.round_number < 1 OR slot.round_number > v_expected_rounds
      OR nullif(btrim(slot.stage_type), '') IS NULL OR nullif(btrim(slot.stage_round), '') IS NULL
      OR slot.stage_round IS DISTINCT FROM CASE slot.stage_type
        WHEN 'ROUND_OF_16' THEN 'Babak 16 Besar'
        WHEN 'QUARTER_FINAL' THEN 'Perempat Final'
        WHEN 'SEMI_FINAL' THEN 'Semi Final'
        WHEN 'THIRD_PLACE' THEN 'Perebutan Tempat Ketiga'
        WHEN 'FINAL' THEN 'Final'
        ELSE NULL
      END
      OR nullif(btrim(slot.home_placeholder), '') IS NULL
      OR nullif(btrim(slot.away_placeholder), '') IS NULL
      OR slot.home_source_type IS NULL OR slot.home_source_type NOT IN ('group_rank', 'match_winner', 'match_loser')
      OR slot.away_source_type IS NULL OR slot.away_source_type NOT IN ('group_rank', 'match_winner', 'match_loser')
      OR slot.match_date IS NULL OR slot.match_date < p_start_date
      OR (v_event_end_date IS NOT NULL AND slot.match_date > v_event_end_date)
      OR slot.kickoff_time IS NULL
      OR slot.kickoff_time < p_daily_start_time
      OR slot.kickoff_time + make_interval(mins => p_match_duration_minutes) > p_end_time
      OR slot.court_name IS NULL OR slot.court_name <> ALL(p_courts)
      OR (slot.round_number = 1 AND (
        slot.home_source_type <> 'group_rank' OR slot.away_source_type <> 'group_rank'
        OR slot.home_source_group_name IS NULL OR slot.away_source_group_name IS NULL
        OR slot.home_source_rank IS NULL OR slot.away_source_rank IS NULL
        OR slot.home_source_rank NOT IN (1, 2) OR slot.away_source_rank NOT IN (1, 2)
        OR slot.home_source_match_key IS NOT NULL OR slot.away_source_match_key IS NOT NULL
        OR slot.home_source_group_name NOT IN (
          SELECT pg_catalog.format('G%s', group_index)
          FROM pg_catalog.generate_series(1, p_group_count) AS group_index
        )
        OR slot.away_source_group_name NOT IN (
          SELECT pg_catalog.format('G%s', group_index)
          FROM pg_catalog.generate_series(1, p_group_count) AS group_index
        )
      ))
      OR (slot.round_number > 1 AND (
        (
          (slot.stage_type = 'THIRD_PLACE' AND (
            slot.home_source_type <> 'match_loser' OR slot.away_source_type <> 'match_loser'
          ))
          OR
          (slot.stage_type <> 'THIRD_PLACE' AND (
            slot.home_source_type <> 'match_winner' OR slot.away_source_type <> 'match_winner'
          ))
        )
        OR slot.home_source_match_key IS NULL OR slot.away_source_match_key IS NULL
        OR slot.home_source_group_name IS NOT NULL OR slot.away_source_group_name IS NOT NULL
        OR slot.home_source_rank IS NOT NULL OR slot.away_source_rank IS NOT NULL
      ))
  ) THEN RAISE EXCEPTION 'Slot bagan gugur memiliki sumber peserta atau jadwal yang tidak valid'; END IF;

  IF (SELECT count(DISTINCT slot.match_key)
      FROM jsonb_to_recordset(p_bracket_schedule) AS slot(match_key text))
      <> jsonb_array_length(p_bracket_schedule) THEN
    RAISE EXCEPTION 'Kunci slot bagan harus unik';
  END IF;

  SELECT count(DISTINCT source.group_name || ':' || source.source_rank)
  INTO v_distinct_source_count
  FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
    round_number integer,
    home_source_type text, home_source_group_name text, home_source_rank integer,
    away_source_type text, away_source_group_name text, away_source_rank integer
  )
  CROSS JOIN LATERAL (VALUES
    (slot.home_source_type, slot.home_source_group_name, slot.home_source_rank),
    (slot.away_source_type, slot.away_source_group_name, slot.away_source_rank)
  ) AS source(source_type, group_name, source_rank)
  WHERE slot.round_number = 1 AND source.source_type = 'group_rank';
  IF v_distinct_source_count <> p_group_count * 2 THEN
    RAISE EXCEPTION 'Setiap juara dan runner-up grup harus digunakan tepat satu kali';
  END IF;

  FOR v_round IN 2..v_expected_rounds LOOP
    SELECT count(DISTINCT source.source_match_key)
    INTO v_distinct_source_count
    FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
      round_number integer,
      home_source_match_key text, away_source_match_key text
    )
    CROSS JOIN LATERAL (VALUES
      (slot.home_source_match_key), (slot.away_source_match_key)
    ) AS source(source_match_key)
    WHERE slot.round_number = v_round;
    IF v_distinct_source_count <> p_group_count / (2 ^ (v_round - 2)) THEN
      RAISE EXCEPTION 'Sumber pemenang tidak lengkap pada ronde %', v_round;
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
        round_number integer,
        home_source_match_key text, away_source_match_key text
      )
      CROSS JOIN LATERAL (VALUES
        (slot.home_source_match_key), (slot.away_source_match_key)
      ) AS source(source_match_key)
      WHERE slot.round_number = v_round
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(p_bracket_schedule) AS parent(match_key text, round_number integer)
          WHERE parent.match_key = source.source_match_key AND parent.round_number = v_round - 1
        )
    ) THEN RAISE EXCEPTION 'Slot babak gugur merujuk ke laga induk yang tidak valid'; END IF;
  END LOOP;

  SELECT max(match_number) + 1 INTO v_match_number
  FROM public.event_matches WHERE event_id = p_event_id;

  SELECT max(scheduled_kickoff + make_interval(mins => p_match_duration_minutes))
  INTO v_previous_round_end
  FROM public.event_matches
  WHERE event_id = p_event_id AND category_id = p_category_id
    AND stage_type = 'GROUP_STAGE'::public.tournament_stage_type
    AND status_code <> 'cancelled'::public.match_status;

  IF EXISTS (
    WITH scheduled AS (
      SELECT slot.*,
        (slot.match_date + slot.kickoff_time) AT TIME ZONE 'Asia/Makassar' AS starts_at
      FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
        round_number integer, match_date date, kickoff_time time, court_name text
      )
    )
    SELECT 1 FROM scheduled
    WHERE (round_number = 1 AND starts_at < v_previous_round_end + make_interval(mins => p_minimum_rest_minutes))
  ) THEN RAISE EXCEPTION 'Babak gugur harus dimulai setelah penyisihan dan waktu istirahat minimum'; END IF;

  IF EXISTS (
    WITH scheduled AS (
      SELECT slot.*,
        (slot.match_date + slot.kickoff_time) AT TIME ZONE 'Asia/Makassar' AS starts_at
      FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
        round_number integer, match_date date, kickoff_time time, court_name text
      )
    ), round_bounds AS (
      SELECT round_number, min(starts_at) AS starts_at,
        max(starts_at) + make_interval(mins => p_match_duration_minutes) AS ends_at
      FROM scheduled GROUP BY round_number
    )
    SELECT 1 FROM round_bounds AS current_round
    JOIN round_bounds AS previous_round ON previous_round.round_number = current_round.round_number - 1
    WHERE current_round.starts_at < previous_round.ends_at + make_interval(mins => p_minimum_rest_minutes)
  ) THEN RAISE EXCEPTION 'Waktu istirahat minimum antarbabak gugur tidak terpenuhi'; END IF;

  IF EXISTS (
    WITH scheduled AS (
      SELECT slot.*,
        (slot.match_date + slot.kickoff_time) AT TIME ZONE 'Asia/Makassar' AS starts_at
      FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
        match_key text, match_date date, kickoff_time time, court_name text
      )
    )
    SELECT 1 FROM scheduled AS first_match
    JOIN scheduled AS second_match ON first_match.match_key < second_match.match_key
    WHERE first_match.court_name = second_match.court_name
      AND first_match.starts_at < second_match.starts_at + make_interval(mins => p_match_duration_minutes)
      AND first_match.starts_at + make_interval(mins => p_match_duration_minutes) > second_match.starts_at
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_bracket_schedule) AS scheduled(
      match_date date, kickoff_time time, court_name text
    )
    JOIN public.event_matches AS existing ON existing.event_id = p_event_id
    LEFT JOIN public.event_categories AS existing_category ON existing_category.id = existing.category_id
    WHERE existing.status_code <> 'cancelled'::public.match_status
      AND coalesce(existing.court_name, existing.venue_court) = scheduled.court_name
      AND ((scheduled.match_date + scheduled.kickoff_time) AT TIME ZONE 'Asia/Makassar')
        < existing.scheduled_kickoff + make_interval(mins => coalesce(existing_category.match_duration_minutes, p_match_duration_minutes))
      AND ((scheduled.match_date + scheduled.kickoff_time) AT TIME ZONE 'Asia/Makassar')
        + make_interval(mins => p_match_duration_minutes) > existing.scheduled_kickoff
  ) THEN RAISE EXCEPTION 'Slot babak gugur bertabrakan dengan jadwal lapangan'; END IF;

  IF EXISTS (
    WITH all_matches AS (
      SELECT match_date FROM jsonb_to_recordset(p_schedule) AS scheduled(match_date date)
      UNION ALL
      SELECT match_date FROM jsonb_to_recordset(p_bracket_schedule) AS scheduled(match_date date)
    )
    SELECT 1 FROM all_matches GROUP BY match_date HAVING count(*) > p_matches_per_day_limit
  ) THEN RAISE EXCEPTION 'Batas pertandingan per hari terlampaui pada jadwal lengkap'; END IF;

  FOR v_slot IN
    SELECT slot.*
    FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
      match_key text, stage_type text, stage_round text, round_number integer,
      home_placeholder text, away_placeholder text,
      match_date date, kickoff_time time, court_name text
    )
    ORDER BY slot.round_number, slot.match_date, slot.kickoff_time, slot.court_name, slot.match_key
  LOOP
    INSERT INTO public.event_matches (
      event_id, category_id, match_number, match_date, kickoff_time, scheduled_kickoff,
      court_name, venue_court, home_team_id, away_team_id, team_a_name, team_b_name,
      home_placeholder, away_placeholder, group_name,
      score_team_a, score_team_b, score_a, score_b,
      fouls_a_half_1, fouls_b_half_1, fouls_a_half_2, fouls_b_half_2,
      status, status_code, stage_round, stage_type, round_number
    ) VALUES (
      p_event_id, p_category_id, v_match_number, v_slot.match_date, v_slot.kickoff_time,
      (v_slot.match_date + v_slot.kickoff_time) AT TIME ZONE 'Asia/Makassar',
      v_slot.court_name, v_slot.court_name, NULL, NULL,
      v_slot.home_placeholder, v_slot.away_placeholder,
      v_slot.home_placeholder, v_slot.away_placeholder, NULL,
      0, 0, 0, 0, 0, 0, 0, 0,
      'scheduled', 'scheduled'::public.match_status,
      v_slot.stage_round, v_slot.stage_type::public.tournament_stage_type, v_slot.round_number
    ) RETURNING id INTO v_match_id;
    v_bracket_ids := v_bracket_ids || jsonb_build_object(v_slot.match_key, v_match_id);
    v_bracket_matches := v_bracket_matches || jsonb_build_array(jsonb_build_object(
      'id', v_match_id, 'match_number', v_match_number, 'match_date', v_slot.match_date,
      'kickoff_time', v_slot.kickoff_time, 'court_name', v_slot.court_name,
      'team_a_name', v_slot.home_placeholder, 'team_b_name', v_slot.away_placeholder,
      'stage_round', v_slot.stage_round, 'stage_type', v_slot.stage_type,
      'home_placeholder', v_slot.home_placeholder, 'away_placeholder', v_slot.away_placeholder
    ));
    v_match_number := v_match_number + 1;
  END LOOP;

  INSERT INTO public.match_bracket_slots (
    match_id, slot_side, source_type, source_group_name, source_rank, source_match_id
  )
  SELECT (v_bracket_ids->>slot.match_key)::uuid, 'home', slot.home_source_type,
    slot.home_source_group_name, slot.home_source_rank,
    CASE WHEN slot.home_source_match_key IS NULL THEN NULL
      ELSE (v_bracket_ids->>slot.home_source_match_key)::uuid END
  FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
    match_key text, home_source_type text, home_source_group_name text,
    home_source_rank integer, home_source_match_key text
  );
  INSERT INTO public.match_bracket_slots (
    match_id, slot_side, source_type, source_group_name, source_rank, source_match_id
  )
  SELECT (v_bracket_ids->>slot.match_key)::uuid, 'away', slot.away_source_type,
    slot.away_source_group_name, slot.away_source_rank,
    CASE WHEN slot.away_source_match_key IS NULL THEN NULL
      ELSE (v_bracket_ids->>slot.away_source_match_key)::uuid END
  FROM jsonb_to_recordset(p_bracket_schedule) AS slot(
    match_key text, away_source_type text, away_source_group_name text,
    away_source_rank integer, away_source_match_key text
  );

  SELECT count(*) INTO v_new_match_count FROM jsonb_array_elements(v_bracket_matches);
  v_result := jsonb_set(v_result, '{matches}', coalesce(v_result->'matches', '[]'::jsonb) || v_bracket_matches);
  v_result := jsonb_set(v_result, '{total_matches_created}',
    to_jsonb(coalesce((v_result->>'total_matches_created')::integer, 0) + v_new_match_count));
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_match_bracket_slots()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_standings jsonb;
  v_team_id uuid;
  v_team_name text;
  v_winner_id uuid;
  v_loser_id uuid;
  v_loser_team_name text;
  v_slot record;
BEGIN
  IF NEW.status_code <> 'completed'::public.match_status OR NEW.category_id IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM 1 FROM public.event_categories WHERE id = NEW.category_id FOR UPDATE;

  IF NEW.stage_type = 'GROUP_STAGE'::public.tournament_stage_type THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.match_bracket_slots AS slot_row
      JOIN public.event_matches AS target_match ON target_match.id = slot_row.match_id
      WHERE target_match.event_id = NEW.event_id AND target_match.category_id = NEW.category_id
        AND slot_row.source_type = 'group_rank' AND slot_row.resolved_at IS NULL
    ) OR EXISTS (
      SELECT 1 FROM public.event_matches
      WHERE event_id = NEW.event_id AND category_id = NEW.category_id
        AND stage_type = 'GROUP_STAGE'::public.tournament_stage_type
        AND status_code <> 'completed'::public.match_status
    ) THEN
      RETURN NEW;
    END IF;

    v_standings := public.get_tournament_standings_rpc(NEW.event_id, NEW.category_id, NULL);
    FOR v_slot IN
      SELECT slot_row.*, target_match.id AS target_id
      FROM public.match_bracket_slots AS slot_row
      JOIN public.event_matches AS target_match ON target_match.id = slot_row.match_id
      WHERE target_match.event_id = NEW.event_id AND target_match.category_id = NEW.category_id
        AND slot_row.source_type = 'group_rank' AND slot_row.resolved_at IS NULL
      FOR UPDATE OF slot_row, target_match
    LOOP
      SELECT (standing.value->>'teamId')::uuid, standing.value->>'teamName'
      INTO v_team_id, v_team_name
      FROM jsonb_array_elements(v_standings) AS standing(value)
      WHERE standing.value->>'groupName' = v_slot.source_group_name
        AND (standing.value->>'rank')::integer = v_slot.source_rank
      LIMIT 1;
      IF v_team_id IS NULL THEN RAISE EXCEPTION 'GROUP_QUALIFIER_NOT_FOUND'; END IF;

      IF v_slot.slot_side = 'home' THEN
        UPDATE public.event_matches SET home_team_id = v_team_id,
          team_a_name = v_team_name, home_placeholder = NULL
        WHERE id = v_slot.target_id;
      ELSE
        UPDATE public.event_matches SET away_team_id = v_team_id,
          team_b_name = v_team_name, away_placeholder = NULL
        WHERE id = v_slot.target_id;
      END IF;
      UPDATE public.match_bracket_slots SET resolved_at = now()
      WHERE match_id = v_slot.match_id AND slot_side = v_slot.slot_side;
    END LOOP;
    RETURN NEW;
  END IF;

  IF NEW.stage_type NOT IN (
    'ROUND_OF_32'::public.tournament_stage_type,
    'ROUND_OF_16'::public.tournament_stage_type,
    'QUARTER_FINAL'::public.tournament_stage_type,
    'SEMI_FINAL'::public.tournament_stage_type,
    'THIRD_PLACE'::public.tournament_stage_type,
    'FINAL'::public.tournament_stage_type
  ) THEN
    RETURN NEW;
  END IF;

  IF NEW.score_a = NEW.score_b THEN
    RAISE EXCEPTION 'KNOCKOUT_MATCH_REQUIRES_WINNER';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.match_bracket_slots
    WHERE source_match_id = NEW.id
      AND source_type IN ('match_winner', 'match_loser')
      AND resolved_at IS NULL
  ) THEN
    RETURN NEW;
  END IF;
  v_winner_id := CASE WHEN NEW.score_a > NEW.score_b THEN NEW.home_team_id ELSE NEW.away_team_id END;
  v_team_name := CASE WHEN NEW.score_a > NEW.score_b THEN NEW.team_a_name ELSE NEW.team_b_name END;
  v_loser_id := CASE WHEN NEW.score_a > NEW.score_b THEN NEW.away_team_id ELSE NEW.home_team_id END;
  v_loser_team_name := CASE WHEN NEW.score_a > NEW.score_b THEN NEW.team_b_name ELSE NEW.team_a_name END;
  IF v_winner_id IS NULL OR v_loser_id IS NULL THEN
    RAISE EXCEPTION 'KNOCKOUT_WINNER_TEAM_MISSING';
  END IF;

  FOR v_slot IN
    SELECT slot_row.*, target_match.id AS target_id
    FROM public.match_bracket_slots AS slot_row
    JOIN public.event_matches AS target_match ON target_match.id = slot_row.match_id
    WHERE slot_row.source_match_id = NEW.id AND slot_row.source_type = 'match_loser'
      AND slot_row.resolved_at IS NULL
    FOR UPDATE OF slot_row, target_match
  LOOP
    IF v_slot.slot_side = 'home' THEN
      UPDATE public.event_matches SET home_team_id = v_loser_id,
        team_a_name = v_loser_team_name, home_placeholder = NULL
      WHERE id = v_slot.target_id;
    ELSE
      UPDATE public.event_matches SET away_team_id = v_loser_id,
        team_b_name = v_loser_team_name, away_placeholder = NULL
      WHERE id = v_slot.target_id;
    END IF;
    UPDATE public.match_bracket_slots SET resolved_at = now()
    WHERE match_id = v_slot.match_id AND slot_side = v_slot.slot_side;
  END LOOP;

  FOR v_slot IN
    SELECT slot_row.*, target_match.id AS target_id
    FROM public.match_bracket_slots AS slot_row
    JOIN public.event_matches AS target_match ON target_match.id = slot_row.match_id
    WHERE slot_row.source_match_id = NEW.id AND slot_row.source_type = 'match_winner'
      AND slot_row.resolved_at IS NULL
    FOR UPDATE OF slot_row, target_match
  LOOP
    IF v_slot.slot_side = 'home' THEN
      UPDATE public.event_matches SET home_team_id = v_winner_id,
        team_a_name = v_team_name, home_placeholder = NULL
      WHERE id = v_slot.target_id;
    ELSE
      UPDATE public.event_matches SET away_team_id = v_winner_id,
        team_b_name = v_team_name, away_placeholder = NULL
      WHERE id = v_slot.target_id;
    END IF;
    UPDATE public.match_bracket_slots SET resolved_at = now()
    WHERE match_id = v_slot.match_id AND slot_side = v_slot.slot_side;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.advance_match_bracket_slots() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS advance_match_bracket_slots_after_completion ON public.event_matches;
CREATE TRIGGER advance_match_bracket_slots_after_completion
AFTER UPDATE OF status_code ON public.event_matches
FOR EACH ROW
WHEN (NEW.status_code = 'completed'::public.match_status
  AND OLD.status_code IS DISTINCT FROM 'completed'::public.match_status)
EXECUTE FUNCTION public.advance_match_bracket_slots();

REVOKE ALL ON FUNCTION public.generate_group_knockout_schedule_with_constraints_rpc(
  uuid, uuid, text, text[], date, time, time, integer, integer, integer, integer, jsonb, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_group_knockout_schedule_with_constraints_rpc(
  uuid, uuid, text, text[], date, time, time, integer, integer, integer, integer, jsonb, jsonb
) TO authenticated;

COMMIT;