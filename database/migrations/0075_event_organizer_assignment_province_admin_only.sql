-- DRAFT OFFLINE: only Admin Provinsi may assign an event to another organizer.
-- Preserve Panitia self-linking and existing organizer validation.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF pg_catalog.to_regclass('public.events') IS NULL
    OR pg_catalog.to_regclass('public.profiles') IS NULL
    OR pg_catalog.to_regclass('public.user_roles') IS NULL
    OR pg_catalog.to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR pg_catalog.to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR pg_catalog.to_regprocedure('public.submit_event_with_details_rpc(text,date,date,text,text,text,uuid,text,uuid[],uuid,text,text,text,text,text)') IS NULL
    OR pg_catalog.to_regprocedure('public.validate_event_organizer()') IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_attribute
      WHERE attrelid = 'public.events'::pg_catalog.regclass
        AND attname = 'organizer_user_id'
        AND NOT attisdropped
    ) THEN
    RAISE EXCEPTION 'Preflight failed: event organizer schema or authorization dependencies are missing';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_event_with_details_rpc(
  p_name text,
  p_start_date date,
  p_end_date date,
  p_location text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_kabupaten_kota_id uuid DEFAULT NULL,
  p_tournament_scope text DEFAULT 'LOKAL_KABUPATEN',
  p_allowed_regency_ids uuid[] DEFAULT NULL,
  p_organizer_user_id uuid DEFAULT NULL,
  p_document_path text DEFAULT NULL,
  p_applicant_name text DEFAULT NULL,
  p_applicant_organization text DEFAULT NULL,
  p_applicant_phone text DEFAULT NULL,
  p_applicant_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_initial_status text := 'DIAJUKAN';
  v_effective_organizer uuid;
  v_is_prov_admin boolean;
  v_created_event public.events%ROWTYPE;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_kabupaten_kota_id IS NULL THEN
    RAISE EXCEPTION 'Wilayah event wajib dipilih';
  END IF;

  v_is_prov_admin := public.is_admin_provinsi(v_caller);

  IF v_is_prov_admin THEN
    v_initial_status := 'DISETUJUI';
    v_effective_organizer := p_organizer_user_id;
  ELSE
    IF p_organizer_user_id IS NOT NULL
      AND p_organizer_user_id IS DISTINCT FROM v_caller THEN
      RAISE EXCEPTION 'Only Admin Provinsi may assign an event organizer';
    END IF;
    v_effective_organizer := v_caller;
  END IF;

  INSERT INTO public.events (
    name, date, start_date, end_date, location, category, description,
    kabupaten_kota_id, tournament_scope, allowed_regency_ids, created_by,
    organizer_user_id, document_path, status, applicant_name, applicant_organization
  ) VALUES (
    p_name, p_start_date, p_start_date, p_end_date, p_location, p_category,
    p_description, p_kabupaten_kota_id, p_tournament_scope::public.tournament_scope,
    p_allowed_regency_ids, v_caller, v_effective_organizer, p_document_path,
    v_initial_status, p_applicant_name, p_applicant_organization
  )
  RETURNING * INTO v_created_event;

  IF p_applicant_phone IS NOT NULL OR p_applicant_email IS NOT NULL THEN
    INSERT INTO public.event_applicant_contacts (
      event_id, applicant_phone, applicant_email
    ) VALUES (
      v_created_event.id, p_applicant_phone, p_applicant_email
    )
    ON CONFLICT (event_id) DO UPDATE SET
      applicant_phone = EXCLUDED.applicant_phone,
      applicant_email = EXCLUDED.applicant_email;
  END IF;

  INSERT INTO public.event_approvals (
    event_id, action, from_status, to_status, notes, approved_by
  ) VALUES (
    v_created_event.id,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN 'APPROVE' ELSE 'SUBMIT' END,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN 'DIAJUKAN' ELSE NULL END,
    v_initial_status,
    CASE WHEN v_initial_status = 'DISETUJUI'
      THEN 'Dibuat langsung oleh Admin Provinsi'
      ELSE 'Pengajuan baru menunggu verifikasi'
    END,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN v_caller ELSE NULL END
  );

  RETURN pg_catalog.to_jsonb(v_created_event);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_event_with_details_rpc(
  text, date, date, text, text, text, uuid, text, uuid[], uuid, text, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_event_with_details_rpc(
  text, date, date, text, text, text, uuid, text, uuid[], uuid, text, text, text, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_event_organizer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
  caller_is_panitia boolean;
BEGIN
  caller_is_panitia := public.has_role(caller, 'panitia'::public.app_role);

  IF TG_OP = 'INSERT' THEN
    IF public.is_admin_provinsi(caller) THEN
      IF NEW.organizer_user_id IS NULL THEN
        RAISE EXCEPTION 'Admin Provinsi must select a panitia organizer';
      END IF;
    ELSIF caller_is_panitia THEN
      IF NEW.organizer_user_id IS NOT NULL
        AND NEW.organizer_user_id IS DISTINCT FROM caller THEN
        RAISE EXCEPTION 'Panitia may only submit an event under its own active account';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles AS user_role
        JOIN public.profiles AS profile ON profile.id = user_role.user_id
        WHERE user_role.user_id = caller
          AND user_role.role = 'panitia'::public.app_role
          AND profile.is_active IS DISTINCT FROM false
          AND profile.deleted_at IS NULL
          AND (profile.registration_status = 'approved' OR profile.registration_status IS NULL)
      ) THEN
        RAISE EXCEPTION 'Caller must be an active, approved panitia account';
      END IF;

      NEW.organizer_user_id := caller;
      RETURN NEW;
    ELSIF NEW.organizer_user_id IS NOT NULL
      AND NEW.organizer_user_id IS DISTINCT FROM caller THEN
      RAISE EXCEPTION 'Only Admin Provinsi may assign an event organizer';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.organizer_user_id IS DISTINCT FROM OLD.organizer_user_id
      AND NOT public.is_admin_provinsi(caller)
      AND caller IS NOT NULL THEN
      RAISE EXCEPTION 'Only Admin Provinsi may change an event organizer';
    END IF;
  END IF;

  IF NEW.organizer_user_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_roles AS user_role
      JOIN public.profiles AS profile ON profile.id = user_role.user_id
      WHERE user_role.user_id = NEW.organizer_user_id
        AND user_role.role = 'panitia'::public.app_role
        AND profile.is_active IS DISTINCT FROM false
        AND profile.deleted_at IS NULL
        AND (profile.registration_status = 'approved' OR profile.registration_status IS NULL)
    ) THEN
    RAISE EXCEPTION 'Selected event organizer must be an active, approved panitia account';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_event_organizer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_event_organizer() TO authenticated;

DROP TRIGGER IF EXISTS validate_event_organizer ON public.events;
CREATE TRIGGER validate_event_organizer
BEFORE INSERT OR UPDATE OF organizer_user_id ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.validate_event_organizer();

COMMIT;
