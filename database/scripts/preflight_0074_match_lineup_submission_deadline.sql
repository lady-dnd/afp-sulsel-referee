-- Read-only preflight for draft 0074. Run only on an approved staging database.
BEGIN;
SET TRANSACTION READ ONLY;

DO $preflight$
BEGIN
  IF to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected match/team/lineup/profile/audit tables are missing';
  END IF;
  IF to_regprocedure('public.can_operate_match_checkin(uuid,uuid)') IS NULL
    OR to_regprocedure('public.save_match_team_lineup_rpc(uuid,uuid,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required operator or lineup RPC is missing';
  END IF;
  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (table_name, column_name) IN (
        ('event_matches', 'scheduled_kickoff'), ('event_matches', 'status_code'),
        ('event_matches', 'finalized_at'), ('event_matches', 'home_team_id'),
        ('event_matches', 'away_team_id'), ('event_teams', 'manager_user_id'),
        ('event_teams', 'club_id'), ('event_teams', 'school_id'),
        ('event_teams', 'roster_locked'), ('event_teams', 'status')
      )
  ) <> 10 THEN
    RAISE EXCEPTION 'Preflight failed: expected kickoff or manager columns are missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class table_row
    JOIN pg_catalog.pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
    WHERE schema_row.nspname = 'public'
      AND table_row.relname = 'match_lineup_change_requests'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: request table already exists; inspect its structure before applying draft';
  END IF;
END;
$preflight$;

SELECT event_row.id, event_row.scheduled_kickoff, event_row.status_code
FROM public.event_matches event_row
WHERE event_row.scheduled_kickoff IS NULL
   OR event_row.status_code::text NOT IN ('scheduled', 'postponed', 'in_progress', 'completed')
LIMIT 20;

SELECT table_row.relname AS table_name, table_row.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class table_row
JOIN pg_catalog.pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
WHERE schema_row.nspname = 'public'
  AND table_row.relname IN ('event_matches', 'event_teams', 'match_lineups');

ROLLBACK;