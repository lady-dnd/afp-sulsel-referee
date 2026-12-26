BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $migration$
BEGIN
  IF to_regclass('public.event_team_officials') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.players') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required tournament, organization, and player tables are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_team_officials
    WHERE id_card_number IS NOT NULL
      AND btrim(id_card_number) <> ''
      AND btrim(id_card_number) !~ '^[0-9]{16}$'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: existing official NIK values are not 16 digits';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.event_team_officials
    WHERE id_card_number IS NOT NULL
      AND btrim(id_card_number) <> ''
    GROUP BY btrim(id_card_number)
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: duplicate existing official NIK values require reconciliation';
  END IF;
END;
$migration$;

CREATE TABLE IF NOT EXISTS public.tournament_official_directory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nik varchar(16) NOT NULL CHECK (nik ~ '^[0-9]{16}$'),
  full_name varchar(150) NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 150),
  phone varchar(50) NOT NULL CHECK (length(btrim(phone)) BETWEEN 6 AND 50),
  license_type varchar(80),
  license_number varchar(100),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tournament_official_directory_license_consistency CHECK (
    license_type IS NULL
    OR license_type = 'Belum Berlisensi'
    OR (license_number IS NOT NULL AND length(btrim(license_number)) > 0)
  ),
  CONSTRAINT tournament_official_directory_unlicensed_check CHECK (
    license_type IS DISTINCT FROM 'Belum Berlisensi'
    OR license_number IS NULL
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_tournament_official_directory_nik
  ON public.tournament_official_directory (nik);
CREATE INDEX IF NOT EXISTS idx_tournament_official_directory_name
  ON public.tournament_official_directory (lower(full_name));

CREATE TABLE IF NOT EXISTS public.organization_official_affiliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  official_id uuid NOT NULL REFERENCES public.tournament_official_directory(id) ON DELETE CASCADE,
  school_id uuid REFERENCES public.schools(id) ON DELETE CASCADE,
  club_id uuid REFERENCES public.clubs(id) ON DELETE CASCADE,
  role varchar(30) NOT NULL CHECK (role IN (
    'HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC', 'KITMAN'
  )),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_official_affiliation_exactly_one_org CHECK (
    num_nonnulls(school_id, club_id) = 1
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_school_official_role
  ON public.organization_official_affiliations (official_id, role, school_id)
  WHERE school_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_club_official_role
  ON public.organization_official_affiliations (official_id, role, club_id)
  WHERE club_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_organization_official_affiliation_school
  ON public.organization_official_affiliations (school_id, is_active, role);
CREATE INDEX IF NOT EXISTS idx_organization_official_affiliation_club
  ON public.organization_official_affiliations (club_id, is_active, role);

CREATE OR REPLACE FUNCTION public.prevent_official_player_nik_conflict()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.nik = NEW.nik
  ) THEN
    RAISE EXCEPTION 'NIK is already registered as a player';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_official_player_nik_conflict ON public.tournament_official_directory;
CREATE TRIGGER prevent_official_player_nik_conflict
BEFORE INSERT OR UPDATE OF nik ON public.tournament_official_directory
FOR EACH ROW EXECUTE FUNCTION public.prevent_official_player_nik_conflict();

CREATE OR REPLACE FUNCTION public.prevent_player_official_nik_conflict()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.tournament_official_directory AS official_row
    WHERE official_row.nik = NEW.nik
  ) THEN
    RAISE EXCEPTION 'NIK is already registered as an official';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_player_official_nik_conflict ON public.players;
CREATE TRIGGER prevent_player_official_nik_conflict
BEFORE INSERT OR UPDATE OF nik ON public.players
FOR EACH ROW EXECUTE FUNCTION public.prevent_player_official_nik_conflict();

ALTER TABLE public.event_team_officials
  ADD COLUMN IF NOT EXISTS official_id uuid REFERENCES public.tournament_official_directory(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_team_official_directory_assignment
  ON public.event_team_officials (team_id, official_id)
  WHERE official_id IS NOT NULL;

-- Backfill existing snapshot officials only when their NIK is valid and not already used by a player.
WITH valid_officials AS (
  SELECT DISTINCT ON (btrim(id_card_number))
    btrim(id_card_number) AS nik,
    btrim(full_name) AS full_name,
    btrim(phone) AS phone,
    nullif(btrim(license_type), '') AS license_type,
    nullif(btrim(license_number), '') AS license_number,
    team_row.school_id,
    team_row.club_id,
    official_row.role,
    team_row.manager_user_id
  FROM public.event_team_officials AS official_row
  JOIN public.event_teams AS team_row ON team_row.id = official_row.team_id
  WHERE btrim(coalesce(official_row.id_card_number, '')) ~ '^[0-9]{16}$'
    AND NOT EXISTS (
      SELECT 1 FROM public.players AS player_row
      WHERE player_row.nik = btrim(official_row.id_card_number)
    )
  ORDER BY btrim(id_card_number), official_row.created_at
), inserted AS (
  INSERT INTO public.tournament_official_directory (
    nik, full_name, phone, license_type, license_number, is_active, created_by
  )
  SELECT nik, full_name, phone, license_type,
    CASE WHEN license_type = 'Belum Berlisensi' THEN NULL ELSE license_number END,
    true, manager_user_id
  FROM valid_officials
  ON CONFLICT (nik) DO UPDATE
  SET full_name = excluded.full_name,
      phone = excluded.phone,
      license_type = excluded.license_type,
      license_number = excluded.license_number,
      updated_at = now()
  RETURNING id, nik
)
INSERT INTO public.organization_official_affiliations (
  official_id, school_id, club_id, role, is_active
)
SELECT inserted.id,
       valid_officials.school_id,
       valid_officials.club_id,
       valid_officials.role,
       true
FROM inserted
JOIN valid_officials ON valid_officials.nik = inserted.nik
ON CONFLICT DO NOTHING;

UPDATE public.event_team_officials AS snapshot_row
SET official_id = directory_row.id
FROM public.tournament_official_directory AS directory_row
WHERE snapshot_row.id_card_number IS NOT NULL
  AND btrim(snapshot_row.id_card_number) = directory_row.nik
  AND snapshot_row.official_id IS NULL;

CREATE OR REPLACE FUNCTION public.is_organization_official_manager(p_entity_type text, p_entity_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (
        p_entity_type = 'school'
        AND EXISTS (
          SELECT 1 FROM public.schools AS school_row
          WHERE school_row.id = p_entity_id
            AND (
              school_row.owner_user_id = (SELECT auth.uid())
              OR EXISTS (
                SELECT 1 FROM public.school_managers AS manager_row
                WHERE manager_row.school_id = p_entity_id
                  AND manager_row.user_id = (SELECT auth.uid())
                  AND manager_row.is_active
              )
            )
        )
      )
      OR (
        p_entity_type = 'club'
        AND EXISTS (
          SELECT 1 FROM public.clubs AS club_row
          WHERE club_row.id = p_entity_id
            AND (
              club_row.owner_user_id = (SELECT auth.uid())
              OR EXISTS (
                SELECT 1 FROM public.club_managers AS manager_row
                WHERE manager_row.club_id = p_entity_id
                  AND manager_row.user_id = (SELECT auth.uid())
                  AND manager_row.is_active
              )
            )
        )
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.get_organization_officials_rpc(p_entity_type text, p_entity_id uuid)
RETURNS TABLE (
  id uuid,
  nik varchar,
  full_name varchar,
  phone varchar,
  license_type varchar,
  license_number varchar,
  roles text[],
  is_active boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT directory_row.id,
         directory_row.nik,
         directory_row.full_name,
         directory_row.phone,
         directory_row.license_type,
         directory_row.license_number,
         ARRAY(
           SELECT affiliation_row.role
           FROM public.organization_official_affiliations AS affiliation_row
           WHERE affiliation_row.official_id = directory_row.id
             AND affiliation_row.is_active
             AND (
               (p_entity_type = 'school' AND affiliation_row.school_id = p_entity_id)
               OR (p_entity_type = 'club' AND affiliation_row.club_id = p_entity_id)
             )
           ORDER BY affiliation_row.role
         )::text[],
         directory_row.is_active
  FROM public.tournament_official_directory AS directory_row
  WHERE public.is_organization_official_manager(p_entity_type, p_entity_id)
    AND EXISTS (
      SELECT 1
      FROM public.organization_official_affiliations AS affiliation_row
      WHERE affiliation_row.official_id = directory_row.id
        AND affiliation_row.is_active
        AND (
          (p_entity_type = 'school' AND affiliation_row.school_id = p_entity_id)
          OR (p_entity_type = 'club' AND affiliation_row.club_id = p_entity_id)
        )
    )
  ORDER BY lower(directory_row.full_name);
$$;

CREATE OR REPLACE FUNCTION public.upsert_organization_official_rpc(
  p_entity_type text,
  p_entity_id uuid,
  p_nik text,
  p_full_name text,
  p_phone text,
  p_roles text[],
  p_license_type text DEFAULT NULL,
  p_license_number text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_nik varchar(16);
  v_official_id uuid;
  v_role text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type NOT IN ('school', 'club') THEN RAISE EXCEPTION 'Invalid organization type'; END IF;
  IF NOT public.is_organization_official_manager(p_entity_type, p_entity_id) THEN
    RAISE EXCEPTION 'Organization is not found or manager is not authorized';
  END IF;

  v_nik := btrim(p_nik);
  IF v_nik !~ '^[0-9]{16}$' THEN RAISE EXCEPTION 'NIK must contain exactly 16 digits'; END IF;
  IF length(btrim(p_full_name)) NOT BETWEEN 2 AND 150 THEN RAISE EXCEPTION 'Official name is invalid'; END IF;
  IF length(btrim(p_phone)) NOT BETWEEN 6 AND 50 THEN RAISE EXCEPTION 'Official phone number is invalid'; END IF;
  IF p_roles IS NULL OR cardinality(p_roles) = 0 THEN RAISE EXCEPTION 'At least one official role is required'; END IF;

  FOREACH v_role IN ARRAY p_roles LOOP
    IF v_role NOT IN ('HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC', 'KITMAN') THEN
      RAISE EXCEPTION 'Invalid official role';
    END IF;
  END LOOP;

  IF p_license_type IS NOT NULL
    AND p_license_type <> 'Belum Berlisensi'
    AND nullif(btrim(p_license_number), '') IS NULL THEN
    RAISE EXCEPTION 'License number is required for licensed coaches';
  END IF;

  INSERT INTO public.tournament_official_directory (
    nik, full_name, phone, license_type, license_number, is_active, created_by
  ) VALUES (
    v_nik, btrim(p_full_name), btrim(p_phone),
    nullif(btrim(p_license_type), ''),
    CASE WHEN p_license_type = 'Belum Berlisensi' THEN NULL ELSE nullif(btrim(p_license_number), '') END,
    true, v_actor
  )
  ON CONFLICT (nik) DO UPDATE
  SET full_name = excluded.full_name,
      phone = excluded.phone,
      license_type = excluded.license_type,
      license_number = excluded.license_number,
      is_active = true,
      updated_at = now()
  RETURNING id INTO v_official_id;

  IF p_entity_type = 'school' THEN
    INSERT INTO public.organization_official_affiliations (
      official_id, school_id, club_id, role, is_active
    )
    SELECT v_official_id, p_entity_id, NULL, role_value, true
    FROM unnest(p_roles) AS role_value
    ON CONFLICT DO NOTHING;

    UPDATE public.organization_official_affiliations AS affiliation_row
    SET is_active = false, updated_at = now()
    WHERE affiliation_row.official_id = v_official_id
      AND affiliation_row.school_id = p_entity_id
      AND affiliation_row.role NOT IN (SELECT unnest(p_roles));
  ELSE
    INSERT INTO public.organization_official_affiliations (
      official_id, school_id, club_id, role, is_active
    )
    SELECT v_official_id, NULL, p_entity_id, role_value, true
    FROM unnest(p_roles) AS role_value
    ON CONFLICT DO NOTHING;

    UPDATE public.organization_official_affiliations AS affiliation_row
    SET is_active = false, updated_at = now()
    WHERE affiliation_row.official_id = v_official_id
      AND affiliation_row.club_id = p_entity_id
      AND affiliation_row.role NOT IN (SELECT unnest(p_roles));
  END IF;

  RETURN v_official_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_manager_tournament_official_assignments_rpc(
  p_team_id uuid,
  p_officials jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_team public.event_teams%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_count integer;
BEGIN
  IF v_actor IS NULL OR pg_catalog.jsonb_typeof(p_officials) <> 'array' THEN
    RAISE EXCEPTION 'Authentication and a JSON officials array are required';
  END IF;

  SELECT * INTO v_team FROM public.event_teams AS team_row WHERE team_row.id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.manager_user_id <> v_actor THEN
    RAISE EXCEPTION 'Team not found or manager is not authorized';
  END IF;
  IF v_team.status IN ('OFFICIALLY_APPROVED'::public.event_team_status, 'REJECTED'::public.event_team_status)
    OR v_team.roster_locked THEN
    RAISE EXCEPTION 'Team officials are not editable';
  END IF;

  SELECT count(*) INTO v_count FROM pg_catalog.jsonb_array_elements(p_officials);
  SELECT * INTO v_category FROM public.event_categories AS category_row WHERE category_row.id = v_team.category_id;
  IF v_count < 2 OR v_count > v_category.max_officials THEN
    RAISE EXCEPTION 'Officials must include at least two people and not exceed %', v_category.max_officials;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
    WHERE entry.value->>'role' NOT IN ('HEAD_COACH', 'ASSISTANT_COACH', 'TEAM_MANAGER', 'MEDIC', 'KITMAN')
      OR nullif(entry.value->>'official_id', '') IS NULL
  ) THEN RAISE EXCEPTION 'Officials contain an invalid role or directory record'; END IF;

  IF (SELECT count(*) FROM pg_catalog.jsonb_array_elements(p_officials) WHERE value->>'role' = 'HEAD_COACH') <> 1
    OR (SELECT count(*) FROM pg_catalog.jsonb_array_elements(p_officials) WHERE value->>'role' = 'TEAM_MANAGER') <> 1 THEN
    RAISE EXCEPTION 'Exactly one head coach and one team manager are required';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
    JOIN public.tournament_official_directory AS directory_row
      ON directory_row.id = (entry.value->>'official_id')::uuid
    WHERE entry.value->>'role' = 'HEAD_COACH'
      AND (
        directory_row.is_active = false
        OR directory_row.license_type IS NULL
        OR (
          directory_row.license_type <> 'Belum Berlisensi'
          AND nullif(btrim(directory_row.license_number), '') IS NULL
        )
      )
  ) THEN RAISE EXCEPTION 'The head coach is inactive or license data is incomplete'; END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
    JOIN public.tournament_official_directory AS directory_row
      ON directory_row.id = (entry.value->>'official_id')::uuid
    LEFT JOIN public.organization_official_affiliations AS affiliation_row
      ON affiliation_row.official_id = directory_row.id
      AND affiliation_row.is_active
      AND (
        (v_team.school_id IS NOT NULL AND affiliation_row.school_id = v_team.school_id)
        OR (v_team.club_id IS NOT NULL AND affiliation_row.club_id = v_team.club_id)
      )
      AND affiliation_row.role = entry.value->>'role'
    WHERE affiliation_row.id IS NULL
  ) THEN RAISE EXCEPTION 'An official is not affiliated with this organization and role'; END IF;

  IF (
    SELECT count(DISTINCT entry.value->>'official_id')
    FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
  ) <> v_count THEN RAISE EXCEPTION 'The same official cannot be assigned twice'; END IF;

  DELETE FROM public.event_team_officials WHERE team_id = p_team_id;
  INSERT INTO public.event_team_officials (
    team_id, official_id, role, full_name, phone, id_card_number, license_type, license_number
  )
  SELECT p_team_id,
         directory_row.id,
         entry.value->>'role',
         directory_row.full_name,
         directory_row.phone,
         directory_row.nik,
         directory_row.license_type,
         directory_row.license_number
  FROM pg_catalog.jsonb_array_elements(p_officials) AS entry(value)
  JOIN public.tournament_official_directory AS directory_row
    ON directory_row.id = (entry.value->>'official_id')::uuid;

  RETURN pg_catalog.jsonb_build_object('success', true, 'official_count', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_manager_tournament_team_rpc(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_result jsonb;
BEGIN
  SELECT pg_catalog.jsonb_build_object(
    'team_id', team_row.id,
    'event_id', team_row.event_id,
    'event_name', event_row.name,
    'event_date', coalesce(event_row.start_date, event_row.date),
    'event_location', event_row.location,
    'category_id', category_row.id,
    'category_name', category_row.name,
    'category_type', category_row.category_type,
    'min_players', category_row.min_players,
    'max_players', category_row.max_players,
    'max_officials', category_row.max_officials,
    'team_name', team_row.team_name,
    'team_status', team_row.status,
    'registration_state', team_row.registration_state,
    'registration_fee', team_row.registration_fee_snapshot,
    'deposit_amount_due', team_row.deposit_amount_due,
    'deposit_due_at', team_row.deposit_due_at,
    'deposit_status', team_row.deposit_status,
    'deposit_proof_path', team_row.deposit_proof_path,
    'screening_notes', team_row.screening_notes,
    'roster_locked', team_row.roster_locked,
    'school_id', team_row.school_id,
    'club_id', team_row.club_id
  ) INTO v_result
  FROM public.event_teams AS team_row
  JOIN public.events AS event_row ON event_row.id = team_row.event_id
  JOIN public.event_categories AS category_row ON category_row.id = team_row.category_id
  WHERE team_row.id = p_team_id AND team_row.manager_user_id = v_actor;
  IF v_actor IS NULL OR v_result IS NULL THEN RAISE EXCEPTION 'Team not found or manager is not authorized'; END IF;
  RETURN v_result;
END;
$$;

ALTER TABLE public.tournament_official_directory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_official_affiliations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tournament_official_directory FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.organization_official_affiliations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_organization_official_manager(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_organization_officials_rpc(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_organization_official_rpc(text, uuid, text, text, text, text[], text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_manager_tournament_official_assignments_rpc(uuid, jsonb) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_organization_official_manager(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_officials_rpc(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_organization_official_rpc(text, uuid, text, text, text, text[], text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_manager_tournament_official_assignments_rpc(uuid, jsonb) TO authenticated;

COMMIT;
