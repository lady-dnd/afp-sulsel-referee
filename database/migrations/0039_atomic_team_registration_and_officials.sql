-- DRAFT OFFLINE: approval and staging verification required before use.
-- Depends on tournament entry (0024), organization affiliations (0029), and category config (0038).

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_team_rosters') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.player_academic_history') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regtype('public.event_team_status') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regtype('public.player_verification_status') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament, organization, region, or authorization dependencies are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'status'), ('events', 'kabupaten_kota_id'),
      ('event_categories', 'event_id'), ('event_categories', 'is_active'),
      ('event_categories', 'min_players'), ('event_categories', 'max_players'),
      ('event_categories', 'max_officials'), ('event_categories', 'max_teams'),
      ('event_categories', 'registration_deadline'), ('event_categories', 'min_birth_date'),
      ('event_categories', 'max_birth_date'), ('event_categories', 'category_type'),
      ('event_teams', 'id'), ('event_teams', 'event_id'), ('event_teams', 'category_id'),
      ('event_teams', 'school_id'), ('event_teams', 'club_id'), ('event_teams', 'afk_regency_id'),
      ('event_teams', 'manager_user_id'), ('event_teams', 'status'),
      ('event_team_rosters', 'jersey_number'), ('event_team_rosters', 'is_captain'),
      ('players', 'date_of_birth'), ('players', 'verification_status'),
      ('player_club_affiliations', 'player_id'),
      ('player_academic_history', 'school_id'), ('player_academic_history', 'is_current'),
      ('player_academic_history', 'status'), ('player_club_affiliations', 'club_id'),
      ('player_club_affiliations', 'is_active'), ('schools', 'kabupaten_kota_id'),
      ('schools', 'is_verified'), ('schools', 'owner_user_id'),
      ('clubs', 'kabupaten_kota_id'), ('clubs', 'is_verified'), ('clubs', 'owner_user_id'),
      ('profiles', 'kabupaten_kota_id')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: one or more required tournament or organization columns are missing';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.event_team_officials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.event_teams(id) ON DELETE CASCADE,
  role varchar(50) NOT NULL CHECK (role IN ('HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC', 'KITMAN')),
  full_name varchar(150) NOT NULL,
  phone varchar(50) NOT NULL,
  id_card_number varchar(30),
  license_type varchar(50),
  license_number varchar(100),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_team_official_head_coach
  ON public.event_team_officials (team_id) WHERE role = 'HEAD_COACH';
CREATE UNIQUE INDEX IF NOT EXISTS uq_team_official_manager
  ON public.event_team_officials (team_id) WHERE role = 'TEAM_MANAGER';
CREATE INDEX IF NOT EXISTS idx_event_team_officials_team
  ON public.event_team_officials (team_id);

ALTER TABLE public.event_teams
  ADD COLUMN IF NOT EXISTS payment_status varchar(30) NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN IF NOT EXISTS payment_proof_url text,
  ADD COLUMN IF NOT EXISTS roster_locked boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.event_teams'::regclass
      AND conname = 'event_teams_payment_status_check'
  ) THEN
    ALTER TABLE public.event_teams
      ADD CONSTRAINT event_teams_payment_status_check
      CHECK (payment_status IN ('UNPAID', 'PENDING_VERIFICATION', 'PAID', 'WAIVED')) NOT VALID;
  END IF;
END;
$$;
ALTER TABLE public.event_teams VALIDATE CONSTRAINT event_teams_payment_status_check;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.event_teams
    WHERE school_id IS NOT NULL
    GROUP BY category_id, school_id
    HAVING pg_catalog.count(*) > 1
  ) OR EXISTS (
    SELECT 1 FROM public.event_teams
    WHERE club_id IS NOT NULL
    GROUP BY category_id, club_id
    HAVING pg_catalog.count(*) > 1
  ) OR EXISTS (
    SELECT 1 FROM public.event_teams
    WHERE afk_regency_id IS NOT NULL
    GROUP BY category_id, afk_regency_id
    HAVING pg_catalog.count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: duplicate category and organization registrations require review';
  END IF;
END;
$$;

ALTER TABLE public.event_teams
  DROP CONSTRAINT IF EXISTS uq_event_category_school,
  DROP CONSTRAINT IF EXISTS uq_event_category_club;
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_category_school_registration
  ON public.event_teams (category_id, school_id) WHERE school_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_category_club_registration
  ON public.event_teams (category_id, club_id) WHERE club_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_category_afk_registration
  ON public.event_teams (category_id, afk_regency_id) WHERE afk_regency_id IS NOT NULL;

ALTER TABLE public.event_team_officials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_team_officials FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.event_team_officials TO authenticated;
GRANT SELECT (id, team_id, role, full_name, created_at)
  ON TABLE public.event_team_officials TO anon;

DROP POLICY IF EXISTS "Tournament officials readable by public and team actors" ON public.event_team_officials;
CREATE POLICY "Approved event officials have a public listing"
  ON public.event_team_officials FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = event_team_officials.team_id
        AND team_row.status = 'OFFICIALLY_APPROVED'::public.event_team_status
        AND event_row.status = 'DISETUJUI'
    )
  );

CREATE POLICY "Team actors read private official details"
  ON public.event_team_officials FOR SELECT TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = event_team_officials.team_id
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
        )
    )
  );

DROP POLICY IF EXISTS "Team managers and regional admins manage officials" ON public.event_team_officials;
CREATE POLICY "Team managers and regional admins manage officials"
  ON public.event_team_officials FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = event_team_officials.team_id
        AND team_row.status <> 'OFFICIALLY_APPROVED'::public.event_team_status
        AND NOT team_row.roster_locked
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.event_teams AS team_row
      JOIN public.events AS event_row ON event_row.id = team_row.event_id
      WHERE team_row.id = event_team_officials.team_id
        AND team_row.status <> 'OFFICIALLY_APPROVED'::public.event_team_status
        AND NOT team_row.roster_locked
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.submit_tournament_entry_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_school_id uuid DEFAULT NULL,
  p_club_id uuid DEFAULT NULL,
  p_afk_regency_id uuid DEFAULT NULL,
  p_team_name varchar DEFAULT NULL,
  p_manager_name varchar DEFAULT NULL,
  p_manager_phone varchar DEFAULT NULL,
  p_official_color_primary varchar DEFAULT 'Merah',
  p_official_color_secondary varchar DEFAULT 'Putih',
  p_roster jsonb DEFAULT '[]'::jsonb,
  p_officials jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_category public.event_categories%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_team_id uuid;
  v_roster_count integer;
  v_registered_count integer;
  v_gk_count integer;
  v_captain_count integer;
  v_official_count integer;
  v_screening jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_event_id IS NULL OR p_category_id IS NULL
    OR nullif(pg_catalog.btrim(p_team_name), '') IS NULL
    OR nullif(pg_catalog.btrim(p_manager_name), '') IS NULL
    OR nullif(pg_catalog.btrim(p_manager_phone), '') IS NULL THEN
    RAISE EXCEPTION 'Event, category, team, and manager details are required';
  END IF;
  IF pg_catalog.jsonb_typeof(p_roster) <> 'array'
    OR pg_catalog.jsonb_typeof(p_officials) <> 'array' THEN
    RAISE EXCEPTION 'Roster and officials must be JSON arrays';
  END IF;
  IF num_nonnulls(p_school_id, p_club_id, p_afk_regency_id) <> 1 THEN
    RAISE EXCEPTION 'Choose exactly one registered school, club, or AFK region';
  END IF;

  SELECT * INTO v_category
  FROM public.event_categories
  WHERE id = p_category_id AND event_id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tournament category not found'; END IF;
  IF NOT v_category.is_active THEN RAISE EXCEPTION 'Tournament category is inactive'; END IF;
  IF v_category.registration_deadline IS NOT NULL
    AND v_category.registration_deadline < pg_catalog.now() THEN
    RAISE EXCEPTION 'Registration deadline has passed';
  END IF;

  SELECT pg_catalog.count(*) INTO v_registered_count
  FROM public.event_teams
  WHERE category_id = p_category_id
    AND status <> 'REJECTED'::public.event_team_status;
  IF v_registered_count >= v_category.max_teams THEN
    RAISE EXCEPTION 'Tournament category has no remaining team slots';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;

  IF p_school_id IS NOT NULL THEN
    IF v_category.category_type NOT IN ('SEKOLAH_SD', 'SEKOLAH_SMP', 'SEKOLAH_SMA', 'MAHASISWA') THEN
      RAISE EXCEPTION 'Selected category does not accept a school team';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.schools AS school_row
      WHERE school_row.id = p_school_id AND school_row.is_verified
        AND (
          EXISTS (SELECT 1 FROM public.school_managers AS manager_row
            WHERE manager_row.school_id = school_row.id AND manager_row.user_id = v_actor AND manager_row.is_active)
          OR school_row.owner_user_id = v_actor
          OR public.is_admin_provinsi(v_actor)
          OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(school_row.kabupaten_kota_id, v_actor))
        )
    ) THEN RAISE EXCEPTION 'School is not verified or is not managed by the caller'; END IF;
  ELSIF p_club_id IS NOT NULL THEN
    IF v_category.category_type NOT IN ('AKADEMI_USIA_DINI', 'KLUB_UMUM') THEN
      RAISE EXCEPTION 'Selected category does not accept a club team';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.clubs AS club_row
      WHERE club_row.id = p_club_id AND club_row.is_verified
        AND (
          EXISTS (SELECT 1 FROM public.club_managers AS manager_row
            WHERE manager_row.club_id = club_row.id AND manager_row.user_id = v_actor AND manager_row.is_active)
          OR club_row.owner_user_id = v_actor
          OR public.is_admin_provinsi(v_actor)
          OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(club_row.kabupaten_kota_id, v_actor))
        )
    ) THEN RAISE EXCEPTION 'Club is not verified or is not managed by the caller'; END IF;
  ELSE
    IF v_category.category_type <> 'KEJURDA_AFK' THEN
      RAISE EXCEPTION 'Selected category does not accept an AFK team';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.kabupaten_kota AS region_row WHERE region_row.id = p_afk_regency_id)
      OR NOT (public.is_admin_provinsi(v_actor)
        OR (public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(p_afk_regency_id, v_actor))) THEN
      RAISE EXCEPTION 'Caller is not authorized for the selected AFK region';
    END IF;
  END IF;

  SELECT pg_catalog.count(*) INTO v_roster_count
  FROM pg_catalog.jsonb_array_elements(p_roster);
  IF v_roster_count < greatest(v_category.min_players, 10)
    OR v_roster_count > least(v_category.max_players, 14) THEN
    RAISE EXCEPTION 'Roster must contain between % and % players', v_category.min_players, v_category.max_players;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
    WHERE entry.value->>'player_id' IS NULL
      OR entry.value->>'position' NOT IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')
      OR NOT (entry.value->>'jersey_number' ~ '^[0-9]{1,2}$')
      OR (entry.value->>'jersey_number')::integer NOT BETWEEN 1 AND 99
      OR coalesce(entry.value->>'is_captain', 'false') NOT IN ('true', 'false')
  ) THEN RAISE EXCEPTION 'Roster contains an invalid player, position, number, or captain value'; END IF;
  IF (SELECT pg_catalog.count(DISTINCT value->>'player_id') FROM pg_catalog.jsonb_array_elements(p_roster)) <> v_roster_count THEN
    RAISE EXCEPTION 'A player may only appear once in the roster';
  END IF;
  IF (SELECT pg_catalog.count(DISTINCT (value->>'jersey_number')::integer) FROM pg_catalog.jsonb_array_elements(p_roster)) <> v_roster_count THEN
    RAISE EXCEPTION 'Jersey numbers must be unique';
  END IF;
  SELECT pg_catalog.count(*) INTO v_gk_count
  FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
  WHERE entry.value->>'position' = 'GK';
  IF v_gk_count < 2 THEN RAISE EXCEPTION 'A futsal roster requires at least two goalkeepers'; END IF;
  SELECT pg_catalog.count(*) INTO v_captain_count
  FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
  WHERE entry.value->>'is_captain' = 'true';
  IF v_captain_count <> 1 THEN RAISE EXCEPTION 'A futsal roster requires exactly one captain'; END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
    LEFT JOIN public.players AS player_row ON player_row.id = (entry.value->>'player_id')::uuid
    WHERE player_row.id IS NULL
      OR player_row.verification_status <> 'verified'::public.player_verification_status
      OR (v_category.min_birth_date IS NOT NULL AND player_row.date_of_birth < v_category.min_birth_date)
      OR (v_category.max_birth_date IS NOT NULL AND player_row.date_of_birth > v_category.max_birth_date)
  ) THEN RAISE EXCEPTION 'Roster contains an unverified player or a player outside the age cut-off'; END IF;

  IF p_school_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.player_academic_history AS history_row
      WHERE history_row.player_id = (entry.value->>'player_id')::uuid
        AND history_row.school_id = p_school_id
        AND history_row.is_current AND history_row.status = 'aktif'
    )
  ) THEN RAISE EXCEPTION 'Every school player must have an active academic affiliation with this school'; END IF;
  IF p_club_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.player_club_affiliations AS affiliation_row
      WHERE affiliation_row.player_id = (entry.value->>'player_id')::uuid
        AND affiliation_row.club_id = p_club_id AND affiliation_row.is_active
    )
  ) THEN RAISE EXCEPTION 'Every club player must have an active affiliation with this club'; END IF;

  SELECT pg_catalog.count(*) INTO v_official_count FROM pg_catalog.jsonb_array_elements(p_officials);
  IF v_official_count < 2 OR v_official_count > v_category.max_officials THEN
    RAISE EXCEPTION 'Officials must include at least two people and not exceed the category limit of %', v_category.max_officials;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
    WHERE entry.value->>'role' NOT IN ('HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC', 'KITMAN')
      OR nullif(pg_catalog.btrim(entry.value->>'full_name'), '') IS NULL
      OR nullif(pg_catalog.btrim(entry.value->>'phone'), '') IS NULL
  ) THEN RAISE EXCEPTION 'Officials contain an invalid role, name, or phone number'; END IF;
  IF (SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_array_elements(p_officials) WHERE value->>'role' = 'HEAD_COACH') <> 1
    OR (SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_array_elements(p_officials) WHERE value->>'role' = 'TEAM_MANAGER') <> 1 THEN
    RAISE EXCEPTION 'Exactly one head coach and one team manager are required';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
    WHERE entry.value->>'role' = 'HEAD_COACH'
      AND (nullif(pg_catalog.btrim(entry.value->>'id_card_number'), '') IS NULL
        OR nullif(pg_catalog.btrim(entry.value->>'license_type'), '') IS NULL
        OR nullif(pg_catalog.btrim(entry.value->>'license_number'), '') IS NULL)
  ) THEN RAISE EXCEPTION 'Head coach license type and number are required'; END IF;

  INSERT INTO public.event_teams (
    event_id, category_id, school_id, club_id, afk_regency_id,
    team_name, manager_user_id, manager_name, manager_phone,
    official_color_primary, official_color_secondary, status
  ) VALUES (
    p_event_id, p_category_id, p_school_id, p_club_id, p_afk_regency_id,
    pg_catalog.btrim(p_team_name), v_actor, pg_catalog.btrim(p_manager_name), pg_catalog.btrim(p_manager_phone),
    coalesce(p_official_color_primary, 'Merah'), coalesce(p_official_color_secondary, 'Putih'),
    'SUBMITTED'::public.event_team_status
  ) RETURNING id INTO v_team_id;

  INSERT INTO public.event_team_rosters (team_id, player_id, jersey_number, position, is_captain)
  SELECT v_team_id, (entry.value->>'player_id')::uuid,
    (entry.value->>'jersey_number')::integer, entry.value->>'position',
    coalesce((entry.value->>'is_captain')::boolean, false)
  FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value);

  INSERT INTO public.event_team_officials (
    team_id, role, full_name, phone, id_card_number, license_type, license_number
  )
  SELECT v_team_id, entry.value->>'role', pg_catalog.btrim(entry.value->>'full_name'),
    pg_catalog.btrim(entry.value->>'phone'), entry.value->>'id_card_number',
    entry.value->>'license_type', entry.value->>'license_number'
  FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value);

  v_screening := public.validate_team_roster_screening(v_team_id);
  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'team_id', v_team_id,
    'status', coalesce(v_screening->>'team_status', 'SUBMITTED'),
    'total_roster', v_roster_count,
    'screening', v_screening
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_tournament_entry_rpc(
  uuid, uuid, uuid, uuid, uuid, varchar, varchar, varchar, varchar, varchar, jsonb, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_tournament_entry_rpc(
  uuid, uuid, uuid, uuid, uuid, varchar, varchar, varchar, varchar, varchar, jsonb, jsonb
) TO authenticated;

COMMIT;