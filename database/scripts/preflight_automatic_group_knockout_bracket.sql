-- Read-only preflight for automatic group-knockout draft dependencies.
BEGIN READ ONLY;

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_matches') IS NULL
    OR to_regprocedure('public.get_tournament_standings_rpc(uuid,uuid,character varying)') IS NULL
    OR to_regprocedure('public.generate_tournament_schedule_with_constraints_rpc(uuid,uuid,text,text[],date,time,time,integer,integer,integer,integer,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: bracket dependencies are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'end_date', 'date'),
      ('event_matches', 'category_id', 'uuid'),
      ('event_matches', 'home_team_id', 'uuid'),
      ('event_matches', 'away_team_id', 'uuid'),
      ('event_matches', 'team_a_name', 'text'),
      ('event_matches', 'team_b_name', 'text'),
      ('event_matches', 'home_placeholder', 'character varying'),
      ('event_matches', 'away_placeholder', 'character varying'),
      ('event_matches', 'match_date', 'date'),
      ('event_matches', 'kickoff_time', 'time without time zone'),
      ('event_matches', 'scheduled_kickoff', 'timestamp with time zone'),
      ('event_matches', 'stage_type', 'USER-DEFINED'),
      ('event_matches', 'stage_round', 'text'),
      ('event_matches', 'round_number', 'integer'),
      ('event_matches', 'score_a', 'integer'),
      ('event_matches', 'score_b', 'integer')
    ) AS required(table_name, column_name, data_type)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
      AND actual.data_type = required.data_type
    WHERE actual.column_name IS NULL
  ) THEN RAISE EXCEPTION 'Preflight failed: bracket column types differ from expected contracts'; END IF;

  IF EXISTS (
    SELECT required.enum_value
    FROM (VALUES ('GROUP_STAGE'), ('ROUND_OF_16'), ('QUARTER_FINAL'), ('SEMI_FINAL'), ('THIRD_PLACE'), ('FINAL'))
      AS required(enum_value)
    LEFT JOIN pg_catalog.pg_enum AS actual
      ON actual.enumlabel = required.enum_value
      AND actual.enumtypid = 'public.tournament_stage_type'::regtype
    WHERE actual.enumlabel IS NULL
  ) THEN RAISE EXCEPTION 'Preflight failed: tournament stage enum values are incomplete'; END IF;

  IF to_regclass('public.match_bracket_slots') IS NOT NULL THEN
    IF NOT coalesce((
      SELECT relrowsecurity FROM pg_catalog.pg_class
      WHERE oid = 'public.match_bracket_slots'::regclass
    ), false) THEN
      RAISE EXCEPTION 'Preflight failed: existing match_bracket_slots has RLS disabled';
    END IF;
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
    ) THEN RAISE EXCEPTION 'Preflight failed: existing bracket source table structure is incompatible'; END IF;
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, udt_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'events' AND column_name = 'end_date')
    OR (table_name = 'event_matches' AND column_name IN (
      'category_id', 'home_team_id', 'away_team_id', 'home_placeholder', 'away_placeholder',
      'match_date', 'kickoff_time', 'scheduled_kickoff', 'stage_type', 'stage_round',
      'round_number', 'score_a', 'score_b'
    )))
ORDER BY table_name, ordinal_position;

SELECT procedure_row.proname, pg_catalog.pg_get_function_identity_arguments(procedure_row.oid) AS arguments,
  procedure_row.prosecdef, procedure_row.proconfig
FROM pg_catalog.pg_proc AS procedure_row
JOIN pg_catalog.pg_namespace AS namespace_row ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'public'
  AND procedure_row.proname IN (
    'get_tournament_standings_rpc',
    'generate_tournament_schedule_with_constraints_rpc'
  )
ORDER BY procedure_row.proname;

COMMIT;