-- Read-only preflight for draft 0056. Does not inspect player or payment proof contents.
DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regprocedure('afp_tournament_private.resolve_registration_manager_user(text,uuid,uuid)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required tournament objects through 0055 are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_categories
    WHERE is_active AND registration_fee > 0 AND registration_deadline IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: active paid categories need registration_deadline before 0056';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_teams
    WHERE school_id IS NOT NULL
    GROUP BY category_id, school_id
    HAVING count(*) FILTER (WHERE status <> 'REJECTED'::public.event_team_status) > 1
  ) OR EXISTS (
    SELECT 1
    FROM public.event_teams
    WHERE club_id IS NOT NULL
    GROUP BY category_id, club_id
    HAVING count(*) FILTER (WHERE status <> 'REJECTED'::public.event_team_status) > 1
  ) OR EXISTS (
    SELECT 1
    FROM public.event_teams
    WHERE afk_regency_id IS NOT NULL
    GROUP BY category_id, afk_regency_id
    HAVING count(*) FILTER (WHERE status <> 'REJECTED'::public.event_team_status) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: duplicate active teams prevent rebuilding active-only indexes';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('event_teams', 'manager_user_id'), ('event_teams', 'payment_status'),
      ('event_teams', 'roster_locked'), ('event_categories', 'registration_fee'),
      ('event_categories', 'registration_deadline'), ('events', 'organizer_user_id'),
      ('events', 'created_by'), ('schools', 'owner_user_id'), ('clubs', 'owner_user_id')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required organizer, category, organization, or team columns are missing';
  END IF;
END;
$$;

SELECT table_name, column_name, data_type, udt_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('event_categories', 'event_teams', 'event_team_rosters')
  AND column_name IN (
    'registration_fee', 'registration_deadline', 'status', 'manager_user_id',
    'payment_status', 'payment_proof_url', 'roster_locked'
  )
ORDER BY table_name, ordinal_position;