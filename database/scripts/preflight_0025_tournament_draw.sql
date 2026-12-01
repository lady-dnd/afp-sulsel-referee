-- READ-ONLY preflight for database/migrations/0025_tournament_draw_and_schedule.sql.
-- Run against staging before applying the draft; no match or personal-data output.

SELECT
  to_regclass('public.event_categories') AS event_categories,
  to_regclass('public.event_teams') AS event_teams,
  to_regclass('public.event_matches') AS event_matches,
  to_regclass('public.event_assignments') AS event_assignments,
  to_regprocedure('public.generate_tournament_schedule_rpc(uuid,uuid,text,text[],date,time,integer,integer,integer)') AS existing_scheduler_rpc;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'event_matches' AND column_name IN (
    'match_date', 'kickoff_time', 'scheduled_kickoff', 'team_a_name', 'team_b_name',
    'category_id', 'home_team_id', 'away_team_id', 'stage_type', 'court_name'
  )) OR (table_name = 'event_teams' AND column_name IN (
    'category_id', 'status', 'group_name', 'seed_number', 'pot_number'
  )))
ORDER BY table_name, ordinal_position;
