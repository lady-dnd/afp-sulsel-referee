BEGIN;

CREATE OR REPLACE FUNCTION public.get_organization_competitions_rpc(
  p_entity_type text,
  p_entity_id uuid DEFAULT NULL
)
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
  v_actor uuid := auth.uid();
  v_region_id uuid;
  v_entity_found boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'Invalid organization type';
  END IF;

  IF p_entity_type = 'school' THEN
    IF NOT public.has_role(v_actor, 'official_sekolah'::public.app_role)
      AND NOT public.is_admin_provinsi(v_actor) THEN
      RAISE EXCEPTION 'Official school role required';
    END IF;
    SELECT school_row.kabupaten_kota_id, true
      INTO v_region_id, v_entity_found
    FROM public.schools school_row
    WHERE school_row.id = p_entity_id
      AND (
        school_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.school_managers manager_row
          WHERE manager_row.school_id = school_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
        OR public.is_admin_provinsi(v_actor)
      );
  ELSE
    IF NOT public.has_role(v_actor, 'manajer_klub'::public.app_role)
      AND NOT public.is_admin_provinsi(v_actor) THEN
      RAISE EXCEPTION 'Club manager role required';
    END IF;
    SELECT club_row.kabupaten_kota_id, true
      INTO v_region_id, v_entity_found
    FROM public.clubs club_row
    WHERE club_row.id = p_entity_id
      AND (
        club_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.club_managers manager_row
          WHERE manager_row.club_id = club_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
        OR public.is_admin_provinsi(v_actor)
      );
  END IF;

  IF NOT v_entity_found THEN
    RAISE EXCEPTION 'Organization not found or caller is not authorized';
  END IF;

  RETURN QUERY
  WITH safe_events AS (
    SELECT
      event_row.*,
      region_row.name::text AS region_name
    FROM public.events event_row
    LEFT JOIN public.kabupaten_kota region_row
      ON region_row.id = event_row.kabupaten_kota_id
    WHERE event_row.status = 'DISETUJUI'
      AND event_row.deleted_at IS NULL
  )
  SELECT
    event_row.id,
    event_row.name::text,
    event_row.date,
    event_row.start_date,
    event_row.end_date,
    event_row.location,
    event_row.category,
    event_row.status::text,
    event_row.kabupaten_kota_id,
    event_row.region_name,
    event_row.tournament_scope::text,
    event_row.allowed_regency_ids,
    v_region_id,
    (SELECT region_row.name::text FROM public.kabupaten_kota region_row WHERE region_row.id = v_region_id),
    CASE
      WHEN v_region_id IS NULL THEN 'UNKNOWN'
      WHEN event_row.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
        AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id THEN 'NOT_ELIGIBLE'
      WHEN event_row.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope
        AND event_row.allowed_regency_ids IS NOT NULL
        AND NOT (v_region_id = ANY(event_row.allowed_regency_ids)) THEN 'NOT_ELIGIBLE'
      ELSE 'ELIGIBLE'
    END::text,
    CASE
      WHEN v_region_id IS NULL THEN 'Wilayah organisasi belum diketahui. Lengkapi profil organisasi sebelum menilai kelayakan.'
      WHEN event_row.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
        AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id THEN 'Kompetisi ini terbatas pada tim lokal kabupaten tuan rumah.'
      WHEN event_row.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope
        AND event_row.allowed_regency_ids IS NOT NULL
        AND NOT (v_region_id = ANY(event_row.allowed_regency_ids)) THEN 'Wilayah organisasi tidak termasuk daftar wilayah yang diizinkan.'
      ELSE 'Memenuhi aturan wilayah kontrak turnamen.'
    END::text,
    (
      p_entity_type = 'school'
      AND event_row.tournament_scope IN ('LINTAS_WILAYAH'::public.tournament_scope, 'PROVINSI'::public.tournament_scope)
      AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id
    ),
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
      FROM public.event_categories category_row
      WHERE category_row.event_id = event_row.id
        AND category_row.is_active
    ), '[]'::jsonb)
  FROM safe_events event_row
  ORDER BY COALESCE(event_row.start_date, event_row.date), event_row.name;
END;
$$;

REVOKE ALL ON FUNCTION public.get_organization_competitions_rpc(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_organization_competitions_rpc(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_organization_competition_detail_rpc(p_event_id uuid)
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
  v_actor uuid := auth.uid();
  v_entity_type text;
  v_entity_id uuid;
  v_region_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'Event id is required';
  END IF;

  SELECT 'school', school_row.id, school_row.kabupaten_kota_id
    INTO v_entity_type, v_entity_id, v_region_id
  FROM public.schools school_row
  WHERE (
      school_row.owner_user_id = v_actor
      OR EXISTS (
        SELECT 1 FROM public.school_managers manager_row
        WHERE manager_row.school_id = school_row.id
          AND manager_row.user_id = v_actor
          AND manager_row.is_active
      )
      OR public.is_admin_provinsi(v_actor)
    )
  LIMIT 1;

  IF v_entity_id IS NULL THEN
    SELECT 'club', club_row.id, club_row.kabupaten_kota_id
      INTO v_entity_type, v_entity_id, v_region_id
    FROM public.clubs club_row
    WHERE (
        club_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.club_managers manager_row
          WHERE manager_row.club_id = club_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
        OR public.is_admin_provinsi(v_actor)
      )
    LIMIT 1;
  END IF;

  IF v_entity_id IS NULL THEN
    RAISE EXCEPTION 'Organization not found or caller is not authorized';
  END IF;

  RETURN QUERY
  SELECT
    event_row.id,
    event_row.name::text,
    event_row.date,
    event_row.start_date,
    event_row.end_date,
    event_row.location,
    event_row.category,
    event_row.status::text,
    event_row.kabupaten_kota_id,
    region_row.name::text,
    event_row.tournament_scope::text,
    event_row.allowed_regency_ids,
    v_region_id,
    (SELECT organization_region.name::text FROM public.kabupaten_kota organization_region WHERE organization_region.id = v_region_id),
    CASE
      WHEN v_region_id IS NULL THEN 'UNKNOWN'
      WHEN event_row.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
        AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id THEN 'NOT_ELIGIBLE'
      WHEN event_row.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope
        AND event_row.allowed_regency_ids IS NOT NULL
        AND NOT (v_region_id = ANY(event_row.allowed_regency_ids)) THEN 'NOT_ELIGIBLE'
      ELSE 'ELIGIBLE'
    END::text,
    CASE
      WHEN v_region_id IS NULL THEN 'Wilayah organisasi belum diketahui. Lengkapi profil organisasi sebelum menilai kelayakan.'
      WHEN event_row.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope
        AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id THEN 'Kompetisi ini terbatas pada tim lokal kabupaten tuan rumah.'
      WHEN event_row.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope
        AND event_row.allowed_regency_ids IS NOT NULL
        AND NOT (v_region_id = ANY(event_row.allowed_regency_ids)) THEN 'Wilayah organisasi tidak termasuk daftar wilayah yang diizinkan.'
      ELSE 'Memenuhi aturan wilayah kontrak turnamen.'
    END::text,
    (
      v_entity_type = 'school'
      AND event_row.tournament_scope IN ('LINTAS_WILAYAH'::public.tournament_scope, 'PROVINSI'::public.tournament_scope)
      AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id
    ),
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
      FROM public.event_categories category_row
      WHERE category_row.event_id = event_row.id
        AND category_row.is_active
    ), '[]'::jsonb)
  FROM public.events event_row
  LEFT JOIN public.kabupaten_kota region_row
    ON region_row.id = event_row.kabupaten_kota_id
  WHERE event_row.id = p_event_id
    AND event_row.status IN ('DISETUJUI', 'SELESAI')
    AND event_row.deleted_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.get_organization_competition_detail_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_organization_competition_detail_rpc(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_unapproved_tournament_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_status text;
BEGIN
  SELECT event_row.status::text
  INTO v_event_status
  FROM public.events event_row
  WHERE event_row.id = NEW.event_id;

  IF v_event_status IS DISTINCT FROM 'DISETUJUI' THEN
    RAISE EXCEPTION 'Tournament registration is only allowed while the event is approved';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_unapproved_tournament_entry ON public.event_teams;
CREATE TRIGGER prevent_unapproved_tournament_entry
BEFORE INSERT ON public.event_teams
FOR EACH ROW
EXECUTE FUNCTION public.prevent_unapproved_tournament_entry();

REVOKE ALL ON FUNCTION public.prevent_unapproved_tournament_entry() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prevent_unapproved_tournament_entry() TO authenticated;

COMMIT;
