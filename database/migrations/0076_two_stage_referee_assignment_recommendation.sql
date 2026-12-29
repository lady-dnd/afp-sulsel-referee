BEGIN;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS recommendation_phase text,
  ADD COLUMN IF NOT EXISTS referee_assignment_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS referee_assignment_completed_by uuid,
  ADD COLUMN IF NOT EXISTS referee_assignment_completion_key text;

UPDATE public.events AS e
SET recommendation_phase = CASE
  WHEN EXISTS (
    SELECT 1
    FROM public.issued_documents AS d
    WHERE d.source_entity_type = 'events'
      AND d.source_entity_id = e.id
      AND d.document_type = 'event_recommendation'
      AND d.status <> 'revoked'
  ) THEN 'ISSUED'
  WHEN e.status = 'DISETUJUI' THEN 'WAITING_REFEREE_ASSIGNMENT'
  ELSE 'NOT_STARTED'
END
WHERE recommendation_phase IS NULL;

ALTER TABLE public.events
  ALTER COLUMN recommendation_phase SET DEFAULT 'NOT_STARTED';

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_recommendation_phase_check;

ALTER TABLE public.events
  ADD CONSTRAINT events_recommendation_phase_check
  CHECK (recommendation_phase IN ('NOT_STARTED', 'WAITING_REFEREE_ASSIGNMENT', 'ISSUED'));

CREATE INDEX IF NOT EXISTS idx_events_recommendation_phase
  ON public.events(recommendation_phase)
  WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.approve_event_transactional_rpc(
  p_event_id uuid,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_user_region uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event tidak ditemukan';
  END IF;
  IF v_event.status IS DISTINCT FROM 'DIAJUKAN' THEN
    RAISE EXCEPTION 'Event hanya dapat disetujui saat berstatus DIAJUKAN';
  END IF;

  IF public.has_role(v_caller, 'admin_provinsi'::public.app_role) THEN
    NULL;
  ELSIF public.has_role(v_caller, 'admin_kab_kota'::public.app_role) THEN
    SELECT p.kabupaten_kota_id INTO v_user_region
    FROM public.profiles AS p
    WHERE p.id = v_caller;

    IF v_event.tournament_scope::text IS DISTINCT FROM 'LOKAL_KABUPATEN' THEN
      RAISE EXCEPTION 'Event berskala Lintas Wilayah/Provinsi wajib disetujui langsung oleh Admin Provinsi (AFP Sulsel)';
    END IF;
    IF v_user_region IS NULL OR v_user_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
      RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat menyetujui event di wilayahnya';
    END IF;
  ELSE
    RAISE EXCEPTION 'Hanya Admin Provinsi atau Admin Kabupaten/Kota yang dapat menyetujui event';
  END IF;

  UPDATE public.events
  SET status = 'DISETUJUI',
      recommendation_phase = 'WAITING_REFEREE_ASSIGNMENT',
      updated_at = pg_catalog.now()
  WHERE id = p_event_id;

  INSERT INTO public.event_approvals (
    event_id, approved_by, status, notes, action, from_status, to_status, created_at
  ) VALUES (
    p_event_id,
    v_caller,
    'approved',
    coalesce(p_notes, 'Disetujui oleh sistem'),
    'APPROVE',
    'DIAJUKAN',
    'DISETUJUI',
    pg_catalog.now()
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'status', 'DISETUJUI',
    'recommendation_phase', 'WAITING_REFEREE_ASSIGNMENT'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reissue_event_recommendation_rpc(
  p_event_id uuid,
  p_new_document_hash text,
  p_new_metadata jsonb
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
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event tidak ditemukan';
  END IF;

  IF public.has_role(v_caller, 'admin_provinsi'::public.app_role) THEN
    NULL;
  ELSIF public.has_role(v_caller, 'admin_kab_kota'::public.app_role) THEN
    SELECT p.kabupaten_kota_id INTO v_user_region
    FROM public.profiles AS p
    WHERE p.id = v_caller;

    IF v_user_region IS NULL OR v_user_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
      RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat memperbarui surat untuk event di wilayahnya';
    END IF;
  ELSE
    RAISE EXCEPTION 'Hanya Admin Provinsi atau Admin Kabupaten/Kota yang dapat memperbarui Surat Rekomendasi';
  END IF;

  IF pg_catalog.length(pg_catalog.btrim(coalesce(p_new_document_hash, ''))) = 0
    OR p_new_metadata IS NULL THEN
    RAISE EXCEPTION 'Hash dan metadata dokumen baru wajib diisi';
  END IF;

  SELECT d.* INTO v_document
  FROM public.issued_documents AS d
  WHERE d.source_entity_type = 'events'
    AND d.source_entity_id = p_event_id
    AND d.document_type = 'event_recommendation'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Surat rekomendasi event belum pernah diterbitkan';
  END IF;
  IF v_document.status = 'revoked' THEN
    RAISE EXCEPTION 'Surat rekomendasi yang telah dicabut tidak dapat diterbitkan ulang';
  END IF;

  UPDATE public.issued_documents
  SET snapshot = p_new_metadata,
      content_hash = pg_catalog.btrim(p_new_document_hash),
      issued_by = v_caller,
      issued_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_document.id;

  UPDATE public.events
  SET recommendation_phase = 'ISSUED',
      referee_assignment_completed_at = pg_catalog.now(),
      referee_assignment_completed_by = v_caller,
      updated_at = pg_catalog.now()
  WHERE id = p_event_id;

  INSERT INTO public.audit_logs (
    action, entity_type, entity_id, actor_id, old_data, new_data, metadata
  ) VALUES (
    'RECOMMENDATION_REISSUED',
    'event',
    p_event_id,
    v_caller,
    pg_catalog.jsonb_build_object(
      'document_id', v_document.id,
      'content_hash', v_document.content_hash,
      'snapshot', v_document.snapshot
    ),
    pg_catalog.jsonb_build_object(
      'document_id', v_document.id,
      'content_hash', pg_catalog.btrim(p_new_document_hash),
      'snapshot', p_new_metadata
    ),
    pg_catalog.jsonb_build_object('document_number', v_document.document_number)
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'status', 'reissued',
    'document_id', v_document.id,
    'document_number', v_document.document_number,
    'verification_token', v_document.verification_token,
    'recommendation_phase', 'ISSUED'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_event_referee_assignments_rpc(
  p_event_id uuid,
  p_document_hash text,
  p_completion_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_event public.events%ROWTYPE;
  v_region uuid;
  v_document public.issued_documents%ROWTYPE;
  v_snapshot jsonb;
  v_referees jsonb;
  v_key text := NULLIF(pg_catalog.btrim(coalesce(p_completion_key, '')), '');
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event tidak ditemukan';
  END IF;
  IF v_event.status IS DISTINCT FROM 'DISETUJUI' THEN
    RAISE EXCEPTION 'Penugasan hanya dapat diselesaikan untuk event yang disetujui';
  END IF;

  IF public.has_role(v_caller, 'admin_provinsi'::public.app_role) THEN
    NULL;
  ELSIF public.has_role(v_caller, 'admin_kab_kota'::public.app_role) THEN
    SELECT p.kabupaten_kota_id INTO v_region
    FROM public.profiles AS p
    WHERE p.id = v_caller;

    IF v_region IS NULL OR v_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
      RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat menyelesaikan penugasan untuk event di wilayahnya';
    END IF;
  ELSE
    RAISE EXCEPTION 'Hanya Admin Provinsi atau Admin Kabupaten/Kota yang dapat menyelesaikan penugasan';
  END IF;

  IF pg_catalog.length(pg_catalog.btrim(coalesce(p_document_hash, ''))) = 0 THEN
    RAISE EXCEPTION 'Hash dokumen wajib diisi';
  END IF;

  IF v_key IS NOT NULL
    AND v_event.referee_assignment_completion_key IS NOT DISTINCT FROM v_key THEN
    SELECT d.* INTO v_document
    FROM public.issued_documents AS d
    WHERE d.source_entity_type = 'events'
      AND d.source_entity_id = p_event_id
      AND d.document_type = 'event_recommendation'
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Snapshot penugasan telah dicatat tetapi dokumen rekomendasi tidak ditemukan';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'success', true,
      'idempotent', true,
      'document_number', v_document.document_number,
      'verification_token', v_document.verification_token,
      'snapshot', v_document.snapshot,
      'recommendation_phase', 'ISSUED'
    );
  END IF;

  SELECT coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'name', p.full_name,
      'role', ea.role,
      'assignment_status', ea.status,
      'license_level', p.license_level,
      'kabupaten_kota', kk.name
    ))
    ORDER BY p.full_name
  ), '[]'::jsonb)
  INTO v_referees
  FROM public.event_assignments AS ea
  JOIN public.profiles AS p ON p.id = ea.referee_id
  LEFT JOIN public.kabupaten_kota AS kk ON kk.id = p.kabupaten_kota_id
  WHERE ea.event_id = p_event_id
    AND ea.status IN ('confirmed', 'pending')
    AND ea.deleted_at IS NULL;

  v_snapshot := pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'event_id', v_event.id,
    'name', v_event.name,
    'start_date', v_event.start_date,
    'end_date', v_event.end_date,
    'location', v_event.location,
    'category', v_event.category,
    'kabupaten_kota', (
      SELECT kk.name FROM public.kabupaten_kota AS kk WHERE kk.id = v_event.kabupaten_kota_id
    ),
    'applicant_name', v_event.applicant_name,
    'applicant_organization', v_event.applicant_organization,
    'referees', v_referees
  ))
  - 'applicant_phone' - 'applicant_email';

  SELECT d.* INTO v_document
  FROM public.issued_documents AS d
  WHERE d.source_entity_type = 'events'
    AND d.source_entity_id = p_event_id
    AND d.document_type = 'event_recommendation'
  LIMIT 1;

  IF FOUND THEN
    IF v_document.status = 'revoked' THEN
      RAISE EXCEPTION 'Surat rekomendasi yang telah dicabut tidak dapat dipulihkan oleh finalisasi penugasan';
    END IF;

    UPDATE public.issued_documents
    SET snapshot = v_snapshot,
        content_hash = pg_catalog.btrim(p_document_hash),
        issued_by = v_caller,
        issued_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    WHERE id = v_document.id;
  ELSE
    INSERT INTO public.issued_documents (
      document_number,
      verification_token,
      document_type,
      source_entity_type,
      source_entity_id,
      snapshot,
      content_hash,
      status,
      issued_by,
      issued_at
    ) VALUES (
      public.generate_official_document_number('event_recommendation', EXTRACT(year FROM now())::int),
      md5(random()::text || clock_timestamp()::text || gen_random_uuid()::text),
      'event_recommendation',
      'events',
      p_event_id,
      v_snapshot,
      pg_catalog.btrim(p_document_hash),
      'issued',
      v_caller,
      pg_catalog.now()
    )
    RETURNING * INTO v_document;

    INSERT INTO public.audit_logs (
      action, entity_type, entity_id, actor_id, new_data, metadata
    ) VALUES (
      'OFFICIAL_DOCUMENT_ISSUED',
      'issued_documents',
      v_document.id,
      v_caller,
      pg_catalog.jsonb_build_object('snapshot', v_snapshot, 'content_hash', pg_catalog.btrim(p_document_hash)),
      pg_catalog.jsonb_build_object('document_number', v_document.document_number, 'source_entity_id', p_event_id)
    );
  END IF;

  UPDATE public.events
  SET recommendation_phase = 'ISSUED',
      recommendation_number = v_document.document_number,
      recommendation_token = v_document.verification_token,
      referee_assignment_completed_at = pg_catalog.now(),
      referee_assignment_completed_by = v_caller,
      referee_assignment_completion_key = v_key,
      updated_at = pg_catalog.now()
  WHERE id = p_event_id;

  INSERT INTO public.audit_logs (
    action, entity_type, entity_id, actor_id, old_data, new_data, metadata
  ) VALUES (
    'REFEREE_ASSIGNMENT_COMPLETED',
    'event',
    p_event_id,
    v_caller,
    pg_catalog.jsonb_build_object('recommendation_phase', v_event.recommendation_phase),
    pg_catalog.jsonb_build_object(
      'recommendation_phase', 'ISSUED',
      'document_number', v_document.document_number,
      'referee_count', pg_catalog.jsonb_array_length(v_referees)
    ),
    pg_catalog.jsonb_build_object('completion_key', v_key)
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'idempotent', false,
    'document_number', v_document.document_number,
    'verification_token', v_document.verification_token,
    'snapshot', v_snapshot,
    'referees', v_referees,
    'recommendation_phase', 'ISSUED'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_event_transactional_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_event_transactional_rpc(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reissue_event_recommendation_rpc(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reissue_event_recommendation_rpc(uuid, text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.finalize_event_referee_assignments_rpc(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_event_referee_assignments_rpc(uuid, text, text) TO authenticated;

COMMIT;
