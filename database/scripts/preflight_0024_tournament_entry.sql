-- READ-ONLY preflight for database/migrations/0024_tournament_entry_and_screening.sql.
-- Run against staging clone before review; no write or personal-data access.

SELECT
  to_regclass('public.events') AS events_table,
  to_regclass('public.players') AS players_table,
  to_regclass('public.player_academic_history') AS academic_history_table,
  to_regclass('public.player_club_affiliations') AS club_affiliations_table,
  to_regtype('public.player_verification_status') AS player_verification_status_type,
  to_regtype('public.app_role') AS app_role_type;

SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'players' AND column_name IN ('date_of_birth', 'verification_status'))
    OR (table_name = 'player_academic_history' AND column_name IN ('player_id', 'school_id', 'is_current')))
ORDER BY table_name, ordinal_position;

SELECT to_regprocedure('public.validate_team_roster_screening(uuid)') AS screening_rpc;
