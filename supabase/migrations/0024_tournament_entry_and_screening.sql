-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0022 player identity objects and existing AFP events, profiles, regions, roles, and role helpers.
-- School/club entities and affiliations are additive compatibility structures.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.player_academic_history') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regtype('public.player_verification_status') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required event, player identity, region, profile, or role objects are missing';
  END IF;

  IF to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required AFP authorization helpers are missing';
  END IF;
END;
$$;

CREATE TYPE public.tournament_category_type AS ENUM (
  'SEKOLAH_SD', 'SEKOLAH_SMP', 'SEKOLAH_SMA', 'MAHASISWA',
  'AKADEMI_USIA_DINI', 'KLUB_UMUM', 'KEJURDA_AFK'
);

CREATE TYPE public.event_team_status AS ENUM (
  'DRAFT', 'SUBMITTED', 'NEEDS_REVISION', 'SCREENING_PASSED',
  'OFFICIALLY_APPROVED', 'REJECTED'
);

CREATE TYPE public.roster_player_status AS ENUM (
  'ELIGIBLE', 'AGE_INVALID', 'AFFILIATION_INVALID', 'DUAL_REPRESENTATION',
  'DOCUMENT_UNVERIFIED', 'SUSPENDED'
);

CREATE TABLE IF NOT EXISTS public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(150) NOT NULL,
  npsn varchar(30) UNIQUE,
  kabupaten_kota_id uuid NOT NULL REFERENCES public.kabupaten_kota(id) ON DELETE RESTRICT,
  owner_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clubs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(150) NOT NULL,
  code varchar(50) UNIQUE,
  kabupaten_kota_id uuid NOT NULL REFERENCES public.kabupaten_kota(id) ON DELETE RESTRICT,
  owner_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.school_managers (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.club_managers (
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.player_club_affiliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  started_at date,
  ended_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_player_club_affiliation UNIQUE (player_id, club_id)
);

ALTER TABLE public.player_academic_history
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_player_academic_history_school
  ON public.player_academic_history (school_id, player_id, is_current);
CREATE INDEX IF NOT EXISTS idx_player_club_affiliations_active
  ON public.player_club_affiliations (club_id, player_id, is_active);

CREATE TABLE IF NOT EXISTS public.event_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  category_type public.tournament_category_type NOT NULL,
  name varchar(100) NOT NULL,
  gender varchar(10) NOT NULL DEFAULT 'PUTRA' CHECK (gender IN ('PUTRA', 'PUTRI', 'CAMPURAN')),
  min_birth_date date,
  max_birth_date date,
  min_players integer NOT NULL DEFAULT 10,
  max_players integer NOT NULL DEFAULT 14,
  max_officials integer NOT NULL DEFAULT 4,
  max_teams integer NOT NULL DEFAULT 16,
  registration_deadline timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_category_player_limits CHECK (min_players > 0 AND max_players >= min_players),
  CONSTRAINT chk_category_birth_limits CHECK (min_birth_date IS NULL OR max_birth_date IS NULL OR min_birth_date <= max_birth_date)
);

CREATE TABLE IF NOT EXISTS public.event_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.event_categories(id) ON DELETE RESTRICT,
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  afk_regency_id uuid REFERENCES public.kabupaten_kota(id) ON DELETE SET NULL,
  team_name varchar(150) NOT NULL,
  manager_user_id uuid NOT NULL REFERENCES auth.users(id),
  manager_name varchar(150) NOT NULL,
  manager_phone varchar(50) NOT NULL,
  official_color_primary varchar(50) DEFAULT 'Merah',
  official_color_secondary varchar(50) DEFAULT 'Putih',
  status public.event_team_status NOT NULL DEFAULT 'DRAFT',
  screening_notes text,
  submitted_at timestamptz,
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_event_category_school UNIQUE NULLS NOT DISTINCT (category_id, school_id),
  CONSTRAINT uq_event_category_club UNIQUE NULLS NOT DISTINCT (category_id, club_id),
  CONSTRAINT chk_team_origin CHECK (
    (school_id IS NOT NULL AND club_id IS NULL AND afk_regency_id IS NULL)
    OR (club_id IS NOT NULL AND school_id IS NULL AND afk_regency_id IS NULL)
    OR (afk_regency_id IS NOT NULL AND school_id IS NULL AND club_id IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.event_team_rosters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.event_teams(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  jersey_number integer NOT NULL CHECK (jersey_number BETWEEN 1 AND 99),
  position varchar(20) NOT NULL CHECK (position IN ('GK', 'ANKER', 'FLANK', 'PIVOT', 'ALL_ROUND')),
  is_captain boolean NOT NULL DEFAULT false,
  screening_status public.roster_player_status NOT NULL DEFAULT 'ELIGIBLE',
  screening_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_team_jersey UNIQUE (team_id, jersey_number),
  CONSTRAINT uq_team_player UNIQUE (team_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_event_categories_event_active
  ON public.event_categories (event_id, is_active);
CREATE INDEX IF NOT EXISTS idx_event_teams_event_category_status
  ON public.event_teams (event_id, category_id, status);
CREATE INDEX IF NOT EXISTS idx_event_team_rosters_team_player_status
  ON public.event_team_rosters (team_id, player_id, screening_status);

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_club_affiliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_team_rosters ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.schools, public.clubs, public.school_managers,
  public.club_managers, public.player_club_affiliations, public.event_categories,
  public.event_teams, public.event_team_rosters FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.schools, public.clubs, public.event_categories TO anon, authenticated;
GRANT SELECT ON TABLE public.event_teams TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.event_team_rosters TO authenticated;
GRANT INSERT, UPDATE ON TABLE public.event_teams TO authenticated;
GRANT SELECT ON TABLE public.school_managers, public.club_managers,
  public.player_club_affiliations TO authenticated;

DROP POLICY IF EXISTS "Public can read approved event team summaries" ON public.event_teams;
CREATE POLICY "Public can read approved event team summaries"
  ON public.event_teams FOR SELECT TO anon
  USING (status = 'OFFICIALLY_APPROVED');

DROP POLICY IF EXISTS "Team actors and event administrators read teams" ON public.event_teams;
CREATE POLICY "Team actors and event administrators read teams"
  ON public.event_teams FOR SELECT TO authenticated
  USING (
    manager_user_id = (SELECT auth.uid())
    OR status = 'OFFICIALLY_APPROVED'
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = event_teams.event_id
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
          OR public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
        )
    )
  );

DROP POLICY IF EXISTS "Verified entity managers insert teams" ON public.event_teams;
CREATE POLICY "Verified entity managers insert teams"
  ON public.event_teams FOR INSERT TO authenticated
  WITH CHECK (
    manager_user_id = (SELECT auth.uid())
    AND status = 'DRAFT'
    AND (
      (school_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.schools AS school_row
        JOIN public.school_managers AS manager_row ON manager_row.school_id = school_row.id
        WHERE school_row.id = event_teams.school_id
          AND school_row.is_verified AND manager_row.is_active
          AND manager_row.user_id = (SELECT auth.uid())
      ))
      OR (club_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.clubs AS club_row
        JOIN public.club_managers AS manager_row ON manager_row.club_id = club_row.id
        WHERE club_row.id = event_teams.club_id
          AND club_row.is_verified AND manager_row.is_active
          AND manager_row.user_id = (SELECT auth.uid())
      ))
      OR (afk_regency_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.profiles AS profile_row
        WHERE profile_row.id = (SELECT auth.uid())
          AND profile_row.kabupaten_kota_id = afk_regency_id
      ))
    )
  );

DROP POLICY IF EXISTS "Managers revise draft teams" ON public.event_teams;
CREATE POLICY "Managers revise draft teams"
  ON public.event_teams FOR UPDATE TO authenticated
  USING (
    manager_user_id = (SELECT auth.uid())
    AND status IN ('DRAFT', 'NEEDS_REVISION')
  )
  WITH CHECK (
    manager_user_id = (SELECT auth.uid())
    AND status IN ('DRAFT', 'NEEDS_REVISION', 'SUBMITTED')
  );

DROP POLICY IF EXISTS "Event officials approve or reject teams" ON public.event_teams;
CREATE POLICY "Event officials approve or reject teams"
  ON public.event_teams FOR UPDATE TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = event_teams.event_id
        AND (event_row.created_by = (SELECT auth.uid())
          OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
              AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))))
    )
  )
  WITH CHECK (
    status IN ('SCREENING_PASSED', 'OFFICIALLY_APPROVED', 'REJECTED', 'NEEDS_REVISION')
  );

DROP POLICY IF EXISTS "Roster follows team access" ON public.event_team_rosters;
CREATE POLICY "Roster follows team access"
  ON public.event_team_rosters FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.event_teams AS team_row
      WHERE team_row.id = event_team_rosters.team_id
        AND (
          team_row.manager_user_id = (SELECT auth.uid())
          OR team_row.status = 'OFFICIALLY_APPROVED'
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR EXISTS (
            SELECT 1 FROM public.events AS event_row
            WHERE event_row.id = team_row.event_id
              AND (event_row.created_by = (SELECT auth.uid())
                OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
                    AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))))
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.event_teams AS team_row
      WHERE team_row.id = event_team_rosters.team_id
        AND team_row.manager_user_id = (SELECT auth.uid())
        AND team_row.status IN ('DRAFT', 'NEEDS_REVISION')
    )
  );

DROP POLICY IF EXISTS "Categories are public to read" ON public.event_categories;
CREATE POLICY "Categories are public to read"
  ON public.event_categories FOR SELECT TO anon, authenticated
  USING (is_active);

DROP POLICY IF EXISTS "Event organizers manage categories" ON public.event_categories;
CREATE POLICY "Event organizers manage categories"
  ON public.event_categories FOR ALL TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = event_categories.event_id
        AND (event_row.created_by = (SELECT auth.uid())
          OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
              AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))))
    )
  )
  WITH CHECK (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = event_categories.event_id
        AND (event_row.created_by = (SELECT auth.uid())
          OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
              AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))))
    )
  );

CREATE OR REPLACE FUNCTION public.validate_team_roster_screening(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  team_row public.event_teams%ROWTYPE;
  event_row public.events%ROWTYPE;
  category_row public.event_categories%ROWTYPE;
  roster_row public.event_team_rosters%ROWTYPE;
  player_row public.players%ROWTYPE;
  detail_item jsonb;
  details jsonb := '[]'::jsonb;
  eligible_count integer := 0;
  invalid_count integer := 0;
  total_players integer := 0;
  final_status public.event_team_status;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO team_row FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;

  IF team_row.manager_user_id <> (SELECT auth.uid())
    AND NOT public.is_admin_provinsi((SELECT auth.uid()))
    AND NOT EXISTS (
      SELECT 1 FROM public.events AS source_event
      WHERE source_event.id = team_row.event_id
        AND (source_event.created_by = (SELECT auth.uid())
          OR (public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
              AND source_event.created_by = (SELECT auth.uid())))
    ) THEN
    RAISE EXCEPTION 'Not authorized to screen this team';
  END IF;

  SELECT * INTO event_row FROM public.events WHERE id = team_row.event_id;
  SELECT * INTO category_row FROM public.event_categories WHERE id = team_row.category_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Category not found'; END IF;

  FOR roster_row IN
    SELECT * FROM public.event_team_rosters WHERE team_id = p_team_id
  LOOP
    total_players := total_players + 1;
    SELECT * INTO player_row FROM public.players WHERE id = roster_row.player_id;

    roster_row.screening_status := 'ELIGIBLE';
    roster_row.screening_reason := NULL;

    IF player_row.verification_status = 'suspended'::public.player_verification_status THEN
      roster_row.screening_status := 'SUSPENDED';
      roster_row.screening_reason := 'Pemain sedang dikenakan sanksi disiplin.';
    ELSIF player_row.verification_status <> 'verified'::public.player_verification_status THEN
      roster_row.screening_status := 'DOCUMENT_UNVERIFIED';
      roster_row.screening_reason := 'Status identitas atau dokumen pemain belum VERIFIED.';
    ELSIF category_row.max_birth_date IS NOT NULL
      AND player_row.date_of_birth < category_row.max_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir melewati batas cut-off kategori.';
    ELSIF category_row.min_birth_date IS NOT NULL
      AND player_row.date_of_birth > category_row.min_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir di luar batas usia kategori.';
    ELSIF EXISTS (
      SELECT 1
      FROM public.event_team_rosters AS other_roster
      JOIN public.event_teams AS other_team ON other_team.id = other_roster.team_id
      WHERE other_roster.player_id = roster_row.player_id
        AND other_team.event_id = team_row.event_id
        AND other_team.id <> team_row.id
        AND other_team.status <> 'REJECTED'
    ) THEN
      roster_row.screening_status := 'DUAL_REPRESENTATION';
      roster_row.screening_reason := 'Pemain sudah terdaftar di tim lain pada event yang sama.';
    ELSIF category_row.category_type IN ('SEKOLAH_SD', 'SEKOLAH_SMP', 'SEKOLAH_SMA')
      AND NOT EXISTS (
        SELECT 1 FROM public.player_academic_history AS history_row
        WHERE history_row.player_id = roster_row.player_id
          AND history_row.is_current
          AND history_row.school_id = team_row.school_id
      ) THEN
      roster_row.screening_status := 'AFFILIATION_INVALID';
      roster_row.screening_reason := 'Pemain tidak memiliki afiliasi aktif dengan sekolah tim.';
    ELSIF category_row.category_type IN ('AKADEMI_USIA_DINI', 'KLUB_UMUM')
      AND NOT EXISTS (
        SELECT 1 FROM public.player_club_affiliations AS affiliation_row
        WHERE affiliation_row.player_id = roster_row.player_id
          AND affiliation_row.club_id = team_row.club_id
          AND affiliation_row.is_active
      ) THEN
      roster_row.screening_status := 'AFFILIATION_INVALID';
      roster_row.screening_reason := 'Pemain tidak memiliki afiliasi aktif dengan klub tim.';
    END IF;

    IF roster_row.screening_status = 'ELIGIBLE' THEN eligible_count := eligible_count + 1;
    ELSE invalid_count := invalid_count + 1; END IF;

    UPDATE public.event_team_rosters
    SET screening_status = roster_row.screening_status,
        screening_reason = roster_row.screening_reason
    WHERE id = roster_row.id;

    detail_item := jsonb_build_object(
      'player_id', roster_row.player_id,
      'status', roster_row.screening_status,
      'reason', roster_row.screening_reason
    );
    details := details || jsonb_build_array(detail_item);
  END LOOP;

  IF invalid_count > 0 THEN
    final_status := 'NEEDS_REVISION';
  ELSIF total_players < category_row.min_players OR total_players > category_row.max_players THEN
    final_status := 'NEEDS_REVISION';
  ELSE
    final_status := 'SCREENING_PASSED';
  END IF;

  UPDATE public.event_teams
  SET status = final_status,
      screening_notes = CASE
        WHEN invalid_count > 0 THEN 'Ada pemain yang belum lolos seluruh parameter skrining.'
        WHEN total_players < category_row.min_players THEN pg_catalog.format('Kuota kurang dari minimum %s pemain.', category_row.min_players)
        WHEN total_players > category_row.max_players THEN pg_catalog.format('Kuota melebihi maksimum %s pemain.', category_row.max_players)
        ELSE 'Seluruh pemain lolos skrining otomatis.'
      END,
      submitted_at = CASE WHEN final_status = 'SCREENING_PASSED' THEN pg_catalog.now() ELSE submitted_at END,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN jsonb_build_object(
    'total_players', total_players,
    'eligible_count', eligible_count,
    'invalid_count', invalid_count,
    'team_status', final_status,
    'details', details
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_team_roster_screening(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_team_roster_screening(uuid) TO authenticated;

COMMIT;
