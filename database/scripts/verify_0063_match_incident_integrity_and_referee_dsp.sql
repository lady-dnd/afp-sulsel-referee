BEGIN;
SET LOCAL statement_timeout = '30s';

DO $verify$
DECLARE
  v_trigger_function oid := to_regprocedure('public.record_accumulated_red_card()');
  v_total_function oid := to_regprocedure('public.recalculate_digital_match_totals()');
BEGIN
  IF v_trigger_function IS NULL OR v_total_function IS NULL THEN
    RAISE EXCEPTION 'Verification failed: accumulated-card or match-total function is missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    LEFT JOIN pg_catalog.pg_attrdef AS default_row
      ON default_row.adrelid = attribute.attrelid AND default_row.adnum = attribute.attnum
    WHERE attribute.attrelid = 'public.event_matches'::regclass
      AND attribute.attname IN (
        'fouls_a_extra_time_1', 'fouls_b_extra_time_1',
        'fouls_a_extra_time_2', 'fouls_b_extra_time_2'
      )
      AND NOT attribute.attisdropped
      AND (
        attribute.atttypid <> 'integer'::regtype
        OR NOT attribute.attnotnull
        OR pg_catalog.pg_get_expr(default_row.adbin, default_row.adrelid) IS DISTINCT FROM '0'
      )
  ) OR (
    SELECT pg_catalog.count(*)
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.event_matches'::regclass
      AND attribute.attname IN (
        'fouls_a_extra_time_1', 'fouls_b_extra_time_1',
        'fouls_a_extra_time_2', 'fouls_b_extra_time_2'
      )
      AND NOT attribute.attisdropped
  ) <> 4 THEN
    RAISE EXCEPTION 'Verification failed: extra-time foul total columns are missing or incompatible';
  END IF;

  IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public'] FROM pg_catalog.pg_proc WHERE oid = v_trigger_function)
    OR NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public'] FROM pg_catalog.pg_proc WHERE oid = v_total_function)
    OR has_function_privilege('authenticated', v_trigger_function, 'EXECUTE')
    OR has_function_privilege('anon', v_trigger_function, 'EXECUTE')
    OR has_function_privilege('authenticated', v_total_function, 'EXECUTE')
    OR has_function_privilege('anon', v_total_function, 'EXECUTE') THEN
    RAISE EXCEPTION 'Verification failed: trigger functions must have a fixed search_path and no client EXECUTE grants';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.match_incidents'::regclass
      AND tgname = 'recalculate_digital_match_totals_trigger'
      AND tgenabled = 'O' AND NOT tgisinternal
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.match_incidents'::regclass
      AND tgname = 'record_accumulated_red_card_trigger'
      AND tgenabled = 'O' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Verification failed: match total or accumulated-card trigger is missing/disabled';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.match_incidents', 'DELETE')
    OR has_table_privilege('anon', 'public.match_incidents', 'DELETE')
    OR NOT has_column_privilege('authenticated', 'public.match_incidents', 'player_id', 'UPDATE')
    OR NOT has_column_privilege('authenticated', 'public.match_incidents', 'team_id', 'UPDATE') THEN
    RAISE EXCEPTION 'Verification failed: incident correction/delete grants do not match the client contract';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.match_incidents'::regclass
      AND polname = 'Assigned crew and regional admins can delete incidents'
      AND polcmd = 'd'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.match_lineups'::regclass
      AND polname = 'Match crew and administrators can update lineups'
      AND polcmd = 'w'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.match_card_fines'::regclass
      AND polname = 'Authorized actors can read card fines'
      AND polcmd = 'r'
  ) THEN
    RAISE EXCEPTION 'Verification failed: expected role-specific incident/DSP/fine policies are missing';
  END IF;

  IF pg_catalog.strpos(pg_catalog.pg_get_functiondef(v_trigger_function), 'player_id, team_id') = 0
    OR pg_catalog.strpos(pg_catalog.pg_get_functiondef(v_total_function), 'TG_OP = ''DELETE''') = 0
    OR pg_catalog.strpos(pg_catalog.pg_get_functiondef(v_total_function), 'extra_time_2') = 0 THEN
    RAISE EXCEPTION 'Verification failed: trigger definitions do not include linked red-card identity, DELETE, and extra time';
  END IF;

  RAISE NOTICE 'Verified match incident mutation, assigned DSP/fine access, accumulated red-card identity, and DELETE/extra-time total triggers';
END;
$verify$;

ROLLBACK;