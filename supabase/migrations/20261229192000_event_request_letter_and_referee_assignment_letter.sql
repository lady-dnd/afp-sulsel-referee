BEGIN;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS request_letter_number text,
  ADD COLUMN IF NOT EXISTS referee_assignment_letter_number text,
  ADD COLUMN IF NOT EXISTS referee_assignment_letter_token text;

CREATE OR REPLACE FUNCTION public.generate_official_document_number(
  p_document_type text,
  p_year integer DEFAULT EXTRACT(year FROM pg_catalog.now())::integer
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix text;
  v_sequence bigint;
  v_roman_month text;
BEGIN
  v_roman_month := CASE EXTRACT(month FROM pg_catalog.now())::integer
    WHEN 1 THEN 'I' WHEN 2 THEN 'II' WHEN 3 THEN 'III' WHEN 4 THEN 'IV'
    WHEN 5 THEN 'V' WHEN 6 THEN 'VI' WHEN 7 THEN 'VII' WHEN 8 THEN 'VIII'
    WHEN 9 THEN 'IX' WHEN 10 THEN 'X' WHEN 11 THEN 'XI' WHEN 12 THEN 'XII'
  END;

  IF lower(pg_catalog.btrim(coalesce(p_document_type, ''))) IN ('event_recommendation', 'referee_assignment_letter') THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.generate_official_document_number:' || lower(pg_catalog.btrim(p_document_type))),
      p_year
    );

    SELECT coalesce(max(
      (pg_catalog.regexp_match(
        document_number,
        '^20[.]400/([0-9]+)-AFPSulsel/[IVXLCDM]+/[0-9]{4}$'
      ))[1]::bigint
    ), 0) + 1
      INTO v_sequence
      FROM public.issued_documents
      WHERE document_type = lower(pg_catalog.btrim(p_document_type))
        AND document_number ~ pg_catalog.format(
          '^20[.]400/[0-9]+-AFPSulsel/[IVXLCDM]+/%s$', p_year
        );

    RETURN pg_catalog.format('20.400/%s-AFPSulsel/%s/%s', pg_catalog.lpad(v_sequence::text, 4, '0'), v_roman_month, p_year);
  END IF;

  v_prefix := upper(pg_catalog.regexp_replace(coalesce(p_document_type, 'DOCUMENT'), '[^a-zA-Z0-9]+', '-', 'g'));
  SELECT coalesce(max(split_part(document_number, '-', 3)::bigint), 0) + 1
    INTO v_sequence
    FROM public.issued_documents
    WHERE document_number LIKE v_prefix || '-' || p_year || '-%';

  RETURN pg_catalog.format('%s-%s-%s', v_prefix, p_year, pg_catalog.lpad(v_sequence::text, 6, '0'));
END;
$$;

CREATE OR REPLACE FUNCTION public.issue_referee_assignment_letter_rpc(
  p_event_id uuid,
  p_content_hash text,
  p_snapshot jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_document public.issued_documents%ROWTYPE;
  v_user_region uuid;
  v_document_number text;
  v_verification_token text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT e.* INTO v_event FROM public.events AS e WHERE e.id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event tidak ditemukan';
  END IF;
  IF v_event.status NOT IN ('DISETUJUI', 'SELESAI') THEN
    RAISE EXCEPTION 'Event belum disetujui';
  END IF;

  IF public.has_role(v_caller, 'admin_provinsi'::public.app_role) THEN
    NULL;
  ELSIF public.has_role(v_caller, 'admin_kab_kota'::public.app_role) THEN
    SELECT p.kabupaten_kota_id INTO v_user_region FROM public.profiles AS p WHERE p.id = v_caller;
    IF v_user_region IS NULL OR v_user_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
      RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat menerbitkan Surat Tugas untuk event di wilayahnya';
    END IF;
  ELSE
    RAISE EXCEPTION 'Hanya Admin Provinsi atau Admin Kabupaten/Kota yang dapat menerbitkan Surat Tugas';
  END IF;

  IF pg_catalog.length(pg_catalog.btrim(coalesce(p_content_hash, ''))) = 0 OR p_snapshot IS NULL THEN
    RAISE EXCEPTION 'Hash dan snapshot Surat Tugas wajib diisi';
  END IF;

  SELECT d.* INTO v_document
  FROM public.issued_documents AS d
  WHERE d.source_entity_type = 'events'
    AND d.source_entity_id = p_event_id
    AND d.document_type = 'referee_assignment_letter'
  LIMIT 1;

  IF FOUND THEN
    IF v_document.status = 'revoked' THEN
      RAISE EXCEPTION 'Surat Tugas yang telah dicabut tidak dapat diterbitkan ulang';
    END IF;
    UPDATE public.issued_documents
    SET snapshot = p_snapshot,
        content_hash = pg_catalog.btrim(p_content_hash),
        issued_by = v_caller,
        issued_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    WHERE id = v_document.id;
    v_document_number := v_document.document_number;
    v_verification_token := v_document.verification_token;
  ELSE
    v_document_number := public.generate_official_document_number('referee_assignment_letter', EXTRACT(year FROM pg_catalog.now())::integer);
    v_verification_token := md5(random()::text || clock_timestamp()::text || gen_random_uuid()::text);
    INSERT INTO public.issued_documents (
      document_number, verification_token, document_type, source_entity_type,
      source_entity_id, snapshot, content_hash, status, issued_by, issued_at
    ) VALUES (
      v_document_number, v_verification_token, 'referee_assignment_letter', 'events',
      p_event_id, p_snapshot, pg_catalog.btrim(p_content_hash), 'issued', v_caller, pg_catalog.now()
    )
    RETURNING * INTO v_document;
  END IF;

  UPDATE public.events
  SET referee_assignment_letter_number = v_document_number,
      referee_assignment_letter_token = v_verification_token,
      updated_at = pg_catalog.now()
  WHERE id = p_event_id;

  INSERT INTO public.audit_logs (
    action, entity_type, entity_id, actor_id, new_data, metadata
  ) VALUES (
    'REFEREE_ASSIGNMENT_LETTER_ISSUED',
    'issued_documents',
    v_document.id,
    v_caller,
    pg_catalog.jsonb_build_object('snapshot', p_snapshot, 'content_hash', pg_catalog.btrim(p_content_hash)),
    pg_catalog.jsonb_build_object('document_number', v_document_number, 'source_entity_id', p_event_id)
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'document_number', v_document_number,
    'verification_token', v_verification_token,
    'snapshot', p_snapshot
  );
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
  p_applicant_email text DEFAULT NULL,
  p_request_letter_number text DEFAULT NULL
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
  v_request_letter_number text := pg_catalog.btrim(coalesce(p_request_letter_number, ''));
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF pg_catalog.length(v_request_letter_number) = 0 THEN
    RAISE EXCEPTION 'Nomor surat permohonan wajib diisi';
  END IF;
  IF p_kabupaten_kota_id IS NULL THEN
    RAISE EXCEPTION 'Wilayah event wajib dipilih';
  END IF;

  v_is_prov_admin := public.is_admin_provinsi(v_caller);
  IF v_is_prov_admin THEN
    v_initial_status := 'DISETUJUI';
    v_effective_organizer := p_organizer_user_id;
  ELSE
    IF p_organizer_user_id IS NOT NULL AND p_organizer_user_id IS DISTINCT FROM v_caller THEN
      RAISE EXCEPTION 'Only Admin Provinsi may assign an event organizer';
    END IF;
    v_effective_organizer := v_caller;
  END IF;

  INSERT INTO public.events (
    name, date, start_date, end_date, location, category, description,
    kabupaten_kota_id, tournament_scope, allowed_regency_ids, created_by,
    organizer_user_id, document_path, status, applicant_name, applicant_organization,
    request_letter_number
  ) VALUES (
    p_name, p_start_date, p_start_date, p_end_date, p_location, p_category,
    p_description, p_kabupaten_kota_id, p_tournament_scope::public.tournament_scope,
    p_allowed_regency_ids, v_caller, v_effective_organizer, p_document_path,
    v_initial_status, p_applicant_name, p_applicant_organization, v_request_letter_number
  ) RETURNING * INTO v_created_event;

  IF p_applicant_phone IS NOT NULL OR p_applicant_email IS NOT NULL THEN
    INSERT INTO public.event_applicant_contacts (event_id, applicant_phone, applicant_email)
    VALUES (v_created_event.id, p_applicant_phone, p_applicant_email)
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

REVOKE ALL ON FUNCTION public.generate_official_document_number(text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.issue_referee_assignment_letter_rpc(uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_event_with_details_rpc(text,date,date,text,text,text,uuid,text,uuid[],uuid,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_official_document_number(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_referee_assignment_letter_rpc(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_event_with_details_rpc(text,date,date,text,text,text,uuid,text,uuid[],uuid,text,text,text,text,text,text) TO authenticated;

COMMIT;
