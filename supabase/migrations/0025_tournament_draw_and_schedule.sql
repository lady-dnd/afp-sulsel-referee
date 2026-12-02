-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on approved 0016 match-sheet and 0024 tournament-entry drafts.
-- This migration adds additive draw/schedule columns and a role-gated schedule RPC.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.event_assignments') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR (
      SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'event_matches'
        AND column_name IN ('match_date', 'kickoff_time', 'scheduled_kickoff', 'team_a_name', 'team_b_name')
    ) <> 5 THEN
    RAISE EXCEPTION 'Preflight failed: required tournament base or 0016 match-sheet tables are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required AFP authorization helpers are missing';
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tournament_stage_type') THEN
    CREATE TYPE public.tournament_stage_type AS ENUM (
      'GROUP_STAGE', 'ROUND_OF_32', 'ROUND_OF_16', 'QUARTER_FINAL',
      'SEMI_FINAL', 'THIRD_PLACE', 'FINAL'
    );
  END IF;
END;
$$;

ALTER TABLE public.event_teams
  ADD COLUMN IF NOT EXISTS group_name varchar(10),
  ADD COLUMN IF NOT EXISTS seed_number integer,
  ADD COLUMN IF NOT EXISTS pot_number integer NOT NULL DEFAULT 1;

ALTER TABLE public.event_matches
  ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES public.event_categories(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS home_team_id uuid REFERENCES public.event_teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS away_team_id uuid REFERENCES public.event_teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stage_type public.tournament_stage_type NOT NULL DEFAULT 'GROUP_STAGE',
  ADD COLUMN IF NOT EXISTS group_name varchar(10),
  ADD COLUMN IF NOT EXISTS court_name varchar(100) DEFAULT 'Lapangan 1',
  ADD COLUMN IF NOT EXISTS round_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS home_placeholder varchar(100),
  ADD COLUMN IF NOT EXISTS away_placeholder varchar(100);

CREATE INDEX IF NOT EXISTS idx_event_matches_category_stage
  ON public.event_matches (event_id, category_id, stage_type, scheduled_kickoff);
CREATE INDEX IF NOT EXISTS idx_event_matches_teams
  ON public.event_matches (home_team_id, away_team_id);
CREATE INDEX IF NOT EXISTS idx_event_teams_group
  ON public.event_teams (category_id, group_name);

CREATE OR REPLACE FUNCTION public.generate_tournament_schedule_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_format text,
  p_courts text[],
  p_start_date date,
  p_daily_start_time time,
  p_match_duration_minutes integer,
  p_break_minutes integer,
  p_matches_per_day_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_id uuid := (SELECT auth.uid());
  event_row public.events%ROWTYPE;
  category_row public.event_categories%ROWTYPE;
  team_row public.event_teams%ROWTYPE;
  team_ids uuid[] := ARRAY[]::uuid[];
  team_names text[] := ARRAY[]::text[];
  team_count integer;
  match_number integer := 1;
  pair_index integer;
  court_index integer;
  court_name text;
  match_date date;
  kickoff_time time;
  slot_minutes integer;
  round_number integer;
  referee_1_id uuid;
  referee_2_id uuid;
  first_team_id uuid;
  second_team_id uuid;
  first_team_name text;
  second_team_name text;
  step_minutes integer;
  total_created integer := 0;
  pairings jsonb := '[]'::jsonb;
  dates_used jsonb := '[]'::jsonb;
  court_names jsonb := '[]'::jsonb;
  pair_count integer;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_format NOT IN ('GROUP_AND_KNOCKOUT', 'SINGLE_ELIMINATION', 'ROUND_ROBIN') THEN
    RAISE EXCEPTION 'Unsupported tournament format';
  END IF;
  IF p_courts IS NULL OR cardinality(p_courts) = 0 THEN
    RAISE EXCEPTION 'At least one court is required';
  END IF;
  IF p_match_duration_minutes IS NULL OR p_match_duration_minutes <= 0
    OR p_break_minutes IS NULL OR p_break_minutes < 0
    OR p_matches_per_day_limit IS NULL OR p_matches_per_day_limit <= 0 THEN
    RAISE EXCEPTION 'Invalid schedule configuration';
  END IF;

  SELECT * INTO event_row FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;

  IF NOT (
    public.is_admin_provinsi(caller_id)
    OR event_row.created_by = caller_id
    OR (
      public.has_role(caller_id, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(caller_id, event_row.kabupaten_kota_id)
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to generate this tournament schedule';
  END IF;

  SELECT * INTO category_row
  FROM public.event_categories
  WHERE id = p_category_id AND event_id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Category not found for event'; END IF;

  SELECT referee_id INTO referee_1_id
  FROM public.event_assignments
  WHERE event_id = p_event_id
    AND status = 'confirmed' AND deleted_at IS NULL
  ORDER BY created_at, referee_id
  LIMIT 1;

  SELECT referee_id INTO referee_2_id
  FROM public.event_assignments
  WHERE event_id = p_event_id
    AND status = 'confirmed' AND deleted_at IS NULL
    AND referee_id <> referee_1_id
  ORDER BY created_at, referee_id
  LIMIT 1;

  IF referee_1_id IS NULL OR referee_2_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Minimal dua wasit confirmed diperlukan untuk membuat lembar pertandingan.',
      'total_matches_created', 0,
      'dates', '[]'::jsonb,
      'courts', '[]'::jsonb
    );
  END IF;

  FOR team_row IN
    SELECT * FROM public.event_teams
    WHERE event_id = p_event_id
      AND category_id = p_category_id
      AND status = 'OFFICIALLY_APPROVED'
    ORDER BY coalesce(seed_number, 2147483647), team_name
  LOOP
    team_ids := team_ids || team_row.id;
    team_names := team_names || team_row.team_name;
  END LOOP;

  team_count := cardinality(team_ids);
  IF team_count < 2 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Minimal dua tim OFFICIALLY_APPROVED diperlukan.',
      'total_matches_created', 0,
      'dates', '[]'::jsonb,
      'courts', '[]'::jsonb
    );
  END IF;

  DELETE FROM public.event_matches
  WHERE event_id = p_event_id
    AND category_id = p_category_id
    AND status NOT IN ('in_progress', 'completed', 'abandoned')
    AND status_code NOT IN ('in_progress', 'completed');

  step_minutes := p_match_duration_minutes + p_break_minutes;
  pairings := '[]'::jsonb;

  IF p_format = 'ROUND_ROBIN' THEN
    -- Circle method implementation: first team is fixed, remaining teams rotate.
    DECLARE
      left_index integer;
      right_index integer;
      round_index integer;
      list_ids uuid[] := team_ids;
      list_names text[] := team_names;
      fixed_id uuid;
      fixed_name text;
      last_id uuid;
      last_name text;
      odd_id uuid;
    BEGIN
      IF team_count % 2 = 1 THEN
        list_ids := list_ids || pg_catalog.gen_random_uuid();
        list_names := list_names || '__BYE__';
      END IF;

      FOR round_index IN 1..cardinality(list_ids) - 1 LOOP
        FOR left_index IN 1..cardinality(list_ids) / 2 LOOP
          right_index := cardinality(list_ids) - left_index + 1;
          first_team_id := list_ids[left_index];
          second_team_id := list_ids[right_index];
          first_team_name := list_names[left_index];
          second_team_name := list_names[right_index];

          IF first_team_name <> '__BYE__' AND second_team_name <> '__BYE__' THEN
            pairings := pairings || pg_catalog.jsonb_build_object(
              'home_team_id', first_team_id,
              'away_team_id', second_team_id,
              'home_team_name', first_team_name,
              'away_team_name', second_team_name,
              'round_number', round_index
            );
          END IF;
        END LOOP;

        fixed_id := list_ids[1];
        fixed_name := list_names[1];
        last_id := list_ids[cardinality(list_ids)];
        last_name := list_names[cardinality(list_names)];
        list_ids := ARRAY[fixed_id, last_id] || list_ids[2:cardinality(list_ids)-1];
        list_names := ARRAY[fixed_name, last_name] || list_names[2:cardinality(list_names)-1];
      END LOOP;
    END;
  ELSE
    FOR pair_index IN 1..team_count - 1 LOOP
      IF (pair_index % 2) = 1 THEN
        first_team_id := team_ids[pair_index];
        second_team_id := team_ids[pair_index + 1];
        IF first_team_id IS NOT NULL AND second_team_id IS NOT NULL THEN
          first_team_name := team_names[pair_index];
          second_team_name := team_names[pair_index + 1];
          pairings := pairings || pg_catalog.jsonb_build_object(
            'home_team_id', first_team_id,
            'away_team_id', second_team_id,
            'home_team_name', first_team_name,
            'away_team_name', second_team_name,
            'round_number', 1
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  pair_count := pg_catalog.jsonb_array_length(pairings);
  match_date := p_start_date;
  court_index := 0;

  FOR pair_index IN 0..pair_count - 1 LOOP
    court_name := p_courts[(court_index % cardinality(p_courts)) + 1];
    round_number := ((pairings -> pair_index) ->> 'round_number')::integer;

    IF pair_index > 0 AND pair_index % p_matches_per_day_limit = 0 THEN
      match_date := match_date + 1;
    END IF;

       slot_minutes := pg_catalog.date_part('epoch', p_daily_start_time)::integer / 60
      + ((pair_index / cardinality(p_courts)) % p_matches_per_day_limit) * step_minutes;
    kickoff_time := pg_catalog.make_time(
      (slot_minutes / 60)::integer,
      (slot_minutes % 60)::integer,
      0.0
    );


    first_team_id := ((pairings -> pair_index) ->> 'home_team_id')::uuid;
    second_team_id := ((pairings -> pair_index) ->> 'away_team_id')::uuid;
    first_team_name := (pairings -> pair_index) ->> 'home_team_name';
    second_team_name := (pairings -> pair_index) ->> 'away_team_name';

    INSERT INTO public.event_matches (
      event_id, category_id, match_number, match_date, kickoff_time,
      scheduled_kickoff, venue_court, court_name,
      team_a_name, team_b_name, home_team_id, away_team_id,
      stage_type, round_number, referee_1_id, referee_2_id,
      status, status_code
    ) VALUES (
      p_event_id, p_category_id, match_number, match_date, kickoff_time,
      (match_date + kickoff_time) AT TIME ZONE 'Asia/Makassar', court_name, court_name,
      first_team_name, second_team_name, first_team_id, second_team_id,
      CASE WHEN p_format = 'ROUND_ROBIN' THEN 'GROUP_STAGE'::public.tournament_stage_type
           ELSE 'ROUND_OF_16'::public.tournament_stage_type END,
      round_number, referee_1_id, referee_2_id,
      'scheduled', 'scheduled'::public.match_status
    );

    match_number := match_number + 1;
    total_created := total_created + 1;
    court_index := court_index + 1;

    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(dates_used) AS date_row(value)
      WHERE date_row.value #>> '{}' = match_date::text
    ) THEN
      dates_used := dates_used || pg_catalog.to_jsonb(match_date);
    END IF;
    IF NOT p_courts::text[] @> ARRAY[court_name] THEN
      court_names := court_names;
    END IF;
  END LOOP;

  FOREACH court_name IN ARRAY p_courts LOOP
    court_names := court_names || pg_catalog.to_jsonb(court_name);
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'total_matches_created', total_created,
    'dates', dates_used,
    'courts', court_names
  );
END;
$$;

REVOKE ALL ON FUNCTION public.generate_tournament_schedule_rpc(uuid,uuid,text,text[],date,time,integer,integer,integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_tournament_schedule_rpc(uuid,uuid,text,text[],date,time,integer,integer,integer)
  TO authenticated;

COMMIT;
