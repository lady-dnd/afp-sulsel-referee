-- Read-only preflight for database/migrations/0038_tournament_categories_and_event_config.sql.
DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.player_academic_history') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regtype('public.tournament_category_type') IS NULL
    OR to_regtype('public.event_team_status') IS NULL
    OR to_regtype('public.player_verification_status') IS NULL
    OR to_regtype('public.roster_player_status') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_admin(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament category dependencies are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'events'
      AND column_name = 'organizer_user_id'
      AND data_type = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: apply and verify 0037_event_organizer_account_link.sql first';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'id'), ('events', 'created_by'), ('events', 'kabupaten_kota_id'),
      ('events', 'organizer_user_id'),
      ('event_categories', 'id'), ('event_categories', 'event_id'),
      ('event_categories', 'category_type'), ('event_categories', 'name'),
      ('event_categories', 'gender'), ('event_categories', 'min_birth_date'),
      ('event_categories', 'max_birth_date'), ('event_categories', 'min_players'),
      ('event_categories', 'max_players'), ('event_categories', 'max_officials'),
      ('event_categories', 'max_teams'), ('event_categories', 'registration_deadline'),
      ('event_categories', 'is_active'), ('event_teams', 'id'),
      ('event_teams', 'event_id'), ('event_teams', 'category_id'), ('event_teams', 'status')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required tournament category columns are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns AS actual
    JOIN (VALUES
      ('registration_fee', 'numeric', 12, 2, true, true),
      ('match_duration_minutes', 'integer', NULL, NULL, true, true),
      ('extra_time_minutes', 'integer', NULL, NULL, true, true),
      ('break_duration_minutes', 'integer', NULL, NULL, true, true),
      ('yellow_card_fine', 'numeric', 10, 2, true, true),
      ('red_card_fine', 'numeric', 10, 2, true, true),
      ('description', 'text', NULL, NULL, false, false)
    ) AS expected(column_name, data_type, numeric_precision, numeric_scale, must_be_not_null, must_have_default)
      ON expected.column_name = actual.column_name
    WHERE actual.table_schema = 'public'
      AND actual.table_name = 'event_categories'
      AND (
        actual.data_type <> expected.data_type
        OR (expected.numeric_precision IS NOT NULL AND actual.numeric_precision <> expected.numeric_precision)
        OR (expected.numeric_scale IS NOT NULL AND actual.numeric_scale <> expected.numeric_scale)
        OR (expected.must_be_not_null AND actual.is_nullable <> 'NO')
        OR (expected.must_have_default AND actual.column_default IS NULL)
      )
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing category configuration columns have incompatible definitions';
  END IF;

  IF EXISTS (
    SELECT category_row.id
    FROM public.event_categories AS category_row
    JOIN public.event_teams AS team_row
      ON team_row.category_id = category_row.id
     AND team_row.status <> 'REJECTED'::public.event_team_status
    GROUP BY category_row.id, category_row.max_teams
    HAVING count(*) > category_row.max_teams
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing categories exceed their team quota; review capacity before applying';
  END IF;
END;
$$;

SELECT
  to_regclass('public.event_categories') AS event_categories_table,
  to_regclass('public.event_teams') AS event_teams_table,
  to_regprocedure('public.get_event_categories_with_stats_rpc(uuid)') AS category_stats_rpc,
  to_regprocedure('public.is_same_region(uuid,uuid)') AS region_authorization_helper;