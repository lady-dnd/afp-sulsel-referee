BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.players') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.player_academic_history') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: player registration or authorization dependencies are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.players
    WHERE nisn IS NOT NULL
    GROUP BY btrim(nisn)
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Preflight failed: duplicate NISN values exist; reconcile before enforcing uniqueness';
  END IF;
END;
$preflight$;

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS registered_school_id uuid REFERENCES public.schools(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS registered_club_id uuid REFERENCES public.clubs(id) ON DELETE RESTRICT;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.players'::regclass
      AND conname = 'players_single_registration_organization'
  ) THEN
    ALTER TABLE public.players
      ADD CONSTRAINT players_single_registration_organization
      CHECK (pg_catalog.num_nonnulls(registered_school_id, registered_club_id) <= 1);
  END IF;
END;
$constraint$;

CREATE INDEX IF NOT EXISTS idx_players_registered_school
  ON public.players (registered_school_id)
  WHERE registered_school_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_players_registered_club
  ON public.players (registered_club_id)
  WHERE registered_club_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_players_nisn_unique_nonnull
  ON public.players (nisn)
  WHERE nisn IS NOT NULL;

CREATE OR REPLACE FUNCTION player_private.is_player_organization_manager(
  p_player_id uuid,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_actor_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.players AS player_row
      WHERE player_row.id = p_player_id
        AND (
          (
            player_row.registered_school_id IS NOT NULL
            AND public.has_role(p_actor_id, 'official_sekolah'::public.app_role)
            AND EXISTS (
              SELECT 1 FROM public.schools AS school_row
              WHERE school_row.id = player_row.registered_school_id
                AND (
                  school_row.owner_user_id = p_actor_id
                  OR EXISTS (
                    SELECT 1 FROM public.school_managers AS manager_row
                    WHERE manager_row.school_id = school_row.id
                      AND manager_row.user_id = p_actor_id
                      AND manager_row.is_active
                  )
                )
            )
          )
          OR (
            player_row.registered_club_id IS NOT NULL
            AND public.has_role(p_actor_id, 'manajer_klub'::public.app_role)
            AND EXISTS (
              SELECT 1 FROM public.clubs AS club_row
              WHERE club_row.id = player_row.registered_club_id
                AND (
                  club_row.owner_user_id = p_actor_id
                  OR EXISTS (
                    SELECT 1 FROM public.club_managers AS manager_row
                    WHERE manager_row.club_id = club_row.id
                      AND manager_row.user_id = p_actor_id
                      AND manager_row.is_active
                  )
                )
            )
          )
          OR EXISTS (
            SELECT 1
            FROM public.player_academic_history AS history_row
            JOIN public.school_managers AS manager_row
              ON manager_row.school_id = history_row.school_id
            WHERE history_row.player_id = player_row.id
              AND history_row.is_current
              AND history_row.status = 'aktif'
              AND manager_row.user_id = p_actor_id
              AND manager_row.is_active
              AND public.has_role(p_actor_id, 'official_sekolah'::public.app_role)
          )
          OR EXISTS (
            SELECT 1
            FROM public.player_club_affiliations AS affiliation_row
            JOIN public.club_managers AS manager_row
              ON manager_row.club_id = affiliation_row.club_id
            WHERE affiliation_row.player_id = player_row.id
              AND affiliation_row.is_active
              AND manager_row.user_id = p_actor_id
              AND manager_row.is_active
              AND public.has_role(p_actor_id, 'manajer_klub'::public.app_role)
          )
          OR (
            player_row.registered_school_id IS NULL
            AND player_row.registered_club_id IS NULL
            AND player_row.created_by = p_actor_id
            AND (
              public.has_role(p_actor_id, 'official_sekolah'::public.app_role)
              OR public.has_role(p_actor_id, 'manajer_klub'::public.app_role)
            )
          )
        )
    );
$$;

REVOKE ALL ON FUNCTION player_private.is_player_organization_manager(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION player_private.can_access_player(
  p_player_id uuid,
  p_include_uploader boolean DEFAULT true
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.players AS player_row
      WHERE player_row.id = p_player_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND player_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
          OR (
            p_include_uploader
            AND player_private.is_player_organization_manager(player_row.id, (SELECT auth.uid()))
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION player_private.can_edit_player(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.players AS player_row
      WHERE player_row.id = p_player_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND player_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
          OR (
            NOT public.is_admin_provinsi((SELECT auth.uid()))
            AND NOT public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND NOT public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND player_row.is_verified = false
            AND player_row.identity_locked_at IS NULL
            AND (
              player_row.created_by = (SELECT auth.uid())
              OR player_private.is_player_organization_manager(player_row.id, (SELECT auth.uid()))
            )
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION player_private.can_manage_player_submission(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND NOT public.is_admin_provinsi((SELECT auth.uid()))
    AND NOT public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND NOT public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.players AS player_row
      WHERE player_row.id = p_player_id
        AND player_row.is_verified = false
        AND player_row.identity_locked_at IS NULL
        AND player_private.is_player_organization_manager(player_row.id, (SELECT auth.uid()))
    );
$$;

REVOKE ALL ON FUNCTION player_private.can_access_player(uuid, boolean)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_private.can_edit_player(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_private.can_manage_player_submission(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION player_private.can_access_player(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION player_private.can_edit_player(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION player_private.can_manage_player_submission(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.register_player_for_organization_rpc(
  p_entity_type text,
  p_entity_id uuid,
  p_nik text,
  p_nisn text,
  p_full_name text,
  p_nickname text,
  p_gender text,
  p_birth_place text,
  p_date_of_birth date,
  p_blood_type text,
  p_height_cm integer,
  p_weight_kg integer,
  p_dominant_foot text,
  p_primary_position text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_region_id uuid;
  v_player_id uuid;
  v_nik text := pg_catalog.btrim(coalesce(p_nik, ''));
  v_nisn text := nullif(pg_catalog.btrim(coalesce(p_nisn, '')), '');
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF public.is_admin_provinsi(v_actor)
    OR public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
    OR public.has_role(v_actor, 'panitia'::public.app_role) THEN
    RAISE EXCEPTION 'Association administrators and panitia cannot register players';
  END IF;
  IF p_entity_id IS NULL OR p_entity_type IS NULL OR p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'A managed school or club is required';
  END IF;

  IF p_entity_type = 'school' THEN
    IF NOT public.has_role(v_actor, 'official_sekolah'::public.app_role) THEN
      RAISE EXCEPTION 'Only school officials may register school players';
    END IF;
    SELECT school_row.kabupaten_kota_id INTO v_region_id
    FROM public.schools AS school_row
    WHERE school_row.id = p_entity_id
      AND (
        school_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.school_managers AS manager_row
          WHERE manager_row.school_id = school_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
      );
  ELSE
    IF NOT public.has_role(v_actor, 'manajer_klub'::public.app_role) THEN
      RAISE EXCEPTION 'Only club managers may register club players';
    END IF;
    SELECT club_row.kabupaten_kota_id INTO v_region_id
    FROM public.clubs AS club_row
    WHERE club_row.id = p_entity_id
      AND (
        club_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.club_managers AS manager_row
          WHERE manager_row.club_id = club_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
      );
  END IF;

  IF v_region_id IS NULL THEN
    RAISE EXCEPTION 'The caller is not an active manager of this organization';
  END IF;
  IF v_nik !~ '^[0-9]{16}$' THEN RAISE EXCEPTION 'NIK must contain exactly 16 digits'; END IF;
  IF v_nisn IS NOT NULL AND v_nisn !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'NISN must contain exactly 10 digits';
  END IF;
  IF length(pg_catalog.btrim(coalesce(p_full_name, ''))) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'Player name is invalid';
  END IF;
  IF EXISTS (SELECT 1 FROM public.players AS player_row WHERE player_row.nik = v_nik)
    OR (v_nisn IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.players AS player_row WHERE player_row.nisn = v_nisn
    )) THEN
    RAISE EXCEPTION 'PLAYER_ALREADY_REGISTERED: use the existing player registration';
  END IF;

  INSERT INTO public.players (
    nik, nisn, full_name, nickname, gender, birth_place, date_of_birth,
    blood_type, height_cm, weight_kg, dominant_foot, primary_position,
    kabupaten_kota_id, created_by, registered_school_id, registered_club_id
  ) VALUES (
    v_nik, v_nisn, pg_catalog.btrim(p_full_name), nullif(pg_catalog.btrim(coalesce(p_nickname, '')), ''),
    p_gender, pg_catalog.btrim(p_birth_place), p_date_of_birth,
    nullif(pg_catalog.btrim(coalesce(p_blood_type, '')), ''), p_height_cm, p_weight_kg,
    nullif(pg_catalog.btrim(coalesce(p_dominant_foot, '')), ''),
    nullif(pg_catalog.btrim(coalesce(p_primary_position, '')), ''),
    v_region_id, v_actor,
    CASE WHEN p_entity_type = 'school' THEN p_entity_id ELSE NULL END,
    CASE WHEN p_entity_type = 'club' THEN p_entity_id ELSE NULL END
  ) RETURNING id INTO v_player_id;

  RETURN v_player_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_player_for_organization_rpc(
  text, uuid, text, text, text, text, text, text, date, text, integer, integer, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_player_for_organization_rpc(
  text, uuid, text, text, text, text, text, text, date, text, integer, integer, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION player_private.enforce_player_registration_source()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_is_manager boolean := false;
  v_region_id uuid;
BEGIN
  IF v_actor IS NULL
    OR NEW.created_by IS DISTINCT FROM v_actor
    OR NEW.verification_status <> 'pending'
    OR NEW.is_verified
    OR NEW.verified_by IS NOT NULL
    OR NEW.verified_at IS NOT NULL
    OR NEW.identity_locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Player registration must start as a pending record owned by an organization manager'
      USING ERRCODE = '42501';
  END IF;
  IF public.is_admin_provinsi(v_actor)
    OR public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
    OR public.has_role(v_actor, 'panitia'::public.app_role) THEN
    RAISE EXCEPTION 'Association administrators and panitia cannot register players'
      USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.num_nonnulls(NEW.registered_school_id, NEW.registered_club_id) <> 1 THEN
    RAISE EXCEPTION 'Player registration must identify exactly one school or club'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.registered_school_id IS NOT NULL THEN
    SELECT school_row.kabupaten_kota_id INTO v_region_id
    FROM public.schools AS school_row
    WHERE school_row.id = NEW.registered_school_id
      AND (
        school_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.school_managers AS manager_row
          WHERE manager_row.school_id = school_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
      )
      AND public.has_role(v_actor, 'official_sekolah'::public.app_role);
  ELSE
    SELECT club_row.kabupaten_kota_id INTO v_region_id
    FROM public.clubs AS club_row
    WHERE club_row.id = NEW.registered_club_id
      AND (
        club_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.club_managers AS manager_row
          WHERE manager_row.club_id = club_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
      )
      AND public.has_role(v_actor, 'manajer_klub'::public.app_role);
  END IF;

  IF v_region_id IS NULL OR NEW.kabupaten_kota_id IS DISTINCT FROM v_region_id THEN
    RAISE EXCEPTION 'Player region must match the manager-owned organization'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION player_private.enforce_player_registration_source()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_player_registration_source ON public.players;
CREATE TRIGGER enforce_player_registration_source
BEFORE INSERT ON public.players
FOR EACH ROW EXECUTE FUNCTION player_private.enforce_player_registration_source();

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
  is_uploader boolean;
  identity_changed boolean;
  review_state_changed boolean;
BEGIN
  IF actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  is_province_admin := public.is_admin_provinsi(actor_id);
  is_region_admin := public.has_role(actor_id, 'admin_kab_kota'::public.app_role)
    AND NEW.kabupaten_kota_id = public.get_user_kabupaten_kota(actor_id);
  is_uploader := public.has_role(actor_id, 'panitia'::public.app_role)
    OR (
      public.has_role(actor_id, 'manajer_klub'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.clubs AS club_row
        WHERE club_row.kabupaten_kota_id = NEW.kabupaten_kota_id
          AND (
            club_row.owner_user_id = actor_id
            OR EXISTS (
              SELECT 1 FROM public.club_managers AS manager_row
              WHERE manager_row.club_id = club_row.id
                AND manager_row.user_id = actor_id
                AND manager_row.is_active
            )
          )
      )
    )
    OR (
      public.has_role(actor_id, 'official_sekolah'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.schools AS school_row
        WHERE school_row.kabupaten_kota_id = NEW.kabupaten_kota_id
          AND (
            school_row.owner_user_id = actor_id
            OR EXISTS (
              SELECT 1 FROM public.school_managers AS manager_row
              WHERE manager_row.school_id = school_row.id
                AND manager_row.user_id = actor_id
                AND manager_row.is_active
            )
          )
      )
    );

  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS DISTINCT FROM actor_id
      OR NEW.verification_status <> 'pending'
      OR NEW.is_verified
      OR NEW.verified_by IS NOT NULL
      OR NEW.verified_at IS NOT NULL
      OR NEW.identity_locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Player registration must start as a pending, unverified record owned by the caller' USING ERRCODE = '42501';
    END IF;
    IF NOT is_uploader THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501'; END IF;
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.player_id_number IS DISTINCT FROM OLD.player_id_number
    OR NEW.barcode_value IS DISTINCT FROM OLD.barcode_value
    OR NEW.registered_school_id IS DISTINCT FROM OLD.registered_school_id
    OR NEW.registered_club_id IS DISTINCT FROM OLD.registered_club_id THEN
    RAISE EXCEPTION 'Player ownership and registration identifiers are immutable' USING ERRCODE = '42501';
  END IF;

  identity_changed := NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
    OR NEW.nik IS DISTINCT FROM OLD.nik
    OR NEW.full_name IS DISTINCT FROM OLD.full_name;
  IF (OLD.is_verified OR OLD.identity_locked_at IS NOT NULL) AND identity_changed AND NOT is_province_admin THEN
    RAISE EXCEPTION 'ERROR: Identitas pemain yang telah terverifikasi keabsahannya terkunci permanen untuk mencegah manipulasi usia.' USING ERRCODE = '42501';
  END IF;

  review_state_changed := NEW.is_verified IS DISTINCT FROM OLD.is_verified
    OR NEW.verification_status IS DISTINCT FROM OLD.verification_status;

  IF NOT is_province_admin THEN
    IF is_region_admin THEN
      IF NEW.kabupaten_kota_id IS DISTINCT FROM OLD.kabupaten_kota_id
        OR NEW.nik IS DISTINCT FROM OLD.nik
        OR NEW.nisn IS DISTINCT FROM OLD.nisn
        OR NEW.full_name IS DISTINCT FROM OLD.full_name
        OR NEW.nickname IS DISTINCT FROM OLD.nickname
        OR NEW.gender IS DISTINCT FROM OLD.gender
        OR NEW.birth_place IS DISTINCT FROM OLD.birth_place
        OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
        OR NEW.blood_type IS DISTINCT FROM OLD.blood_type
        OR NEW.height_cm IS DISTINCT FROM OLD.height_cm
        OR NEW.weight_kg IS DISTINCT FROM OLD.weight_kg
        OR NEW.dominant_foot IS DISTINCT FROM OLD.dominant_foot
        OR NEW.primary_position IS DISTINCT FROM OLD.primary_position
        OR NEW.photo_url IS DISTINCT FROM OLD.photo_url THEN
        RAISE EXCEPTION 'Regional administrators may only review player verification status' USING ERRCODE = '42501';
      END IF;
    ELSIF is_uploader AND OLD.created_by = actor_id THEN
      IF review_state_changed
        OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
        OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
        OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at
        OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
        OR OLD.is_verified
        OR OLD.identity_locked_at IS NOT NULL THEN
        RAISE EXCEPTION 'Uploaders cannot change verification state or edit a verified player' USING ERRCODE = '42501';
      END IF;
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
        SELECT 1 FROM public.player_verification_documents AS document_row
        WHERE document_row.player_id = OLD.id
          AND document_row.document_type = 'akta_kelahiran'::public.player_document_type
          AND document_row.is_valid IS TRUE
      ) OR NOT EXISTS (
        SELECT 1 FROM public.player_verification_documents AS document_row
        WHERE document_row.player_id = OLD.id
          AND document_row.document_type IN (
            'kartu_keluarga'::public.player_document_type,
            'kia'::public.player_document_type
          )
          AND document_row.is_valid IS TRUE
      ) THEN
        RAISE EXCEPTION 'Birth certificate and family card or child identity card must be verified before player approval' USING ERRCODE = '23514';
      END IF;
      NEW.is_verified := true;
      NEW.verified_by := actor_id;
      NEW.verified_at := pg_catalog.now();
      NEW.identity_locked_at := coalesce(OLD.identity_locked_at, pg_catalog.now());
      NEW.rejection_reason := NULL;
    ELSE
      NEW.is_verified := false;
      NEW.verified_by := actor_id;
      NEW.verified_at := pg_catalog.now();
      IF NEW.verification_status = 'rejected'
        AND length(pg_catalog.btrim(coalesce(NEW.rejection_reason, ''))) = 0 THEN
        RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSIF NEW.verified_by IS DISTINCT FROM OLD.verified_by
    OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
    OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at THEN
    IF NOT is_province_admin THEN
      RAISE EXCEPTION 'Verification audit fields are managed by the database' USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION player_private.enforce_player_identity_rules()
  FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Authorized uploaders create pending players" ON public.players;
DROP POLICY IF EXISTS "Organization managers create pending players" ON public.players;
REVOKE INSERT ON TABLE public.players FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Authorized users remove unverified registrations" ON public.players;
DROP POLICY IF EXISTS "Organization managers remove own unverified registrations" ON public.players;
CREATE POLICY "Organization managers remove own unverified registrations"
ON public.players FOR DELETE TO authenticated
USING (player_private.can_manage_player_submission(id));

DROP POLICY IF EXISTS "Authorized users add academic history" ON public.player_academic_history;
DROP POLICY IF EXISTS "Authorized users update academic history" ON public.player_academic_history;
DROP POLICY IF EXISTS "Authorized users remove academic history" ON public.player_academic_history;
CREATE POLICY "Organization managers add academic history"
ON public.player_academic_history FOR INSERT TO authenticated
WITH CHECK (player_private.can_manage_player_submission(player_id));
CREATE POLICY "Organization managers update academic history"
ON public.player_academic_history FOR UPDATE TO authenticated
USING (player_private.can_manage_player_submission(player_id))
WITH CHECK (player_private.can_manage_player_submission(player_id));
CREATE POLICY "Organization managers remove academic history"
ON public.player_academic_history FOR DELETE TO authenticated
USING (player_private.can_manage_player_submission(player_id));

DROP POLICY IF EXISTS "Authorized users upload pending player documents" ON public.player_verification_documents;
DROP POLICY IF EXISTS "Organization managers upload pending player documents" ON public.player_verification_documents;
CREATE POLICY "Organization managers upload pending player documents"
ON public.player_verification_documents FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = (SELECT auth.uid())
  AND player_private.can_manage_player_submission(player_id)
);

DROP POLICY IF EXISTS "Authorized uploaders add player verification files" ON storage.objects;
DROP POLICY IF EXISTS "Organization managers add player verification files" ON storage.objects;
CREATE POLICY "Organization managers add player verification files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'player-verification'
  AND EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id::text = (storage.foldername(name))[1]
      AND player_private.can_manage_player_submission(player_row.id)
  )
);

DROP POLICY IF EXISTS "Authorized users remove pending player verification files" ON storage.objects;
DROP POLICY IF EXISTS "Organization managers remove pending player verification files" ON storage.objects;
CREATE POLICY "Organization managers remove pending player verification files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'player-verification'
  AND EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id::text = (storage.foldername(name))[1]
      AND player_private.can_manage_player_submission(player_row.id)
  )
);

DROP POLICY IF EXISTS "Managers and admins affiliate players" ON public.player_club_affiliations;
DROP POLICY IF EXISTS "Association administrators read scoped player affiliations" ON public.player_club_affiliations;
CREATE POLICY "Association administrators read scoped player affiliations"
ON public.player_club_affiliations FOR SELECT TO authenticated
USING (
  public.is_admin_provinsi((SELECT auth.uid()))
  OR (
    public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1 FROM public.players AS player_row
      WHERE player_row.id = player_club_affiliations.player_id
        AND player_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
    )
  )
);
DROP POLICY IF EXISTS "Organization managers read own player affiliations" ON public.player_club_affiliations;
CREATE POLICY "Organization managers read own player affiliations"
ON public.player_club_affiliations FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.club_managers AS manager_row
    WHERE manager_row.club_id = player_club_affiliations.club_id
      AND manager_row.user_id = (SELECT auth.uid())
      AND manager_row.is_active
  )
);
REVOKE INSERT, UPDATE, DELETE ON TABLE public.player_club_affiliations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.affiliate_player_to_club_rpc(
  p_player_id uuid,
  p_club_id uuid,
  p_started_at date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_affiliation_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF public.is_admin_provinsi(v_actor)
    OR public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
    OR public.has_role(v_actor, 'panitia'::public.app_role)
    OR NOT public.has_role(v_actor, 'manajer_klub'::public.app_role) THEN
    RAISE EXCEPTION 'Only active club managers may affiliate their newly registered players';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.clubs AS club_row
    WHERE club_row.id = p_club_id
      AND (
        club_row.owner_user_id = v_actor
        OR EXISTS (
          SELECT 1 FROM public.club_managers AS manager_row
          WHERE manager_row.club_id = club_row.id
            AND manager_row.user_id = v_actor
            AND manager_row.is_active
        )
      )
  ) THEN
    RAISE EXCEPTION 'The caller is not an active manager of this club';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id = p_player_id
      AND player_row.created_by = v_actor
      AND player_row.registered_club_id = p_club_id
  ) THEN
    RAISE EXCEPTION 'Only a player registered through this club may be affiliated';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.player_club_affiliations AS affiliation_row
    WHERE affiliation_row.player_id = p_player_id
      AND affiliation_row.is_active
      AND affiliation_row.club_id <> p_club_id
  ) THEN
    RAISE EXCEPTION 'Player has an active club affiliation; use the approved transfer workflow';
  END IF;

  UPDATE public.player_club_affiliations
  SET is_active = false,
      ended_at = coalesce(p_started_at, CURRENT_DATE)
  WHERE player_id = p_player_id
    AND club_id = p_club_id
    AND is_active;

  INSERT INTO public.player_club_affiliations (
    player_id, club_id, is_active, started_at, ended_at
  ) VALUES (
    p_player_id, p_club_id, true, coalesce(p_started_at, CURRENT_DATE), NULL
  )
  ON CONFLICT (player_id, club_id) DO UPDATE
  SET is_active = true,
      started_at = coalesce(EXCLUDED.started_at, player_club_affiliations.started_at),
      ended_at = NULL
  RETURNING id INTO v_affiliation_id;

  RETURN v_affiliation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.affiliate_player_to_club_rpc(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.affiliate_player_to_club_rpc(uuid, uuid, date) TO authenticated;

COMMIT;