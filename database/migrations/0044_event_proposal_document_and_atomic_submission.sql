-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0037, 0039, 0042, and 0043 drafts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.event_applicant_contacts') IS NULL
    OR to_regclass('public.event_approvals') IS NULL
    OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_type
      WHERE typnamespace = 'public'::regnamespace AND typname = 'tournament_scope'
    )
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute
      WHERE attrelid = 'public.event_approvals'::regclass
        AND attname IN ('action', 'notes', 'approved_by')
    ) THEN
    RAISE EXCEPTION 'Preflight failed: required event submission objects are missing';
  END IF;
END $$;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS document_path text;
COMMENT ON COLUMN public.events.document_path IS 'Path berkas proposal resmi event di storage bucket documents';

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('documents', 'documents', true)
    ON CONFLICT (id) DO UPDATE SET public = true;

    DROP POLICY IF EXISTS "Authenticated users can upload event documents" ON storage.objects;
    CREATE POLICY "Authenticated users can upload event documents"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'documents');

    DROP POLICY IF EXISTS "Users can read event documents" ON storage.objects;
    CREATE POLICY "Users can read event documents"
    ON storage.objects FOR SELECT TO authenticated
    USING (
      bucket_id = 'documents'
      AND (
        owner_id = (SELECT auth.uid())::text
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      )
    );
  END IF;
END $$;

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
  v_event_id uuid;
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
    v_effective_organizer := coalesce(p_organizer_user_id, v_caller);
  END IF;

  INSERT INTO public.events (
    name,
    date,
    start_date,
    end_date,
    location,
    category,
    description,
    kabupaten_kota_id,
    tournament_scope,
    allowed_regency_ids,
    created_by,
    organizer_user_id,
    document_path,
    status,
    applicant_name,
    applicant_organization
  ) VALUES (
    p_name,
    p_start_date,
    p_start_date,
    p_end_date,
    p_location,
    p_category,
    p_description,
    p_kabupaten_kota_id,
    p_tournament_scope::public.tournament_scope,
    p_allowed_regency_ids,
    v_caller,
    v_effective_organizer,
    p_document_path,
    v_initial_status,
    p_applicant_name,
    p_applicant_organization
  )
  RETURNING * INTO v_created_event;

  v_event_id := v_created_event.id;

  IF p_applicant_phone IS NOT NULL OR p_applicant_email IS NOT NULL THEN
    INSERT INTO public.event_applicant_contacts (
      event_id,
      applicant_phone,
      applicant_email
    ) VALUES (
      v_event_id,
      p_applicant_phone,
      p_applicant_email
    )
    ON CONFLICT (event_id) DO UPDATE SET
      applicant_phone = EXCLUDED.applicant_phone,
      applicant_email = EXCLUDED.applicant_email;
  END IF;

  INSERT INTO public.event_approvals (
    event_id,
    action,
    from_status,
    to_status,
    notes,
    approved_by
  ) VALUES (
    v_event_id,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN 'APPROVE' ELSE 'SUBMIT' END,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN 'DIAJUKAN' ELSE NULL END,
    v_initial_status,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN 'Dibuat langsung oleh Admin Provinsi' ELSE 'Pengajuan baru menunggu verifikasi' END,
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

COMMIT;
