BEGIN;

CREATE TABLE IF NOT EXISTS public.player_identity_correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  entity_type text NOT NULL CHECK (entity_type IN ('club', 'school')),
  entity_id uuid NOT NULL,
  reason text NOT NULL,
  proposed_values jsonb NOT NULL DEFAULT '{}'::jsonb,
  supporting_documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_notes text,
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS player_identity_correction_requests_player_idx
  ON public.player_identity_correction_requests(player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS player_identity_correction_requests_status_idx
  ON public.player_identity_correction_requests(status, created_at DESC);

ALTER TABLE public.player_identity_correction_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Organization managers submit identity corrections" ON public.player_identity_correction_requests;
CREATE POLICY "Organization managers submit identity corrections"
ON public.player_identity_correction_requests FOR INSERT TO authenticated
WITH CHECK (
  requested_by = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.players player_row
    WHERE player_row.id = player_id
      AND player_row.is_verified
      AND (
        (entity_type = 'club' AND EXISTS (
          SELECT 1 FROM public.player_club_affiliations affiliation
          JOIN public.club_managers manager ON manager.club_id = affiliation.club_id
          WHERE affiliation.player_id = player_row.id
            AND affiliation.club_id = entity_id
            AND affiliation.is_active
            AND manager.user_id = auth.uid()
            AND manager.is_active
        ))
        OR (entity_type = 'school' AND EXISTS (
          SELECT 1 FROM public.school_managers manager
          WHERE manager.school_id = entity_id
            AND manager.user_id = auth.uid()
            AND manager.is_active
        ) AND EXISTS (
          SELECT 1 FROM public.player_academic_history history
          WHERE history.player_id = player_row.id
            AND history.school_id = entity_id
            AND history.is_current
            AND history.status = 'aktif'
        ))
      )
  )
);

DROP POLICY IF EXISTS "Organization managers read identity corrections" ON public.player_identity_correction_requests;
CREATE POLICY "Organization managers read identity corrections"
ON public.player_identity_correction_requests FOR SELECT TO authenticated
USING (
  requested_by = auth.uid()
  OR public.is_admin_provinsi(auth.uid())
);

DROP POLICY IF EXISTS "Provincial admins review identity corrections" ON public.player_identity_correction_requests;
CREATE POLICY "Provincial admins review identity corrections"
ON public.player_identity_correction_requests FOR UPDATE TO authenticated
USING (public.is_admin_provinsi(auth.uid()))
WITH CHECK (public.is_admin_provinsi(auth.uid()));

GRANT SELECT, INSERT, UPDATE ON public.player_identity_correction_requests TO authenticated;
REVOKE ALL ON public.player_identity_correction_requests FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.submit_player_identity_correction_rpc(
  p_player_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_reason text,
  p_proposed_values jsonb,
  p_supporting_documents jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_request_id uuid;
  v_allowed boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501'; END IF;
  IF pg_catalog.btrim(coalesce(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Reason is required' USING ERRCODE = '23514';
  END IF;
  IF p_entity_type NOT IN ('club', 'school') THEN
    RAISE EXCEPTION 'Invalid organization type' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = p_player_id AND is_verified) THEN
    RAISE EXCEPTION 'Identity corrections are only available for verified players' USING ERRCODE = '42501';
  END IF;

  IF p_entity_type = 'club' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.player_club_affiliations affiliation
      JOIN public.club_managers manager ON manager.club_id = affiliation.club_id
      WHERE affiliation.player_id = p_player_id
        AND affiliation.club_id = p_entity_id
        AND affiliation.is_active
        AND manager.user_id = v_actor
        AND manager.is_active
    ) INTO v_allowed;
  ELSE
    SELECT EXISTS (
      SELECT 1
      FROM public.player_academic_history history
      JOIN public.school_managers manager ON manager.school_id = history.school_id
      WHERE history.player_id = p_player_id
        AND history.school_id = p_entity_id
        AND history.is_current
        AND history.status = 'aktif'
        AND manager.user_id = v_actor
        AND manager.is_active
    ) INTO v_allowed;
  END IF;

  IF NOT v_allowed THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_identity_correction_requests
    WHERE player_id = p_player_id AND status = 'pending'
  ) THEN RAISE EXCEPTION 'A pending identity correction already exists' USING ERRCODE = '23505'; END IF;

  INSERT INTO public.player_identity_correction_requests (
    player_id, requested_by, entity_type, entity_id, reason, proposed_values, supporting_documents
  ) VALUES (
    p_player_id, v_actor, p_entity_type, p_entity_id, pg_catalog.btrim(p_reason),
    coalesce(p_proposed_values, '{}'::jsonb), coalesce(p_supporting_documents, '[]'::jsonb)
  ) RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_player_identity_correction_rpc(uuid,text,uuid,text,jsonb,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_player_identity_correction_rpc(uuid,text,uuid,text,jsonb,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_player_identity_correction_rpc(
  p_request_id uuid,
  p_status text,
  p_review_notes text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.player_identity_correction_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT public.is_admin_provinsi(v_actor) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid review status' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.player_identity_correction_requests
  WHERE id = p_request_id AND status = 'pending'
  FOR UPDATE;
  IF v_request.id IS NULL THEN RAISE EXCEPTION 'Correction request not found or already reviewed'; END IF;

  IF p_status = 'approved' THEN
    UPDATE public.players
    SET
      nik = COALESCE(NULLIF(v_request.proposed_values->>'nik', ''), nik),
      full_name = COALESCE(NULLIF(v_request.proposed_values->>'full_name', ''), full_name),
      birth_place = COALESCE(NULLIF(v_request.proposed_values->>'birth_place', ''), birth_place),
      date_of_birth = CASE
        WHEN NULLIF(v_request.proposed_values->>'date_of_birth', '') IS NULL THEN date_of_birth
        ELSE (v_request.proposed_values->>'date_of_birth')::date
      END,
      updated_at = pg_catalog.now()
    WHERE id = v_request.player_id;
  END IF;

  UPDATE public.player_identity_correction_requests
  SET status = p_status,
      review_notes = p_review_notes,
      reviewed_by = v_actor,
      reviewed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = p_request_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.review_player_identity_correction_rpc(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_player_identity_correction_rpc(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION player_private.enforce_player_identity_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := (SELECT auth.uid());
  is_province_admin boolean;
  is_region_admin boolean;
  is_active_uploader boolean;
  identity_changed boolean;
  review_state_changed boolean;
BEGIN
  IF actor_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501'; END IF;

  is_province_admin := public.is_admin_provinsi(actor_id);
  is_region_admin := public.has_role(actor_id, 'admin_kab_kota'::public.app_role)
    AND NEW.kabupaten_kota_id = public.get_user_kabupaten_kota(actor_id);
  is_active_uploader := public.has_role(actor_id, 'panitia'::public.app_role)
    OR (
      public.has_role(actor_id, 'manajer_klub'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.club_managers manager
        JOIN public.clubs club ON club.id = manager.club_id
        WHERE manager.user_id = actor_id
          AND manager.is_active
          AND (club.owner_user_id = actor_id OR manager.club_id = NEW.registered_club_id)
      )
    )
    OR (
      public.has_role(actor_id, 'official_sekolah'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.school_managers manager
        JOIN public.schools school ON school.id = manager.school_id
        WHERE manager.user_id = actor_id
          AND manager.is_active
          AND (school.owner_user_id = actor_id OR manager.school_id = NEW.registered_school_id)
      )
    );

  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS DISTINCT FROM actor_id OR NEW.verification_status <> 'pending'
      OR NEW.is_verified OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL
      OR NEW.identity_locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Player registration must start as pending and owned by the caller' USING ERRCODE = '42501';
    END IF;
    IF NOT is_active_uploader THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.player_id_number IS DISTINCT FROM OLD.player_id_number
    OR NEW.barcode_value IS DISTINCT FROM OLD.barcode_value
    OR NEW.registered_school_id IS DISTINCT FROM OLD.registered_school_id
    OR NEW.registered_club_id IS DISTINCT FROM OLD.registered_club_id THEN
    RAISE EXCEPTION 'Player ownership and registration identifiers are immutable' USING ERRCODE = '42501';
  END IF;

  identity_changed := NEW.nik IS DISTINCT FROM OLD.nik
    OR NEW.full_name IS DISTINCT FROM OLD.full_name
    OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
    OR NEW.birth_place IS DISTINCT FROM OLD.birth_place;

  IF (OLD.is_verified OR OLD.identity_locked_at IS NOT NULL)
    AND identity_changed AND NOT is_province_admin THEN
    RAISE EXCEPTION 'Verified player identity fields are locked' USING ERRCODE = '42501';
  END IF;

  review_state_changed := NEW.is_verified IS DISTINCT FROM OLD.is_verified
    OR NEW.verification_status IS DISTINCT FROM OLD.verification_status;

  IF NOT is_province_admin THEN
    IF is_region_admin THEN
      IF NEW.kabupaten_kota_id IS DISTINCT FROM OLD.kabupaten_kota_id
        OR NEW.nik IS DISTINCT FROM OLD.nik OR NEW.nisn IS DISTINCT FROM OLD.nisn
        OR NEW.full_name IS DISTINCT FROM OLD.full_name OR NEW.nickname IS DISTINCT FROM OLD.nickname
        OR NEW.gender IS DISTINCT FROM OLD.gender OR NEW.birth_place IS DISTINCT FROM OLD.birth_place
        OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth OR NEW.blood_type IS DISTINCT FROM OLD.blood_type
        OR NEW.height_cm IS DISTINCT FROM OLD.height_cm OR NEW.weight_kg IS DISTINCT FROM OLD.weight_kg
        OR NEW.dominant_foot IS DISTINCT FROM OLD.dominant_foot
        OR NEW.primary_position IS DISTINCT FROM OLD.primary_position OR NEW.photo_url IS DISTINCT FROM OLD.photo_url THEN
        RAISE EXCEPTION 'Regional administrators may only review player verification status' USING ERRCODE = '42501';
      END IF;
    ELSIF is_active_uploader THEN
      IF review_state_changed OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
        OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
        OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at
        OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
        RAISE EXCEPTION 'Organization managers cannot change player verification state' USING ERRCODE = '42501';
      END IF;
      -- Verified identity fields are blocked above; pending players may edit all identity fields.
    ELSE
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF review_state_changed THEN
    IF NOT (is_province_admin OR is_region_admin) THEN
      RAISE EXCEPTION 'Only regional or provincial administrators may review players' USING ERRCODE = '42501';
    END IF;
    IF NEW.verification_status = 'verified' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.player_verification_documents WHERE player_id = OLD.id
          AND document_type = 'akta_kelahiran'::public.player_document_type AND is_valid IS TRUE
      ) OR NOT EXISTS (
        SELECT 1 FROM public.player_verification_documents WHERE player_id = OLD.id
          AND document_type IN ('kartu_keluarga'::public.player_document_type, 'kia'::public.player_document_type)
          AND is_valid IS TRUE
      ) THEN RAISE EXCEPTION 'Required player documents are missing' USING ERRCODE = '23514'; END IF;
      NEW.is_verified := true;
      NEW.verified_by := actor_id;
      NEW.verified_at := pg_catalog.now();
      NEW.identity_locked_at := coalesce(OLD.identity_locked_at, pg_catalog.now());
      NEW.rejection_reason := NULL;
    ELSE
      NEW.is_verified := false;
      NEW.verified_by := actor_id;
      NEW.verified_at := pg_catalog.now();
      IF NEW.verification_status = 'rejected' AND pg_catalog.btrim(coalesce(NEW.rejection_reason, '')) = '' THEN
        RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSIF NEW.verified_by IS DISTINCT FROM OLD.verified_by
    OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
    OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at THEN
    IF NOT is_province_admin THEN RAISE EXCEPTION 'Verification audit fields are managed by the database' USING ERRCODE = '42501'; END IF;
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.get_my_organization_teams_rpc(text, uuid);
CREATE FUNCTION public.get_my_organization_teams_rpc(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE(
  team_id uuid,
  team_name text,
  event_id uuid,
  event_name text,
  event_status text,
  group_name text,
  category_id uuid,
  category_name text,
  category_type text,
  team_status text,
  registration_state text,
  is_approved boolean,
  screening_notes text,
  roster_count bigint,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    team.id,
    team.team_name::text,
    team.event_id,
    event.name::text,
    event.status::text,
    team.group_name::text,
    team.category_id,
    category.name::text,
    category.category_type::text,
    team.status::text,
    team.registration_state::text,
    (team.status = 'OFFICIALLY_APPROVED'),
    team.screening_notes,
    (SELECT count(*) FROM public.event_team_rosters roster WHERE roster.team_id = team.id),
    team.created_at
  FROM public.event_teams team
  JOIN public.events event ON event.id = team.event_id
  JOIN public.event_categories category ON category.id = team.category_id
  WHERE (
    p_entity_type = 'club'
    AND team.club_id = p_entity_id
    AND EXISTS (
      SELECT 1 FROM public.clubs club
      JOIN public.club_managers manager ON manager.club_id = club.id
      WHERE club.id = p_entity_id AND manager.user_id = auth.uid() AND manager.is_active
    )
  ) OR (
    p_entity_type = 'school'
    AND team.school_id = p_entity_id
    AND EXISTS (
      SELECT 1 FROM public.schools school
      JOIN public.school_managers manager ON manager.school_id = school.id
      WHERE school.id = p_entity_id AND manager.user_id = auth.uid() AND manager.is_active
    )
  )
  ORDER BY team.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_organization_teams_rpc(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_organization_teams_rpc(text, uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.get_organization_competitions_rpc(text, uuid);
CREATE FUNCTION public.get_organization_competitions_rpc(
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
  categories jsonb,
  is_registered boolean,
  registered_team_id uuid,
  registration_state text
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
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type NOT IN ('school', 'club') THEN RAISE EXCEPTION 'Invalid organization type'; END IF;

  IF p_entity_type = 'school' THEN
    SELECT school_row.kabupaten_kota_id, true INTO v_region_id, v_entity_found
    FROM public.schools school_row
    WHERE school_row.id = p_entity_id
      AND (school_row.owner_user_id = v_actor OR EXISTS (
        SELECT 1 FROM public.school_managers manager_row
        WHERE manager_row.school_id = school_row.id AND manager_row.user_id = v_actor AND manager_row.is_active
      ) OR public.is_admin_provinsi(v_actor));
  ELSE
    SELECT club_row.kabupaten_kota_id, true INTO v_region_id, v_entity_found
    FROM public.clubs club_row
    WHERE club_row.id = p_entity_id
      AND (club_row.owner_user_id = v_actor OR EXISTS (
        SELECT 1 FROM public.club_managers manager_row
        WHERE manager_row.club_id = club_row.id AND manager_row.user_id = v_actor AND manager_row.is_active
      ) OR public.is_admin_provinsi(v_actor));
  END IF;

  IF NOT v_entity_found THEN RAISE EXCEPTION 'Organization not found or caller is not authorized'; END IF;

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
    (SELECT named_region.name::text FROM public.kabupaten_kota named_region WHERE named_region.id = v_region_id),
    CASE
      WHEN v_region_id IS NULL THEN 'UNKNOWN'
      WHEN event_row.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id THEN 'NOT_ELIGIBLE'
      WHEN event_row.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope AND event_row.allowed_regency_ids IS NOT NULL AND NOT (v_region_id = ANY(event_row.allowed_regency_ids)) THEN 'NOT_ELIGIBLE'
      ELSE 'ELIGIBLE'
    END::text,
    CASE
      WHEN v_region_id IS NULL THEN 'Wilayah organisasi belum diketahui.'
      WHEN event_row.tournament_scope = 'LOKAL_KABUPATEN'::public.tournament_scope AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id THEN 'Kompetisi terbatas pada tim lokal kabupaten tuan rumah.'
      WHEN event_row.tournament_scope = 'LINTAS_WILAYAH'::public.tournament_scope AND event_row.allowed_regency_ids IS NOT NULL AND NOT (v_region_id = ANY(event_row.allowed_regency_ids)) THEN 'Wilayah organisasi tidak termasuk daftar wilayah yang diizinkan.'
      ELSE 'Memenuhi aturan wilayah kompetisi.'
    END::text,
    (p_entity_type = 'school' AND event_row.tournament_scope IN ('LINTAS_WILAYAH'::public.tournament_scope, 'PROVINSI'::public.tournament_scope) AND v_region_id IS DISTINCT FROM event_row.kabupaten_kota_id),
    COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', category_row.id, 'name', category_row.name, 'category_type', category_row.category_type,
        'gender', category_row.gender, 'min_birth_date', category_row.min_birth_date,
        'max_birth_date', category_row.max_birth_date, 'min_players', category_row.min_players,
        'max_players', category_row.max_players, 'max_officials', category_row.max_officials,
        'max_teams', category_row.max_teams, 'registration_deadline', category_row.registration_deadline,
        'registration_fee', category_row.registration_fee, 'is_active', category_row.is_active,
        'is_registration_open', category_row.is_active AND (category_row.registration_deadline IS NULL OR category_row.registration_deadline >= pg_catalog.now())
      ) ORDER BY category_row.name)
      FROM public.event_categories category_row
      WHERE category_row.event_id = event_row.id AND category_row.is_active
    ), '[]'::jsonb),
    false,
    NULL::uuid,
    NULL::text
  FROM public.events event_row
  LEFT JOIN public.kabupaten_kota region_row ON region_row.id = event_row.kabupaten_kota_id
  WHERE event_row.status = 'DISETUJUI'
    AND event_row.deleted_at IS NULL
    AND event_row.created_by IS DISTINCT FROM v_actor
    AND NOT EXISTS (
      SELECT 1 FROM public.event_teams team_row
      WHERE team_row.event_id = event_row.id
        AND ((p_entity_type = 'club' AND team_row.club_id = p_entity_id)
          OR (p_entity_type = 'school' AND team_row.school_id = p_entity_id))
    )
  ORDER BY COALESCE(event_row.start_date, event_row.date), event_row.name;
END;
$$;

REVOKE ALL ON FUNCTION public.get_organization_competitions_rpc(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_organization_competitions_rpc(text, uuid) TO authenticated;

COMMIT;
