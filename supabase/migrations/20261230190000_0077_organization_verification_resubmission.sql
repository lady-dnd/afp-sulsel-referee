-- DRAFT OFFLINE: rejection correction and resubmission for schools and clubs.
-- Apply only through the approved staging and Lovable/database workflow.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.audit_logs') IS NULL
    OR to_regclass('storage.objects') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: organization, audit, storage, or authorization objects are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'schools' AND column_name = 'verification_status'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clubs' AND column_name = 'verification_status'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: apply organization verification status migration first';
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'organization-verification'
      AND (public OR file_size_limit <> 5242880
        OR allowed_mime_types IS DISTINCT FROM ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[])
  ) THEN
    RAISE EXCEPTION 'Preflight failed: organization-verification bucket exists with unsafe settings';
  END IF;
END;
$$;

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS verification_document_path text;
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS verification_document_path text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'organization-verification', 'organization-verification', false, 5242880,
  ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;

REVOKE UPDATE ON TABLE public.schools, public.clubs FROM PUBLIC, anon, authenticated;
GRANT UPDATE (address, phone, email, logo_url, updated_at)
  ON TABLE public.schools, public.clubs TO authenticated;

CREATE OR REPLACE FUNCTION public.protect_school_verification_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_verified IS DISTINCT FROM NEW.is_verified
      OR OLD.verification_status IS DISTINCT FROM NEW.verification_status
      OR OLD.verification_notes IS DISTINCT FROM NEW.verification_notes
      OR OLD.verification_document_path IS DISTINCT FROM NEW.verification_document_path)
    AND NOT (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(NEW.kabupaten_kota_id, (SELECT auth.uid())))
      OR (
        OLD.verification_status = 'rejected'
        AND NEW.verification_status = 'pending'
        AND NEW.is_verified = false
        AND NEW.verification_notes IS NULL
        AND (
          OLD.owner_user_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.school_managers AS manager
            WHERE manager.school_id = OLD.id
              AND manager.user_id = (SELECT auth.uid())
              AND manager.is_active = true
          )
        )
      )
    )
  THEN
    RAISE EXCEPTION 'Only authorized organization managers or AFP administrators may change school verification fields';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_club_verification_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_verified IS DISTINCT FROM NEW.is_verified
      OR OLD.verification_status IS DISTINCT FROM NEW.verification_status
      OR OLD.verification_notes IS DISTINCT FROM NEW.verification_notes
      OR OLD.verification_document_path IS DISTINCT FROM NEW.verification_document_path)
    AND NOT (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(NEW.kabupaten_kota_id, (SELECT auth.uid())))
      OR (
        OLD.verification_status = 'rejected'
        AND NEW.verification_status = 'pending'
        AND NEW.is_verified = false
        AND NEW.verification_notes IS NULL
        AND (
          OLD.owner_user_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.club_managers AS manager
            WHERE manager.club_id = OLD.id
              AND manager.user_id = (SELECT auth.uid())
              AND manager.is_active = true
          )
        )
      )
    )
  THEN
    RAISE EXCEPTION 'Only authorized organization managers or AFP administrators may change club verification fields';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.log_organization_verification_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_state jsonb;
  new_state jsonb;
  action_name text;
  entity_kind text := TG_ARGV[0];
BEGIN
  IF TG_OP = 'UPDATE'
    AND OLD.verification_status IS NOT DISTINCT FROM NEW.verification_status
    AND OLD.verification_notes IS NOT DISTINCT FROM NEW.verification_notes
    AND OLD.verification_document_path IS NOT DISTINCT FROM NEW.verification_document_path THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    old_state := jsonb_build_object(
      'name', OLD.name,
      'kabupaten_kota_id', OLD.kabupaten_kota_id,
      'verification_status', OLD.verification_status,
      'verification_notes', OLD.verification_notes,
      'verification_document_path', OLD.verification_document_path
    );
    IF entity_kind = 'school' THEN
      old_state := old_state || jsonb_build_object('npsn', OLD.npsn);
    ELSE
      old_state := old_state || jsonb_build_object('code', OLD.code);
    END IF;

    action_name := CASE
      WHEN OLD.verification_status = 'rejected' AND NEW.verification_status = 'pending'
        AND (
          OLD.owner_user_id = (SELECT auth.uid())
          OR (entity_kind = 'school' AND EXISTS (
            SELECT 1 FROM public.school_managers AS manager
            WHERE manager.school_id = OLD.id
              AND manager.user_id = (SELECT auth.uid())
              AND manager.is_active = true
          ))
          OR (entity_kind = 'club' AND EXISTS (
            SELECT 1 FROM public.club_managers AS manager
            WHERE manager.club_id = OLD.id
              AND manager.user_id = (SELECT auth.uid())
              AND manager.is_active = true
          ))
        )
        THEN 'organization_verification_resubmitted'
      WHEN OLD.verification_status = 'rejected' AND NEW.verification_status = 'pending'
        THEN 'organization_verification_requeued'
      WHEN NEW.verification_status = 'verified'
        THEN 'organization_verification_approved'
      WHEN NEW.verification_status = 'rejected'
        THEN 'organization_verification_rejected'
      ELSE 'organization_verification_status_changed'
    END;
  ELSE
    old_state := NULL;
    action_name := 'organization_verification_submitted';
  END IF;

  new_state := jsonb_build_object(
    'name', NEW.name,
    'kabupaten_kota_id', NEW.kabupaten_kota_id,
    'verification_status', NEW.verification_status,
    'verification_notes', NEW.verification_notes,
    'verification_document_path', NEW.verification_document_path
  );
  IF entity_kind = 'school' THEN
    new_state := new_state || jsonb_build_object('npsn', NEW.npsn);
  ELSE
    new_state := new_state || jsonb_build_object('code', NEW.code);
  END IF;

  INSERT INTO public.audit_logs (
    id, action, entity_type, entity_id, actor_id, old_data, new_data, metadata, created_at
  ) VALUES (
    gen_random_uuid(), action_name, entity_kind, NEW.id, (SELECT auth.uid()), old_state,
    new_state, jsonb_build_object('source', 'organization_verification'), now()
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schools_log_verification_change ON public.schools;
CREATE TRIGGER schools_log_verification_change
AFTER INSERT OR UPDATE ON public.schools
FOR EACH ROW EXECUTE FUNCTION public.log_organization_verification_change('school');

DROP TRIGGER IF EXISTS clubs_log_verification_change ON public.clubs;
CREATE TRIGGER clubs_log_verification_change
AFTER INSERT OR UPDATE ON public.clubs
FOR EACH ROW EXECUTE FUNCTION public.log_organization_verification_change('club');

INSERT INTO public.audit_logs (
  id, action, entity_type, entity_id, actor_id, old_data, new_data, metadata, created_at
)
SELECT
  gen_random_uuid(), 'organization_verification_snapshot', 'school', school.id, NULL, NULL,
  jsonb_build_object(
    'name', school.name,
    'npsn', school.npsn,
    'kabupaten_kota_id', school.kabupaten_kota_id,
    'verification_status', school.verification_status,
    'verification_notes', school.verification_notes,
    'verification_document_path', school.verification_document_path
  ),
  jsonb_build_object('source', 'migration_baseline'), COALESCE(school.updated_at, now())
FROM public.schools AS school
WHERE NOT EXISTS (
  SELECT 1 FROM public.audit_logs AS log
  WHERE log.entity_type = 'school'
    AND log.entity_id = school.id
    AND log.action = 'organization_verification_snapshot'
    AND log.metadata ->> 'source' = 'migration_baseline'
);

INSERT INTO public.audit_logs (
  id, action, entity_type, entity_id, actor_id, old_data, new_data, metadata, created_at
)
SELECT
  gen_random_uuid(), 'organization_verification_snapshot', 'club', club.id, NULL, NULL,
  jsonb_build_object(
    'name', club.name,
    'code', club.code,
    'kabupaten_kota_id', club.kabupaten_kota_id,
    'verification_status', club.verification_status,
    'verification_notes', club.verification_notes,
    'verification_document_path', club.verification_document_path
  ),
  jsonb_build_object('source', 'migration_baseline'), COALESCE(club.updated_at, now())
FROM public.clubs AS club
WHERE NOT EXISTS (
  SELECT 1 FROM public.audit_logs AS log
  WHERE log.entity_type = 'club'
    AND log.entity_id = club.id
    AND log.action = 'organization_verification_snapshot'
    AND log.metadata ->> 'source' = 'migration_baseline'
);

CREATE OR REPLACE FUNCTION public.get_my_organization_summary_v2_rpc(p_entity_type text)
RETURNS TABLE(
  entity_type text,
  entity_id uuid,
  name text,
  kabupaten_kota_id uuid,
  region_name text,
  logo_url text,
  address text,
  phone text,
  email text,
  npsn text,
  code text,
  legal_doc_url text,
  verification_document_path text,
  is_verified boolean,
  verification_status text,
  verification_notes text,
  total_players bigint,
  verified_players bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type IS NULL OR p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'Invalid organization type';
  END IF;

  IF p_entity_type = 'school' THEN
    RETURN QUERY
    SELECT
      'school'::text, school.id, school.name::text, school.kabupaten_kota_id,
      region.name::text, school.logo_url, school.address, school.phone::text,
      school.email::text, school.npsn::text, NULL::text, NULL::text,
      school.verification_document_path, school.is_verified,
      school.verification_status::text, school.verification_notes,
      (SELECT count(*) FROM public.player_academic_history AS history
       WHERE history.school_id = school.id AND history.is_current = true),
      (SELECT count(*) FROM public.player_academic_history AS history
       JOIN public.players AS player ON player.id = history.player_id
       WHERE history.school_id = school.id AND history.is_current = true AND player.is_verified = true)
    FROM public.schools AS school
    LEFT JOIN public.kabupaten_kota AS region ON region.id = school.kabupaten_kota_id
    WHERE (school.owner_user_id = caller OR EXISTS (
      SELECT 1 FROM public.school_managers AS manager
      WHERE manager.school_id = school.id AND manager.user_id = caller AND manager.is_active = true
    ))
    ORDER BY school.created_at DESC
    LIMIT 1;
  ELSE
    RETURN QUERY
    SELECT
      'club'::text, club.id, club.name::text, club.kabupaten_kota_id,
      region.name::text, club.logo_url, club.address, club.phone::text,
      club.email::text, NULL::text, club.code::text, club.legal_doc_url,
      club.verification_document_path, club.is_verified,
      club.verification_status::text, club.verification_notes,
      (SELECT count(*) FROM public.player_club_affiliations AS affiliation
       WHERE affiliation.club_id = club.id AND affiliation.is_active = true),
      (SELECT count(*) FROM public.player_club_affiliations AS affiliation
       JOIN public.players AS player ON player.id = affiliation.player_id
       WHERE affiliation.club_id = club.id AND affiliation.is_active = true AND player.is_verified = true)
    FROM public.clubs AS club
    LEFT JOIN public.kabupaten_kota AS region ON region.id = club.kabupaten_kota_id
    WHERE (club.owner_user_id = caller OR EXISTS (
      SELECT 1 FROM public.club_managers AS manager
      WHERE manager.club_id = club.id AND manager.user_id = caller AND manager.is_active = true
    ))
    ORDER BY club.created_at DESC
    LIMIT 1;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_organization_verification_history_rpc(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE(
  id uuid,
  action text,
  actor_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
  entity_region uuid;
  can_manage boolean := false;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type = 'school' THEN
    SELECT school.kabupaten_kota_id INTO entity_region
    FROM public.schools AS school WHERE school.id = p_entity_id;
    can_manage := FOUND AND EXISTS (
      SELECT 1 FROM public.school_managers AS manager
      WHERE manager.school_id = p_entity_id AND manager.user_id = caller AND manager.is_active = true
    );
    can_manage := can_manage OR EXISTS (
      SELECT 1 FROM public.schools AS school
      WHERE school.id = p_entity_id AND school.owner_user_id = caller
    );
  ELSIF p_entity_type = 'club' THEN
    SELECT club.kabupaten_kota_id INTO entity_region
    FROM public.clubs AS club WHERE club.id = p_entity_id;
    can_manage := FOUND AND EXISTS (
      SELECT 1 FROM public.club_managers AS manager
      WHERE manager.club_id = p_entity_id AND manager.user_id = caller AND manager.is_active = true
    );
    can_manage := can_manage OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      WHERE club.id = p_entity_id AND club.owner_user_id = caller
    );
  ELSE
    RAISE EXCEPTION 'Invalid organization type';
  END IF;

  IF NOT can_manage AND NOT (
    public.is_admin_provinsi(caller)
    OR (public.has_role(caller, 'admin_kab_kota'::public.app_role)
        AND entity_region IS NOT NULL AND public.is_same_region(entity_region, caller))
  ) THEN
    RAISE EXCEPTION 'Not authorized to read organization verification history';
  END IF;

  RETURN QUERY
  SELECT log.id, log.action, log.actor_id, log.old_data, log.new_data,
         COALESCE(log.created_at, now())
  FROM public.audit_logs AS log
  WHERE log.entity_type = p_entity_type
    AND log.entity_id = p_entity_id
    AND log.action LIKE 'organization_verification_%'
  ORDER BY log.created_at DESC NULLS LAST, log.id DESC
  LIMIT 20;
END;
$$;

CREATE OR REPLACE FUNCTION public.resubmit_organization_verification(
  p_entity_type text,
  p_entity_id uuid,
  p_name text,
  p_npsn_or_code text,
  p_kabupaten_kota_id uuid,
  p_address text,
  p_phone text,
  p_email text,
  p_verification_document_path text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
  current_status text;
  current_doc_path text;
  normalized_identifier text := upper(btrim(COALESCE(p_npsn_or_code, '')));
  required_path_prefix text;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type IS NULL OR p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'Invalid organization type';
  END IF;
  IF btrim(COALESCE(p_name, '')) = '' OR char_length(btrim(p_name)) > 150
    OR p_kabupaten_kota_id IS NULL OR btrim(COALESCE(p_address, '')) = ''
    OR btrim(COALESCE(p_phone, '')) = '' OR btrim(COALESCE(p_email, '')) = '' THEN
    RAISE EXCEPTION 'Complete the organization name, region, address, phone, and email';
  END IF;

  IF p_verification_document_path IS NOT NULL THEN
    required_path_prefix := caller::text || '/organization-verification/' || p_entity_type || '/' || p_entity_id::text || '/';
    IF pg_catalog.strpos(p_verification_document_path, required_path_prefix) <> 1
      OR NOT EXISTS (
        SELECT 1 FROM storage.objects AS object
        WHERE object.bucket_id = 'organization-verification'
          AND object.name = p_verification_document_path
          AND object.owner_id = caller::text
      ) THEN
      RAISE EXCEPTION 'Verification document must be uploaded by the current organization manager';
    END IF;
  END IF;

  IF p_entity_type = 'school' THEN
    IF normalized_identifier !~ '^\d{8}$' THEN
      RAISE EXCEPTION 'NPSN must contain exactly 8 digits';
    END IF;
    SELECT school.verification_status, school.verification_document_path
    INTO current_status, current_doc_path
    FROM public.schools AS school
    WHERE school.id = p_entity_id
      AND (school.owner_user_id = caller OR EXISTS (
        SELECT 1 FROM public.school_managers AS manager
        WHERE manager.school_id = school.id AND manager.user_id = caller AND manager.is_active = true
      ))
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'School not found or caller is not an active manager'; END IF;
    IF current_status <> 'rejected' THEN RAISE EXCEPTION 'Only rejected schools can be resubmitted'; END IF;

    UPDATE public.schools
    SET name = btrim(p_name),
        npsn = normalized_identifier,
        kabupaten_kota_id = p_kabupaten_kota_id,
        address = btrim(p_address),
        phone = btrim(p_phone),
        email = btrim(p_email),
        verification_document_path = COALESCE(p_verification_document_path, current_doc_path),
        verification_status = 'pending',
        is_verified = false,
        verification_notes = NULL,
        updated_at = now()
    WHERE id = p_entity_id;
  ELSE
    IF normalized_identifier !~ '^[A-Z0-9][A-Z0-9-]{2,49}$' THEN
      RAISE EXCEPTION 'Club code must contain 3-50 uppercase alphanumeric characters or hyphens';
    END IF;
    SELECT club.verification_status, club.verification_document_path
    INTO current_status, current_doc_path
    FROM public.clubs AS club
    WHERE club.id = p_entity_id
      AND (club.owner_user_id = caller OR EXISTS (
        SELECT 1 FROM public.club_managers AS manager
        WHERE manager.club_id = club.id AND manager.user_id = caller AND manager.is_active = true
      ))
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Club not found or caller is not an active manager'; END IF;
    IF current_status <> 'rejected' THEN RAISE EXCEPTION 'Only rejected clubs can be resubmitted'; END IF;

    UPDATE public.clubs
    SET name = btrim(p_name),
        code = normalized_identifier,
        kabupaten_kota_id = p_kabupaten_kota_id,
        address = btrim(p_address),
        phone = btrim(p_phone),
        email = btrim(p_email),
        verification_document_path = COALESCE(p_verification_document_path, current_doc_path),
        verification_status = 'pending',
        is_verified = false,
        verification_notes = NULL,
        updated_at = now()
    WHERE id = p_entity_id;
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_entity_verification_status(
  p_entity_type text,
  p_entity_id uuid,
  p_status text,
  p_notes text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entity_region uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_entity_type IS NULL OR p_entity_type NOT IN ('school', 'club') THEN
    RAISE EXCEPTION 'Invalid entity type';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('pending', 'verified', 'rejected') THEN
    RAISE EXCEPTION 'Invalid organization verification status';
  END IF;
  IF p_status = 'rejected' AND btrim(COALESCE(p_notes, '')) = '' THEN
    RAISE EXCEPTION 'A rejection reason is required';
  END IF;
  IF char_length(COALESCE(p_notes, '')) > 1000 THEN
    RAISE EXCEPTION 'Verification notes must be 1000 characters or fewer';
  END IF;

  IF p_entity_type = 'school' THEN
    SELECT school.kabupaten_kota_id INTO entity_region
    FROM public.schools AS school WHERE school.id = p_entity_id FOR UPDATE;
  ELSE
    SELECT club.kabupaten_kota_id INTO entity_region
    FROM public.clubs AS club WHERE club.id = p_entity_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Organization not found'; END IF;
  IF NOT (public.is_admin_provinsi((SELECT auth.uid())) OR
    (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
     AND public.is_same_region(entity_region, (SELECT auth.uid())))) THEN
    RAISE EXCEPTION 'Not authorized to verify this organization';
  END IF;

  IF p_entity_type = 'school' THEN
    UPDATE public.schools
    SET verification_status = p_status,
        is_verified = p_status = 'verified',
        verification_notes = NULLIF(btrim(p_notes), ''),
        updated_at = now()
    WHERE id = p_entity_id;
  ELSE
    UPDATE public.clubs
    SET verification_status = p_status,
        is_verified = p_status = 'verified',
        verification_notes = NULLIF(btrim(p_notes), ''),
        updated_at = now()
    WHERE id = p_entity_id;
  END IF;

  RETURN true;
END;
$$;

DROP POLICY IF EXISTS "Organization managers read own verification documents" ON storage.objects;
CREATE POLICY "Organization managers read own verification documents"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'organization-verification'
  AND (storage.foldername(name))[2] = 'organization-verification'
  AND (
    ((storage.foldername(name))[3] = 'school' AND EXISTS (
      SELECT 1 FROM public.schools AS school
      WHERE school.id::text = (storage.foldername(name))[4]
        AND (school.owner_user_id = (SELECT auth.uid()) OR EXISTS (
          SELECT 1 FROM public.school_managers AS manager
          WHERE manager.school_id = school.id
            AND manager.user_id = (SELECT auth.uid())
            AND manager.is_active = true
        ) OR public.is_admin_provinsi((SELECT auth.uid())) OR
          (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
           AND public.is_same_region(school.kabupaten_kota_id, (SELECT auth.uid()))))
    ))
    OR ((storage.foldername(name))[3] = 'club' AND EXISTS (
      SELECT 1 FROM public.clubs AS club
      WHERE club.id::text = (storage.foldername(name))[4]
        AND (club.owner_user_id = (SELECT auth.uid()) OR EXISTS (
          SELECT 1 FROM public.club_managers AS manager
          WHERE manager.club_id = club.id
            AND manager.user_id = (SELECT auth.uid())
            AND manager.is_active = true
        ) OR public.is_admin_provinsi((SELECT auth.uid())) OR
          (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
           AND public.is_same_region(club.kabupaten_kota_id, (SELECT auth.uid()))))
    ))
  )
);

DROP POLICY IF EXISTS "Organization managers upload rejected verification documents" ON storage.objects;
CREATE POLICY "Organization managers upload rejected verification documents"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'organization-verification'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = 'organization-verification'
  AND (
    ((storage.foldername(name))[3] = 'school' AND EXISTS (
      SELECT 1 FROM public.schools AS school
      WHERE school.id::text = (storage.foldername(name))[4]
        AND school.verification_status = 'rejected'
        AND (school.owner_user_id = (SELECT auth.uid()) OR EXISTS (
          SELECT 1 FROM public.school_managers AS manager
          WHERE manager.school_id = school.id
            AND manager.user_id = (SELECT auth.uid())
            AND manager.is_active = true
        ))
    ))
    OR ((storage.foldername(name))[3] = 'club' AND EXISTS (
      SELECT 1 FROM public.clubs AS club
      WHERE club.id::text = (storage.foldername(name))[4]
        AND club.verification_status = 'rejected'
        AND (club.owner_user_id = (SELECT auth.uid()) OR EXISTS (
          SELECT 1 FROM public.club_managers AS manager
          WHERE manager.club_id = club.id
            AND manager.user_id = (SELECT auth.uid())
            AND manager.is_active = true
        ))
    ))
  )
);

DROP POLICY IF EXISTS "Organization uploader removes own verification documents" ON storage.objects;
CREATE POLICY "Organization uploader removes own verification documents"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'organization-verification'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND (storage.foldername(name))[2] = 'organization-verification'
);

REVOKE ALL ON FUNCTION public.get_my_organization_summary_v2_rpc(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_organization_summary_v2_rpc(text) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_organization_verification_history_rpc(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_organization_verification_history_rpc(text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.set_entity_verification_status(text,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_entity_verification_status(text,uuid,text,text) TO authenticated;

COMMIT;
