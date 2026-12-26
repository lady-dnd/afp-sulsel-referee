-- DRAFT OFFLINE: approval, preflight, and staging role-matrix verification required.
-- Extends the existing 0042 tournament entry RPC; preserves manager self-registration.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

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
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regprocedure('public.submit_tournament_entry_rpc(uuid,uuid,uuid,uuid,uuid,character varying,character varying,character varying,character varying,character varying,jsonb,jsonb,text)') IS NULL
    OR to_regprocedure('public.validate_team_roster_screening(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: tournament, organization, player, or authorization dependencies are missing';
  END IF;

  IF (
    SELECT count(*)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (table_name, column_name) IN (
        ('events', 'organizer_user_id'), ('events', 'created_by'), ('events', 'status'),
        ('events', 'tournament_scope'), ('events', 'allowed_regency_ids'),
        ('event_teams', 'manager_user_id'), ('schools', 'owner_user_id'),
        ('schools', 'is_verified'), ('school_managers', 'is_active'),
        ('clubs', 'owner_user_id'), ('clubs', 'is_verified'), ('club_managers', 'is_active'),
        ('players', 'is_verified'), ('players', 'verification_status'),
          ('profiles', 'id'), ('profiles', 'is_active'), ('profiles', 'deleted_at'),
          ('profiles', 'registration_status'), ('user_roles', 'user_id'), ('user_roles', 'role'),
        ('player_academic_history', 'school_id'), ('player_academic_history', 'is_current'),
        ('player_academic_history', 'status'), ('player_club_affiliations', 'is_active')
      )
        ) <> 24 THEN
    RAISE EXCEPTION 'Preflight failed: organization ownership, event scope, or player affiliation columns differ';
  END IF;
END;
$$;

CREATE SCHEMA IF NOT EXISTS afp_tournament_private;
REVOKE ALL ON SCHEMA afp_tournament_private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION afp_tournament_private.resolve_registration_manager_user(
  p_entity_type text,
  p_entity_id uuid,
  p_preferred_user_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_manager_role public.app_role;
  v_manager_user_id uuid;
BEGIN
  v_manager_role := CASE p_entity_type
    WHEN 'school' THEN 'official_sekolah'::public.app_role
    WHEN 'club' THEN 'manajer_klub'::public.app_role
    ELSE NULL
  END;
  IF v_manager_role IS NULL OR p_entity_id IS NULL THEN RETURN NULL; END IF;

  IF p_entity_type = 'school' THEN
    SELECT COALESCE(
      CASE WHEN p_preferred_user_id IS NOT NULL AND (
        (school_row.owner_user_id = p_preferred_user_id AND EXISTS (
          SELECT 1 FROM public.user_roles AS role_row
          JOIN public.profiles AS profile_row ON profile_row.id = role_row.user_id
          WHERE role_row.user_id = p_preferred_user_id
            AND role_row.role = v_manager_role
            AND profile_row.is_active IS DISTINCT FROM false
            AND profile_row.deleted_at IS NULL
            AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
        ))
        OR EXISTS (
          SELECT 1 FROM public.school_managers AS manager_row
          JOIN public.user_roles AS role_row ON role_row.user_id = manager_row.user_id
          JOIN public.profiles AS profile_row ON profile_row.id = manager_row.user_id
          WHERE manager_row.school_id = school_row.id
            AND manager_row.user_id = p_preferred_user_id
            AND manager_row.is_active
            AND role_row.role = v_manager_role
            AND profile_row.is_active IS DISTINCT FROM false
            AND profile_row.deleted_at IS NULL
            AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
        )
      ) THEN p_preferred_user_id END,
      CASE WHEN school_row.owner_user_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.user_roles AS role_row
        JOIN public.profiles AS profile_row ON profile_row.id = role_row.user_id
        WHERE role_row.user_id = school_row.owner_user_id
          AND role_row.role = v_manager_role
          AND profile_row.is_active IS DISTINCT FROM false
          AND profile_row.deleted_at IS NULL
          AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
      ) THEN school_row.owner_user_id END,
      (
        SELECT manager_row.user_id
        FROM public.school_managers AS manager_row
        JOIN public.user_roles AS role_row ON role_row.user_id = manager_row.user_id
        JOIN public.profiles AS profile_row ON profile_row.id = manager_row.user_id
        WHERE manager_row.school_id = school_row.id
          AND manager_row.is_active
          AND role_row.role = v_manager_role
          AND profile_row.is_active IS DISTINCT FROM false
          AND profile_row.deleted_at IS NULL
          AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
        ORDER BY (manager_row.user_id = school_row.owner_user_id) DESC, manager_row.created_at, manager_row.user_id
        LIMIT 1
      )
    ) INTO v_manager_user_id
    FROM public.schools AS school_row
    WHERE school_row.id = p_entity_id AND school_row.is_verified;
  ELSE
    SELECT COALESCE(
      CASE WHEN p_preferred_user_id IS NOT NULL AND (
        (club_row.owner_user_id = p_preferred_user_id AND EXISTS (
          SELECT 1 FROM public.user_roles AS role_row
          JOIN public.profiles AS profile_row ON profile_row.id = role_row.user_id
          WHERE role_row.user_id = p_preferred_user_id
            AND role_row.role = v_manager_role
            AND profile_row.is_active IS DISTINCT FROM false
            AND profile_row.deleted_at IS NULL
            AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
        ))
        OR EXISTS (
          SELECT 1 FROM public.club_managers AS manager_row
          JOIN public.user_roles AS role_row ON role_row.user_id = manager_row.user_id
          JOIN public.profiles AS profile_row ON profile_row.id = manager_row.user_id
          WHERE manager_row.club_id = club_row.id
            AND manager_row.user_id = p_preferred_user_id
            AND manager_row.is_active
            AND role_row.role = v_manager_role
            AND profile_row.is_active IS DISTINCT FROM false
            AND profile_row.deleted_at IS NULL
            AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
        )
      ) THEN p_preferred_user_id END,
      CASE WHEN club_row.owner_user_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.user_roles AS role_row
        JOIN public.profiles AS profile_row ON profile_row.id = role_row.user_id
        WHERE role_row.user_id = club_row.owner_user_id
          AND role_row.role = v_manager_role
          AND profile_row.is_active IS DISTINCT FROM false
          AND profile_row.deleted_at IS NULL
          AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
      ) THEN club_row.owner_user_id END,
      (
        SELECT manager_row.user_id
        FROM public.club_managers AS manager_row
        JOIN public.user_roles AS role_row ON role_row.user_id = manager_row.user_id
        JOIN public.profiles AS profile_row ON profile_row.id = manager_row.user_id
        WHERE manager_row.club_id = club_row.id
          AND manager_row.is_active
          AND role_row.role = v_manager_role
          AND profile_row.is_active IS DISTINCT FROM false
          AND profile_row.deleted_at IS NULL
          AND (profile_row.registration_status = 'approved' OR profile_row.registration_status IS NULL)
        ORDER BY (manager_row.user_id = club_row.owner_user_id) DESC, manager_row.created_at, manager_row.user_id
        LIMIT 1
      )
    ) INTO v_manager_user_id
    FROM public.clubs AS club_row
    WHERE club_row.id = p_entity_id AND club_row.is_verified;
  END IF;

  RETURN v_manager_user_id;
END;
$$;

REVOKE ALL ON FUNCTION afp_tournament_private.resolve_registration_manager_user(text, uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_event_tournament_registration_context_rpc(p_event_id uuid)
RETURNS TABLE (
  id uuid,
  name text,
  date date,
  start_date date,
  end_date date,
  location text,
  category text,
  status text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  tournament_scope text,
  allowed_regency_ids uuid[],
  organization_region_id uuid,
  organization_region_name text,
  region_eligibility text,
  region_eligibility_reason text,
  requires_cross_region_letter boolean,
  categories jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
BEGIN
  IF v_actor IS NULL
    OR NOT public.has_role(v_actor, 'panitia'::public.app_role) THEN
    RAISE EXCEPTION 'Organizer role required';
  END IF;

  SELECT * INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = p_event_id
    AND event_row.status = 'DISETUJUI'
    AND event_row.deleted_at IS NULL
    AND (event_row.created_by = v_actor OR event_row.organizer_user_id = v_actor);
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved event is not organized by caller'; END IF;

  RETURN QUERY
  SELECT
    v_event.id,
    v_event.name::text,
    v_event.date,
    v_event.start_date,
    v_event.end_date,
    v_event.location,
    v_event.category,
    v_event.status::text,
    v_event.kabupaten_kota_id,
    region_row.name::text,
    v_event.tournament_scope::text,
    v_event.allowed_regency_ids,
    v_event.kabupaten_kota_id,
    region_row.name::text,
    CASE WHEN v_event.kabupaten_kota_id IS NULL THEN 'UNKNOWN' ELSE 'ELIGIBLE' END::text,
    CASE
      WHEN v_event.kabupaten_kota_id IS NULL THEN 'Wilayah event belum tersedia.'
      ELSE 'Penyelenggara dapat mendaftarkan entitas peserta yang memenuhi cakupan wilayah event.'
    END::text,
    false,
    COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', category_row.id,
          'name', category_row.name,
          'category_type', category_row.category_type,
          'gender', category_row.gender,
          'min_birth_date', category_row.min_birth_date,
          'max_birth_date', category_row.max_birth_date,
          'min_players', category_row.min_players,
          'max_players', category_row.max_players,
          'max_officials', category_row.max_officials,
          'max_teams', category_row.max_teams,
          'registration_deadline', category_row.registration_deadline,
          'registration_fee', category_row.registration_fee,
          'is_active', category_row.is_active,
          'is_registration_open', category_row.is_active
            AND (category_row.registration_deadline IS NULL OR category_row.registration_deadline >= pg_catalog.now())
        ) ORDER BY category_row.name
      )
      FROM public.event_categories AS category_row
      WHERE category_row.event_id = v_event.id
        AND category_row.is_active
        AND (category_row.registration_deadline IS NULL OR category_row.registration_deadline >= pg_catalog.now())
    ), '[]'::jsonb)
  FROM public.kabupaten_kota AS region_row
  WHERE region_row.id = v_event.kabupaten_kota_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_event_registration_entities_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_search text DEFAULT NULL
)
RETURNS TABLE (
  entity_type text,
  entity_id uuid,
  name text,
  kabupaten_kota_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_search text := NULLIF(pg_catalog.btrim(p_search), '');
BEGIN
  IF v_actor IS NULL
    OR NOT public.has_role(v_actor, 'panitia'::public.app_role) THEN
    RAISE EXCEPTION 'Organizer role required';
  END IF;

  SELECT * INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = p_event_id
    AND event_row.status = 'DISETUJUI'
    AND event_row.deleted_at IS NULL
    AND (event_row.created_by = v_actor OR event_row.organizer_user_id = v_actor);
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved event is not organized by caller'; END IF;

  SELECT * INTO v_category
  FROM public.event_categories AS category_row
  WHERE category_row.id = p_category_id
    AND category_row.event_id = v_event.id
    AND category_row.is_active
    AND (category_row.registration_deadline IS NULL OR category_row.registration_deadline >= pg_catalog.now());
  IF NOT FOUND THEN RAISE EXCEPTION 'Open tournament category not found'; END IF;

  IF v_category.category_type IN (
    'SEKOLAH_SD'::public.tournament_category_type,
    'SEKOLAH_SMP'::public.tournament_category_type,
    'SEKOLAH_SMA'::public.tournament_category_type,
    'MAHASISWA'::public.tournament_category_type
  ) THEN
    RETURN QUERY
    SELECT 'school'::text, school_row.id, school_row.name::text, school_row.kabupaten_kota_id
    FROM public.schools AS school_row
    WHERE school_row.is_verified
      AND afp_tournament_private.resolve_registration_manager_user('school', school_row.id, NULL) IS NOT NULL
      AND (v_search IS NULL OR pg_catalog.strpos(pg_catalog.lower(school_row.name), pg_catalog.lower(v_search)) > 0)
      AND (v_event.tournament_scope::text <> 'LOKAL_KABUPATEN'
        OR school_row.kabupaten_kota_id = v_event.kabupaten_kota_id)
      AND (v_event.tournament_scope::text <> 'LINTAS_WILAYAH'
        OR v_event.allowed_regency_ids IS NULL
        OR school_row.kabupaten_kota_id = ANY(v_event.allowed_regency_ids))
    ORDER BY school_row.name
    LIMIT 100;
  ELSIF v_category.category_type IN (
    'AKADEMI_USIA_DINI'::public.tournament_category_type,
    'KLUB_UMUM'::public.tournament_category_type
  ) THEN
    RETURN QUERY
    SELECT 'club'::text, club_row.id, club_row.name::text, club_row.kabupaten_kota_id
    FROM public.clubs AS club_row
    WHERE club_row.is_verified
      AND afp_tournament_private.resolve_registration_manager_user('club', club_row.id, NULL) IS NOT NULL
      AND (v_search IS NULL OR pg_catalog.strpos(pg_catalog.lower(club_row.name), pg_catalog.lower(v_search)) > 0)
      AND (v_event.tournament_scope::text <> 'LOKAL_KABUPATEN'
        OR club_row.kabupaten_kota_id = v_event.kabupaten_kota_id)
      AND (v_event.tournament_scope::text <> 'LINTAS_WILAYAH'
        OR v_event.allowed_regency_ids IS NULL
        OR club_row.kabupaten_kota_id = ANY(v_event.allowed_regency_ids))
    ORDER BY club_row.name
    LIMIT 100;
  ELSE
    RETURN;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_event_registration_roster_rpc(
  p_event_id uuid,
  p_category_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_search text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  full_name text,
  primary_position text,
  age_eligible boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_category public.event_categories%ROWTYPE;
  v_search text := NULLIF(pg_catalog.btrim(p_search), '');
BEGIN
  IF v_actor IS NULL
    OR NOT public.has_role(v_actor, 'panitia'::public.app_role) THEN
    RAISE EXCEPTION 'Organizer role required';
  END IF;

  SELECT * INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = p_event_id
    AND event_row.status = 'DISETUJUI'
    AND event_row.deleted_at IS NULL
    AND (event_row.created_by = v_actor OR event_row.organizer_user_id = v_actor);
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved event is not organized by caller'; END IF;

  SELECT * INTO v_category
  FROM public.event_categories AS category_row
  WHERE category_row.id = p_category_id
    AND category_row.event_id = v_event.id
    AND category_row.is_active
    AND (category_row.registration_deadline IS NULL OR category_row.registration_deadline >= pg_catalog.now());
  IF NOT FOUND THEN RAISE EXCEPTION 'Open tournament category not found'; END IF;

  IF p_entity_type = 'school'
    AND v_category.category_type IN (
      'SEKOLAH_SD'::public.tournament_category_type,
      'SEKOLAH_SMP'::public.tournament_category_type,
      'SEKOLAH_SMA'::public.tournament_category_type,
      'MAHASISWA'::public.tournament_category_type
    ) THEN
    RETURN QUERY
    SELECT DISTINCT player_row.id, player_row.full_name::text,
      player_row.primary_position::text, true
    FROM public.schools AS school_row
    JOIN public.player_academic_history AS history_row
      ON history_row.school_id = school_row.id
      AND history_row.is_current
      AND history_row.status = 'aktif'
    JOIN public.players AS player_row ON player_row.id = history_row.player_id
    WHERE school_row.id = p_entity_id
      AND school_row.is_verified
      AND afp_tournament_private.resolve_registration_manager_user('school', school_row.id, NULL) IS NOT NULL
      AND player_row.is_verified
      AND player_row.verification_status = 'verified'::public.player_verification_status
      AND (v_search IS NULL OR pg_catalog.strpos(pg_catalog.lower(player_row.full_name), pg_catalog.lower(v_search)) > 0)
      AND (v_category.min_birth_date IS NULL OR player_row.date_of_birth >= v_category.min_birth_date)
      AND (v_category.max_birth_date IS NULL OR player_row.date_of_birth <= v_category.max_birth_date)
      AND (v_event.tournament_scope::text <> 'LOKAL_KABUPATEN'
        OR school_row.kabupaten_kota_id = v_event.kabupaten_kota_id)
      AND (v_event.tournament_scope::text <> 'LINTAS_WILAYAH'
        OR v_event.allowed_regency_ids IS NULL
        OR school_row.kabupaten_kota_id = ANY(v_event.allowed_regency_ids))
    ORDER BY player_row.full_name
    LIMIT 250;
  ELSIF p_entity_type = 'club'
    AND v_category.category_type IN (
      'AKADEMI_USIA_DINI'::public.tournament_category_type,
      'KLUB_UMUM'::public.tournament_category_type
    ) THEN
    RETURN QUERY
    SELECT DISTINCT player_row.id, player_row.full_name::text,
      player_row.primary_position::text, true
    FROM public.clubs AS club_row
    JOIN public.player_club_affiliations AS affiliation_row
      ON affiliation_row.club_id = club_row.id AND affiliation_row.is_active
    JOIN public.players AS player_row ON player_row.id = affiliation_row.player_id
    WHERE club_row.id = p_entity_id
      AND club_row.is_verified
      AND afp_tournament_private.resolve_registration_manager_user('club', club_row.id, NULL) IS NOT NULL
      AND player_row.is_verified
      AND player_row.verification_status = 'verified'::public.player_verification_status
      AND (v_search IS NULL OR pg_catalog.strpos(pg_catalog.lower(player_row.full_name), pg_catalog.lower(v_search)) > 0)
      AND (v_category.min_birth_date IS NULL OR player_row.date_of_birth >= v_category.min_birth_date)
      AND (v_category.max_birth_date IS NULL OR player_row.date_of_birth <= v_category.max_birth_date)
      AND (v_event.tournament_scope::text <> 'LOKAL_KABUPATEN'
        OR club_row.kabupaten_kota_id = v_event.kabupaten_kota_id)
      AND (v_event.tournament_scope::text <> 'LINTAS_WILAYAH'
        OR v_event.allowed_regency_ids IS NULL
        OR club_row.kabupaten_kota_id = ANY(v_event.allowed_regency_ids))
    ORDER BY player_row.full_name
    LIMIT 250;
  ELSE
    RAISE EXCEPTION 'Organization is not valid for the selected category';
  END IF;
END;
$$;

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
  p_officials jsonb DEFAULT '[]'::jsonb,
  p_cross_region_permit_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_category public.event_categories%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_team_id uuid;
  v_origin_regency_id uuid;
  v_team_manager_id uuid;
  v_is_event_organizer boolean := false;
  v_roster_count integer;
  v_registered_count integer;
  v_gk_count integer;
  v_captain_count integer;
  v_official_count integer;
  v_screening jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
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

  SELECT * INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = p_event_id
    AND event_row.status = 'DISETUJUI'
    AND event_row.deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved event not found'; END IF;
  v_is_event_organizer := public.has_role(v_actor, 'panitia'::public.app_role)
    AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor);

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
          OR v_is_event_organizer
        )
    ) THEN RAISE EXCEPTION 'School is not verified or is not available to the caller'; END IF;

    v_team_manager_id := afp_tournament_private.resolve_registration_manager_user('school', p_school_id, v_actor);
    IF v_team_manager_id IS NULL THEN
      RAISE EXCEPTION 'Selected school has no owner or active manager account';
    END IF;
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
          OR v_is_event_organizer
        )
    ) THEN RAISE EXCEPTION 'Club is not verified or is not available to the caller'; END IF;

    v_team_manager_id := afp_tournament_private.resolve_registration_manager_user('club', p_club_id, v_actor);
    IF v_team_manager_id IS NULL THEN
      RAISE EXCEPTION 'Selected club has no owner or active manager account';
    END IF;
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
    v_team_manager_id := v_actor;
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = p_event_id;
  SELECT CASE
    WHEN p_school_id IS NOT NULL THEN (SELECT kabupaten_kota_id FROM public.schools WHERE id = p_school_id)
    WHEN p_club_id IS NOT NULL THEN (SELECT kabupaten_kota_id FROM public.clubs WHERE id = p_club_id)
    ELSE p_afk_regency_id
  END INTO v_origin_regency_id;

  IF v_event.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
    AND v_origin_regency_id IS DISTINCT FROM v_event.kabupaten_kota_id THEN
    RAISE EXCEPTION 'Turnamen berstatus Lokal Kabupaten (%): Tim dari luar kabupaten tidak diperkenankan',
      (SELECT name FROM public.kabupaten_kota WHERE id = v_event.kabupaten_kota_id);
  END IF;
  IF v_event.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope
    AND v_event.allowed_regency_ids IS NOT NULL
    AND NOT (v_origin_regency_id = ANY(v_event.allowed_regency_ids)) THEN
    RAISE EXCEPTION 'Wilayah asal kontingen tidak termasuk dalam daftar wilayah yang diundang pada turnamen ini';
  END IF;
  IF p_school_id IS NOT NULL
    AND v_event.tournament_scope IN (
      'LINTAS_WILAYAH'::public.tournament_scope,
      'PROVINSI'::public.tournament_scope
    )
    AND v_origin_regency_id IS DISTINCT FROM v_event.kabupaten_kota_id
    AND nullif(pg_catalog.btrim(p_cross_region_permit_url), '') IS NULL THEN
    RAISE EXCEPTION 'Tim sekolah kontingen tamu luar daerah wajib melampirkan Surat Dispensasi / Rekomendasi Kepala Sekolah';
  END IF;

  SELECT pg_catalog.count(*) INTO v_roster_count FROM pg_catalog.jsonb_array_elements(p_roster);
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
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
    LEFT JOIN public.players AS player_row ON player_row.id = (entry.value->>'player_id')::uuid
    WHERE player_row.id IS NULL
      OR NOT player_row.is_verified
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
    origin_regency_id, cross_region_permit_url,
    team_name, manager_user_id, manager_name, manager_phone,
    official_color_primary, official_color_secondary, status
  ) VALUES (
    p_event_id, p_category_id, p_school_id, p_club_id, p_afk_regency_id,
    v_origin_regency_id, nullif(pg_catalog.btrim(p_cross_region_permit_url), ''),
    pg_catalog.btrim(p_team_name), v_team_manager_id, pg_catalog.btrim(p_manager_name), pg_catalog.btrim(p_manager_phone),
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
    'manager_user_id', v_team_manager_id,
    'registered_by', v_actor,
    'status', coalesce(v_screening->>'team_status', 'SUBMITTED'),
    'total_roster', v_roster_count,
    'screening', v_screening
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_team_roster_screening(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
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
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO team_row FROM public.event_teams WHERE id = p_team_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
  SELECT * INTO event_row FROM public.events WHERE id = team_row.event_id;
  SELECT * INTO category_row FROM public.event_categories WHERE id = team_row.category_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Category not found'; END IF;

  IF team_row.manager_user_id <> v_actor
    AND NOT public.is_admin_provinsi(v_actor)
    AND NOT (
      public.has_role(v_actor, 'panitia'::public.app_role)
      AND (event_row.created_by = v_actor OR event_row.organizer_user_id = v_actor)
    ) THEN
    RAISE EXCEPTION 'Not authorized to screen this team';
  END IF;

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
    ELSIF category_row.min_birth_date IS NOT NULL
      AND player_row.date_of_birth < category_row.min_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir melewati batas usia maksimum.';
    ELSIF category_row.max_birth_date IS NOT NULL
      AND player_row.date_of_birth > category_row.max_birth_date THEN
      roster_row.screening_status := 'AGE_INVALID';
      roster_row.screening_reason := 'Pemain lahir sebelum rentang usia minimum.';
    ELSIF EXISTS (
      SELECT 1
      FROM public.event_team_rosters AS other_roster
      JOIN public.event_teams AS other_team ON other_team.id = other_roster.team_id
      WHERE other_roster.player_id = roster_row.player_id
        AND other_team.event_id = team_row.event_id
        AND other_team.id <> team_row.id
        AND other_team.status <> 'REJECTED'::public.event_team_status
    ) THEN
      roster_row.screening_status := 'DUAL_REPRESENTATION';
      roster_row.screening_reason := 'Pemain sudah terdaftar di tim lain pada event yang sama.';
    ELSIF category_row.category_type IN (
      'SEKOLAH_SD'::public.tournament_category_type,
      'SEKOLAH_SMP'::public.tournament_category_type,
      'SEKOLAH_SMA'::public.tournament_category_type,
      'MAHASISWA'::public.tournament_category_type
    ) AND NOT EXISTS (
      SELECT 1 FROM public.player_academic_history AS history_row
      WHERE history_row.player_id = roster_row.player_id
        AND history_row.is_current
        AND history_row.status = 'aktif'
        AND history_row.school_id = team_row.school_id
    ) THEN
      roster_row.screening_status := 'AFFILIATION_INVALID';
      roster_row.screening_reason := 'Pemain tidak memiliki afiliasi aktif dengan sekolah tim.';
    ELSIF category_row.category_type IN (
      'AKADEMI_USIA_DINI'::public.tournament_category_type,
      'KLUB_UMUM'::public.tournament_category_type
    ) AND NOT EXISTS (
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

    detail_item := pg_catalog.jsonb_build_object(
      'player_id', roster_row.player_id,
      'status', roster_row.screening_status,
      'reason', roster_row.screening_reason
    );
    details := details || pg_catalog.jsonb_build_array(detail_item);
  END LOOP;

  IF invalid_count > 0 THEN
    final_status := 'NEEDS_REVISION'::public.event_team_status;
  ELSIF total_players < category_row.min_players OR total_players > category_row.max_players THEN
    final_status := 'NEEDS_REVISION'::public.event_team_status;
  ELSE
    final_status := 'SCREENING_PASSED'::public.event_team_status;
  END IF;

  UPDATE public.event_teams
  SET status = final_status,
      screening_notes = CASE
        WHEN invalid_count > 0 THEN 'Ada pemain yang belum lolos seluruh parameter skrining.'
        WHEN total_players < category_row.min_players THEN pg_catalog.format('Kuota kurang dari minimum %s pemain.', category_row.min_players)
        WHEN total_players > category_row.max_players THEN pg_catalog.format('Kuota melebihi maksimum %s pemain.', category_row.max_players)
        ELSE 'Seluruh pemain lolos skrining otomatis.'
      END,
      submitted_at = CASE WHEN final_status = 'SCREENING_PASSED'::public.event_team_status THEN pg_catalog.now() ELSE submitted_at END,
      updated_at = pg_catalog.now()
  WHERE id = p_team_id;

  RETURN pg_catalog.jsonb_build_object(
    'total_players', total_players,
    'eligible_count', eligible_count,
    'invalid_count', invalid_count,
    'team_status', final_status,
    'details', details
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_event_tournament_registration_context_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_event_registration_entities_rpc(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_event_registration_roster_rpc(uuid, uuid, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_tournament_entry_rpc(
  uuid, uuid, uuid, uuid, uuid, varchar, varchar, varchar, varchar, varchar, jsonb, jsonb, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.validate_team_roster_screening(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_event_tournament_registration_context_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_event_registration_entities_rpc(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_event_registration_roster_rpc(uuid, uuid, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_tournament_entry_rpc(
  uuid, uuid, uuid, uuid, uuid, varchar, varchar, varchar, varchar, varchar, jsonb, jsonb, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_team_roster_screening(uuid) TO authenticated;

COMMIT;