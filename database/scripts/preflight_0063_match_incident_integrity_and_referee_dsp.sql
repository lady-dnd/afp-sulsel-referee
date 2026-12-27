BEGIN;
SET LOCAL statement_timeout = '30s';

DO $preflight$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.match_incidents') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.match_card_fines') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.events') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: one or more match-sheet dependencies are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.record_accumulated_red_card()') IS NULL
    OR to_regprocedure('public.recalculate_digital_match_totals()') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: AFP authorization or digital match trigger functions are missing';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.match_incidents'::regclass)
    OR NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.match_lineups'::regclass)
    OR NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.match_card_fines'::regclass) THEN
    RAISE EXCEPTION 'Preflight failed: RLS is not enabled on all protected match tables';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_matches'
      AND column_name = 'finalized_at' AND data_type = 'timestamp with time zone'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents'
      AND column_name = 'recorded_by' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents'
      AND column_name = 'player_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_incidents'
      AND column_name = 'team_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'match_card_fines'
      AND column_name = 'incident_id' AND data_type = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: match finalization, incident identity, or fine link columns differ';
  END IF;

  IF to_regtype('public.fine_payment_status') IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_enum
      WHERE enumtypid = 'public.fine_payment_status'::regtype
        AND enumlabel = 'UNPAID'
    )
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_enum
      WHERE enumtypid = 'public.fine_payment_status'::regtype
        AND enumlabel = 'PAID'
    )
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_enum
      WHERE enumtypid = 'public.fine_payment_status'::regtype
        AND enumlabel = 'WAIVED'
    ) THEN
    RAISE EXCEPTION 'Preflight failed: fine payment status enum does not match UNPAID/PAID/WAIVED';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'event_matches'
      AND column_name IN (
        'fouls_a_extra_time_1', 'fouls_b_extra_time_1',
        'fouls_a_extra_time_2', 'fouls_b_extra_time_2'
      )
      AND data_type <> 'integer'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing extra-time foul totals have incompatible types';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.match_incidents
    WHERE incident_type_code = 'red_card'
      AND notes = 'Kartu merah akumulasi dua kartu kuning'
      AND (player_id IS NULL OR team_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'Preflight failed: accumulated red-card rows need manual identity reconciliation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.match_incidents'::regclass
      AND polname = 'Assigned crew and regional admins can update incidents'
      AND polcmd = 'w'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy
    WHERE polrelid = 'public.match_card_fines'::regclass
      AND polname = 'Authorized actors can read card fines'
      AND polcmd = 'r'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: current incident/fine access policy names differ from expected baseline';
  END IF;
END;
$preflight$;

SELECT 'Preflight passed: match dependencies, helper functions, RLS, fine states, and existing accumulated-card rows are compatible' AS result;
ROLLBACK;