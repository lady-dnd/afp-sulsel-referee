-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0039 and 0041; adds cross-region tournament scope and registration controls.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.event_categories') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required tournament, region, school, club, or authorization objects are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('events', 'id'), ('events', 'status'), ('events', 'kabupaten_kota_id'),
      ('event_teams', 'id'), ('event_teams', 'event_id'), ('event_teams', 'category_id'),
      ('event_teams', 'school_id'), ('event_teams', 'club_id'), ('event_teams', 'afk_regency_id'),
      ('schools', 'id'), ('schools', 'kabupaten_kota_id'),
      ('clubs', 'id'), ('clubs', 'kabupaten_kota_id'),
      ('kabupaten_kota', 'id'), ('kabupaten_kota', 'name')
    ) AS required(table_name, column_name)
    WHERE to_regclass('public.' || required.table_name) IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_attribute
        WHERE attrelid = to_regclass('public.' || required.table_name)
          AND attname = required.column_name
          AND NOT attisdropped
      )
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required tournament or region columns are missing';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_type WHERE typname = 'tournament_scope') THEN
    CREATE TYPE public.tournament_scope AS ENUM (
      'LOKAL_KABUPATEN',
      'LINTAS_WILAYAH',
      'PROVINSI',
      'NASIONAL_OPEN'
    );
  END IF;
END $$;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS tournament_scope public.tournament_scope
    DEFAULT 'LOKAL_KABUPATEN'::public.tournament_scope NOT NULL,
  ADD COLUMN IF NOT EXISTS allowed_regency_ids uuid[] DEFAULT NULL;

ALTER TABLE public.event_teams
  ADD COLUMN IF NOT EXISTS origin_regency_id uuid REFERENCES public.kabupaten_kota(id) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS cross_region_permit_url text DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_event_teams_origin_regency
  ON public.event_teams(origin_regency_id);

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
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_category public.event_categories%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_team_id uuid;
  v_origin_regency_id uuid;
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
    SELECT kabupaten_kota_id INTO v_origin_regency_id FROM public.schools WHERE id = p_school_id;
  ELSIF p_club_id IS NOT NULL THEN
    SELECT kabupaten_kota_id INTO v_origin_regency_id FROM public.clubs WHERE id = p_club_id;
  ELSE
    v_origin_regency_id := p_afk_regency_id;
  END IF;

  IF v_event.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
    AND v_origin_regency_id IS DISTINCT FROM v_event.kabupaten_kota_id THEN
    RAISE EXCEPTION 'Turnamen berstatus Lokal Kabupaten (%): Tim dari luar kabupaten tidak diperkenankan mendaftar',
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
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_roster) AS entry(value)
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
    origin_regency_id, cross_region_permit_url,
    team_name, manager_user_id, manager_name, manager_phone,
    official_color_primary, official_color_secondary, status
  ) VALUES (
    p_event_id, p_category_id, p_school_id, p_club_id, p_afk_regency_id,
    v_origin_regency_id, nullif(pg_catalog.btrim(p_cross_region_permit_url), ''),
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
  uuid, uuid, uuid, uuid, uuid, varchar, varchar, varchar, varchar, varchar, jsonb, jsonb, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_tournament_entry_rpc(
  uuid, uuid, uuid, uuid, uuid, varchar, varchar, varchar, varchar, varchar, jsonb, jsonb, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_cross_region_event_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'DISETUJUI'::text
    AND OLD.status IS DISTINCT FROM NEW.status
    AND NEW.tournament_scope IN (
      'LINTAS_WILAYAH'::public.tournament_scope,
      'PROVINSI'::public.tournament_scope,
      'NASIONAL_OPEN'::public.tournament_scope
    )
    AND NOT public.is_admin_provinsi((SELECT auth.uid())) THEN
    RAISE EXCEPTION 'Pengesahan turnamen lintas wilayah hanya sah dilakukan oleh admin provinsi';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_cross_region_event_approval() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_cross_region_event_approval() TO authenticated;

DROP TRIGGER IF EXISTS enforce_cross_region_event_approval ON public.events;
CREATE TRIGGER enforce_cross_region_event_approval
BEFORE UPDATE OF status ON public.events
FOR EACH ROW EXECUTE FUNCTION public.enforce_cross_region_event_approval();

COMMIT;
