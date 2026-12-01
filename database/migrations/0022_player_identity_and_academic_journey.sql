-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on profiles, kabupaten_kota, app_role, has_role, is_admin_provinsi,
-- get_user_kabupaten_kota, storage.buckets, and storage.objects.
-- Player identity and document data are private; public access is passport-RPC only.
-- Uploader support uses the existing panitia/admin roles. School/club roles do not exist yet.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('storage.buckets') IS NULL
    OR to_regclass('storage.objects') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP profiles, regions, roles, helpers, or Supabase Storage are missing';
  END IF;

  IF to_regclass('public.players') IS NOT NULL
    OR to_regclass('public.player_academic_history') IS NOT NULL
    OR to_regclass('public.player_verification_documents') IS NOT NULL
    OR to_regclass('public.player_verification_audit') IS NOT NULL
    OR to_regtype('public.player_academic_tier') IS NOT NULL
    OR to_regtype('public.player_verification_status') IS NOT NULL
    OR to_regtype('public.player_document_type') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: a player identity object already exists; inspect and reconcile it before applying this draft';
  END IF;

  IF to_regnamespace('player_private') IS NOT NULL THEN
    RAISE EXCEPTION 'Preflight failed: schema player_private already exists; inspect it before applying this draft';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'kabupaten_kota_id' AND data_type = 'uuid'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name = 'id' AND data_type = 'uuid'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: profiles.id and profiles.kabupaten_kota_id must be UUIDs';
  END IF;

  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'player-verification' AND public) THEN
    RAISE EXCEPTION 'Preflight failed: player-verification bucket already exists as public';
  END IF;
END;
$$;

CREATE TYPE public.player_academic_tier AS ENUM ('SD', 'SMP', 'SMA', 'MAHASISWA');
CREATE TYPE public.player_verification_status AS ENUM ('pending', 'verified', 'rejected', 'suspended');
CREATE TYPE public.player_document_type AS ENUM (
  'akta_kelahiran', 'kartu_keluarga', 'kia', 'ijazah_sd', 'ijazah_smp', 'rapor', 'ktm'
);

CREATE SCHEMA player_private;
REVOKE ALL ON SCHEMA player_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA player_private TO anon, authenticated;

CREATE TABLE player_private.player_registration_counters (
  registration_year integer PRIMARY KEY,
  last_number integer NOT NULL CHECK (last_number > 0)
);
REVOKE ALL ON TABLE player_private.player_registration_counters FROM PUBLIC, anon, authenticated;

CREATE TABLE public.players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id_number varchar(30) UNIQUE NOT NULL,
  nik varchar(16) UNIQUE NOT NULL CHECK (nik ~ '^[0-9]{16}$'),
  nisn varchar(10) CHECK (nisn IS NULL OR nisn ~ '^[0-9]{10}$'),
  full_name varchar(150) NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 150),
  nickname varchar(50),
  gender varchar(10) NOT NULL CHECK (gender IN ('M', 'F')),
  birth_place varchar(100) NOT NULL CHECK (length(btrim(birth_place)) BETWEEN 2 AND 100),
  date_of_birth date NOT NULL CHECK (date_of_birth <= CURRENT_DATE),
  blood_type varchar(5) CHECK (blood_type IS NULL OR blood_type IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  height_cm integer CHECK (height_cm IS NULL OR height_cm BETWEEN 50 AND 250),
  weight_kg integer CHECK (weight_kg IS NULL OR weight_kg BETWEEN 10 AND 200),
  dominant_foot varchar(10) CHECK (dominant_foot IS NULL OR dominant_foot IN ('left', 'right', 'both')),
  primary_position varchar(20) CHECK (primary_position IS NULL OR primary_position IN ('anchor', 'flank', 'pivot', 'goalkeeper')),
  kabupaten_kota_id uuid NOT NULL REFERENCES public.kabupaten_kota(id) ON DELETE RESTRICT,
  photo_url text,
  barcode_value varchar(64) UNIQUE NOT NULL,
  is_verified boolean NOT NULL DEFAULT false,
  verification_status public.player_verification_status NOT NULL DEFAULT 'pending',
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  identity_locked_at timestamptz,
  rejection_reason text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT players_verification_consistency CHECK (
    is_verified = (verification_status = 'verified')
  ),
  CONSTRAINT players_verified_audit_fields CHECK (
    verification_status <> 'verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL AND identity_locked_at IS NOT NULL)
  ),
  CONSTRAINT players_rejection_reason_check CHECK (
    verification_status <> 'rejected' OR length(btrim(coalesce(rejection_reason, ''))) > 0
  )
);

CREATE TABLE public.player_academic_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  tier public.player_academic_tier NOT NULL,
  institution_name varchar(200) NOT NULL CHECK (length(btrim(institution_name)) BETWEEN 2 AND 200),
  npsn_or_code varchar(30),
  student_id_number varchar(30),
  year_start integer NOT NULL CHECK (year_start BETWEEN 1950 AND 2200),
  year_end integer CHECK (year_end IS NULL OR year_end BETWEEN year_start AND 2200),
  is_current boolean NOT NULL DEFAULT false,
  status varchar(10) NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'tamat', 'pindah')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.player_verification_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  document_type public.player_document_type NOT NULL,
  document_number varchar(100),
  file_url text NOT NULL,
  is_valid boolean,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  notes text,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT player_document_private_path CHECK (
    file_url !~* '^https?://' AND file_url ~ '^[0-9a-f-]{36}/(photo|documents)/[A-Za-z0-9._-]+$'
  ),
  CONSTRAINT player_document_review_fields CHECK (
    is_valid IS NULL OR (verified_by IS NOT NULL AND verified_at IS NOT NULL)
  ),
  CONSTRAINT player_document_rejection_note CHECK (
    is_valid IS NOT FALSE OR length(btrim(coalesce(notes, ''))) > 0
  )
);

CREATE TABLE public.player_verification_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  document_id uuid REFERENCES public.player_verification_documents(id) ON DELETE SET NULL,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action varchar(30) NOT NULL CHECK (action IN ('player_status_changed', 'document_reviewed', 'identity_corrected')),
  old_status text,
  new_status text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_players_region_status ON public.players (kabupaten_kota_id, verification_status, created_at DESC);
CREATE INDEX idx_players_created_by ON public.players (created_by, created_at DESC);
CREATE INDEX idx_players_date_of_birth ON public.players (date_of_birth);
CREATE INDEX idx_player_academic_history_player ON public.player_academic_history (player_id, year_start DESC);
CREATE UNIQUE INDEX idx_player_academic_one_current_tier
  ON public.player_academic_history (player_id, tier) WHERE is_current;
CREATE INDEX idx_player_documents_player ON public.player_verification_documents (player_id, document_type, created_at DESC);
CREATE INDEX idx_player_verification_audit_player ON public.player_verification_audit (player_id, created_at DESC);

ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_academic_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_verification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_verification_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.players FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.player_academic_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.player_verification_documents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.player_verification_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.players TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.player_academic_history TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.player_verification_documents TO authenticated;
GRANT SELECT ON TABLE public.player_verification_audit TO authenticated;

CREATE OR REPLACE FUNCTION player_private.can_access_player(p_player_id uuid, p_include_uploader boolean DEFAULT true)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.players AS player_row
      WHERE player_row.id = p_player_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND player_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
          OR (
            p_include_uploader
            AND public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND player_row.created_by = (SELECT auth.uid())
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
      SELECT 1
      FROM public.players AS player_row
      WHERE player_row.id = p_player_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND player_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND player_row.created_by = (SELECT auth.uid())
            AND player_row.is_verified = false
            AND player_row.identity_locked_at IS NULL
          )
        )
    );
$$;

REVOKE ALL ON FUNCTION player_private.can_access_player(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_private.can_edit_player(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION player_private.can_access_player(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION player_private.can_edit_player(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION player_private.generate_player_identity_codes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  registration_year integer;
  registration_number integer;
BEGIN
  registration_year := pg_catalog.date_part('year', pg_catalog.timezone('Asia/Makassar', pg_catalog.now()))::integer;
  INSERT INTO player_private.player_registration_counters (registration_year, last_number)
  VALUES (registration_year, 1)
  ON CONFLICT (registration_year) DO UPDATE
    SET last_number = player_private.player_registration_counters.last_number + 1
  RETURNING last_number INTO registration_number;

  NEW.player_id_number := pg_catalog.format('AFP-PL-%s-%s', registration_year, pg_catalog.lpad(registration_number::text, 5, '0'));
  NEW.barcode_value := NEW.player_id_number;
  RETURN NEW;
END;
$$;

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
  is_uploader := public.has_role(actor_id, 'panitia'::public.app_role);

  IF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS DISTINCT FROM actor_id
      OR NEW.verification_status <> 'pending'
      OR NEW.is_verified
      OR NEW.verified_by IS NOT NULL
      OR NEW.verified_at IS NOT NULL
      OR NEW.identity_locked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Player registration must start as a pending, unverified record owned by the caller' USING ERRCODE = '42501';
    END IF;
    IF NOT (is_province_admin OR is_region_admin OR is_uploader) THEN
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.player_id_number IS DISTINCT FROM OLD.player_id_number
    OR NEW.barcode_value IS DISTINCT FROM OLD.barcode_value THEN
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
          AND document_row.document_type = 'kartu_keluarga'::public.player_document_type
          AND document_row.is_valid IS TRUE
      ) THEN
        RAISE EXCEPTION 'Birth certificate and family card must be verified before player approval' USING ERRCODE = '23514';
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

CREATE OR REPLACE FUNCTION player_private.enforce_player_document_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := (SELECT auth.uid());
  player_region uuid;
  is_province_admin boolean;
  is_region_admin boolean;
BEGIN
  IF actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT player_row.kabupaten_kota_id
    INTO player_region
  FROM public.players AS player_row
  WHERE player_row.id = NEW.player_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player not found' USING ERRCODE = '23503';
  END IF;

  is_province_admin := public.is_admin_provinsi(actor_id);
  is_region_admin := public.has_role(actor_id, 'admin_kab_kota'::public.app_role)
    AND player_region = public.get_user_kabupaten_kota(actor_id);

  IF TG_OP = 'INSERT' THEN
    IF NEW.uploaded_by IS DISTINCT FROM actor_id OR NEW.is_valid IS NOT NULL
      OR NEW.verified_by IS NOT NULL OR NEW.verified_at IS NOT NULL THEN
      RAISE EXCEPTION 'Uploaded documents must start pending and belong to the caller' USING ERRCODE = '42501';
    END IF;
    IF NOT player_private.can_edit_player(NEW.player_id) THEN
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.player_id IS DISTINCT FROM OLD.player_id
    OR NEW.document_type IS DISTINCT FROM OLD.document_type
    OR NEW.document_number IS DISTINCT FROM OLD.document_number
    OR NEW.file_url IS DISTINCT FROM OLD.file_url
    OR NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
    RAISE EXCEPTION 'Uploaded document identity is immutable; add a replacement document instead' USING ERRCODE = '42501';
  END IF;

  IF NOT (is_province_admin OR is_region_admin) THEN
    RAISE EXCEPTION 'Only regional or provincial administrators may review documents' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_valid IS DISTINCT FROM OLD.is_valid THEN
    IF NEW.is_valid IS FALSE AND length(pg_catalog.btrim(coalesce(NEW.notes, ''))) = 0 THEN
      RAISE EXCEPTION 'A rejection note is required for an invalid document' USING ERRCODE = '23514';
    END IF;
    NEW.verified_by := actor_id;
    NEW.verified_at := pg_catalog.now();
  ELSIF NEW.verified_by IS DISTINCT FROM OLD.verified_by OR NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
    RAISE EXCEPTION 'Document review audit fields are managed by the database' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION player_private.log_player_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
    INSERT INTO public.player_verification_audit (
      player_id, actor_id, action, old_status, new_status, note
    ) VALUES (
      NEW.id, (SELECT auth.uid()), 'player_status_changed', OLD.verification_status::text,
      NEW.verification_status::text, NEW.rejection_reason
    );
  ELSIF (NEW.nik IS DISTINCT FROM OLD.nik OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth OR NEW.full_name IS DISTINCT FROM OLD.full_name)
    AND public.is_admin_provinsi((SELECT auth.uid())) THEN
    INSERT INTO public.player_verification_audit (
      player_id, actor_id, action, old_status, new_status, note
    ) VALUES (
      NEW.id, (SELECT auth.uid()), 'identity_corrected', OLD.verification_status::text,
      NEW.verification_status::text, 'Provincial administrator corrected locked identity fields'
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION player_private.log_player_document_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.is_valid IS DISTINCT FROM OLD.is_valid THEN
    INSERT INTO public.player_verification_audit (
      player_id, document_id, actor_id, action, old_status, new_status, note
    ) VALUES (
      NEW.player_id, NEW.id, (SELECT auth.uid()), 'document_reviewed',
      CASE WHEN OLD.is_valid IS NULL THEN 'pending' WHEN OLD.is_valid THEN 'verified' ELSE 'rejected' END,
      CASE WHEN NEW.is_valid IS NULL THEN 'pending' WHEN NEW.is_valid THEN 'verified' ELSE 'rejected' END,
      NEW.notes
    );
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION player_private.generate_player_identity_codes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_private.enforce_player_identity_rules() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_private.log_player_verification_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_private.enforce_player_document_review() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_private.log_player_document_review() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER players_generate_identity_codes
BEFORE INSERT ON public.players
FOR EACH ROW EXECUTE FUNCTION player_private.generate_player_identity_codes();
CREATE TRIGGER players_enforce_identity_rules
BEFORE INSERT OR UPDATE ON public.players
FOR EACH ROW EXECUTE FUNCTION player_private.enforce_player_identity_rules();
CREATE TRIGGER players_log_verification_change
AFTER UPDATE ON public.players
FOR EACH ROW EXECUTE FUNCTION player_private.log_player_verification_change();
CREATE TRIGGER player_documents_enforce_review
BEFORE INSERT OR UPDATE ON public.player_verification_documents
FOR EACH ROW EXECUTE FUNCTION player_private.enforce_player_document_review();
CREATE TRIGGER player_documents_log_review
AFTER UPDATE ON public.player_verification_documents
FOR EACH ROW EXECUTE FUNCTION player_private.log_player_document_review();

CREATE POLICY "Authorized users read scoped player records"
ON public.players FOR SELECT TO authenticated
USING (player_private.can_access_player(id, true));
CREATE POLICY "Authorized uploaders create pending players"
ON public.players FOR INSERT TO authenticated
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND verification_status = 'pending'
  AND is_verified = false
  AND (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
    )
    OR public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
  )
);
CREATE POLICY "Authorized users update scoped players"
ON public.players FOR UPDATE TO authenticated
USING (player_private.can_edit_player(id))
WITH CHECK (player_private.can_access_player(id, true));
CREATE POLICY "Authorized users remove unverified registrations"
ON public.players FOR DELETE TO authenticated
USING (
  is_verified = false
  AND identity_locked_at IS NULL
  AND player_private.can_access_player(id, true)
);

CREATE POLICY "Authorized users read academic history"
ON public.player_academic_history FOR SELECT TO authenticated
USING (player_private.can_access_player(player_id, true));
CREATE POLICY "Authorized users add academic history"
ON public.player_academic_history FOR INSERT TO authenticated
WITH CHECK (player_private.can_edit_player(player_id));
CREATE POLICY "Authorized users update academic history"
ON public.player_academic_history FOR UPDATE TO authenticated
USING (player_private.can_edit_player(player_id))
WITH CHECK (player_private.can_edit_player(player_id));
CREATE POLICY "Authorized users remove academic history"
ON public.player_academic_history FOR DELETE TO authenticated
USING (player_private.can_edit_player(player_id));

CREATE POLICY "Authorized users read player documents"
ON public.player_verification_documents FOR SELECT TO authenticated
USING (player_private.can_access_player(player_id, true));
CREATE POLICY "Authorized users upload pending player documents"
ON public.player_verification_documents FOR INSERT TO authenticated
WITH CHECK (uploaded_by = (SELECT auth.uid()) AND player_private.can_edit_player(player_id));
CREATE POLICY "Regional administrators review player documents"
ON public.player_verification_documents FOR UPDATE TO authenticated
USING (player_private.can_access_player(player_id, false))
WITH CHECK (player_private.can_access_player(player_id, false));

CREATE POLICY "Administrators read scoped player audit"
ON public.player_verification_audit FOR SELECT TO authenticated
USING (player_private.can_access_player(player_id, false));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'player-verification') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'player-verification', 'player-verification', false, 10485760,
      ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
    );
  END IF;
END;
$$;

CREATE POLICY "Authorized uploaders add player verification files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'player-verification'
  AND EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id::text = (storage.foldername(name))[1]
      AND player_row.is_verified = false
      AND player_private.can_edit_player(player_row.id)
  )
);
CREATE POLICY "Authorized users read scoped player verification files"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'player-verification'
  AND EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id::text = (storage.foldername(name))[1]
      AND player_private.can_access_player(player_row.id, true)
  )
);
CREATE POLICY "Authorized users remove pending player verification files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'player-verification'
  AND EXISTS (
    SELECT 1 FROM public.players AS player_row
    WHERE player_row.id::text = (storage.foldername(name))[1]
      AND player_row.is_verified = false
      AND player_row.identity_locked_at IS NULL
      AND player_private.can_access_player(player_row.id, true)
  )
);

CREATE OR REPLACE FUNCTION player_private.get_player_public_passport(p_barcode text)
RETURNS TABLE (
  player_id_number text,
  full_name text,
  nickname text,
  photo_url text,
  category text,
  age_years integer,
  current_tier public.player_academic_tier,
  current_institution text,
  kabupaten_kota_name text,
  verification_label text,
  academic_history jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    player_row.player_id_number::text,
    player_row.full_name::text,
    player_row.nickname::text,
    ('/api/public/players/' || player_row.barcode_value || '/photo')::text,
    CASE
      WHEN pg_catalog.date_part('year', pg_catalog.age(CURRENT_DATE, player_row.date_of_birth))::integer <= 10 THEN 'U-10 Grassroots'
      WHEN pg_catalog.date_part('year', pg_catalog.age(CURRENT_DATE, player_row.date_of_birth))::integer <= 12 THEN 'U-12 Grassroots'
      WHEN pg_catalog.date_part('year', pg_catalog.age(CURRENT_DATE, player_row.date_of_birth))::integer <= 15 THEN 'U-15'
      WHEN pg_catalog.date_part('year', pg_catalog.age(CURRENT_DATE, player_row.date_of_birth))::integer <= 18 THEN 'U-18'
      ELSE 'Umum'
    END::text,
    pg_catalog.date_part('year', pg_catalog.age(CURRENT_DATE, player_row.date_of_birth))::integer,
    current_study.tier,
    current_study.institution_name::text,
    region_row.name::text,
    'TERVERIFIKASI RESMI AFP SULSEL'::text,
    coalesce(history_rows.items, '[]'::jsonb)
  FROM public.players AS player_row
  LEFT JOIN public.kabupaten_kota AS region_row ON region_row.id = player_row.kabupaten_kota_id
  LEFT JOIN LATERAL (
    SELECT academic_row.tier, academic_row.institution_name
    FROM public.player_academic_history AS academic_row
    WHERE academic_row.player_id = player_row.id AND academic_row.is_current
    ORDER BY academic_row.year_start DESC
    LIMIT 1
  ) AS current_study ON true
  LEFT JOIN LATERAL (
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'tier', academic_row.tier,
        'institution_name', academic_row.institution_name,
        'year_start', academic_row.year_start,
        'year_end', academic_row.year_end,
        'status', academic_row.status,
        'is_current', academic_row.is_current
      ) ORDER BY academic_row.year_start DESC, academic_row.created_at DESC
    ) AS items
    FROM public.player_academic_history AS academic_row
    WHERE academic_row.player_id = player_row.id
  ) AS history_rows ON true
  WHERE player_row.barcode_value = p_barcode
    AND player_row.is_verified
    AND player_row.verification_status = 'verified';
$$;

REVOKE ALL ON FUNCTION player_private.get_player_public_passport(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION player_private.get_player_public_passport(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.verify_player_passport(p_barcode text)
RETURNS TABLE (
  player_id_number text,
  full_name text,
  nickname text,
  photo_url text,
  category text,
  age_years integer,
  current_tier public.player_academic_tier,
  current_institution text,
  kabupaten_kota_name text,
  verification_label text,
  academic_history jsonb
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT * FROM player_private.get_player_public_passport(p_barcode)
  WHERE p_barcode ~ '^AFP-PL-[0-9]{4}-[0-9]{5}$';
$$;
REVOKE ALL ON FUNCTION public.verify_player_passport(text) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_player_passport(text) TO anon, authenticated;

COMMIT;