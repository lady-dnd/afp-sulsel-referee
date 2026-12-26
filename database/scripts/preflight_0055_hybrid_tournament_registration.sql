-- Read-only preflight for draft 0055. Does not inspect participant data.
DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.player_academic_history') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: event, organization, roster, or affiliation tables are missing';
  END IF;

  IF to_regprocedure('public.submit_tournament_entry_rpc(uuid,uuid,uuid,uuid,uuid,character varying,character varying,character varying,character varying,character varying,jsonb,jsonb,text)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected submit/screening RPCs or AFP authorization helpers are missing';
  END IF;

  IF to_regnamespace('afp_tournament_private') IS NOT NULL
    AND to_regprocedure('afp_tournament_private.resolve_registration_manager_user(text,uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight stopped: afp_tournament_private exists without the expected resolver; inspect namespace before applying';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'organizer_user_id'), ('events', 'created_by'), ('events', 'deleted_at'),
      ('events', 'tournament_scope'), ('events', 'allowed_regency_ids'),
      ('event_categories', 'category_type'), ('event_categories', 'min_birth_date'),
      ('event_categories', 'max_birth_date'), ('schools', 'owner_user_id'),
      ('schools', 'is_verified'), ('schools', 'kabupaten_kota_id'),
      ('school_managers', 'user_id'), ('school_managers', 'is_active'),
      ('clubs', 'owner_user_id'), ('clubs', 'is_verified'), ('clubs', 'kabupaten_kota_id'),
      ('club_managers', 'user_id'), ('club_managers', 'is_active'),
      ('players', 'is_verified'), ('players', 'verification_status'),
      ('profiles', 'id'), ('profiles', 'is_active'), ('profiles', 'deleted_at'),
      ('profiles', 'registration_status'), ('user_roles', 'user_id'), ('user_roles', 'role'),
      ('player_academic_history', 'school_id'), ('player_academic_history', 'is_current'),
      ('player_academic_history', 'status'), ('player_club_affiliations', 'is_active'),
      ('event_teams', 'manager_user_id')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required hybrid registration columns are missing';
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('events', 'schools', 'school_managers', 'clubs', 'club_managers', 'event_teams')
  AND column_name IN ('organizer_user_id', 'created_by', 'owner_user_id', 'user_id', 'is_active', 'manager_user_id')
ORDER BY table_name, ordinal_position;