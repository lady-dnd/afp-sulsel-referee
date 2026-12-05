-- DRAFT OFFLINE: approval authority, regional advisory, and recommendation reissue.
-- Depends on the event submission and issued-document drafts, including 0044.
-- Review schema compatibility, role matrix, and audit behavior before staging or production use.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.events') IS NULL
    OR to_regclass('public.profiles') IS NULL
    OR to_regclass('public.event_approvals') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.issued_documents') IS NULL
    OR to_regclass('public.audit_logs') IS NULL
    OR to_regtype('public.app_role') IS NULL
    OR to_regtype('public.tournament_scope') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: event approval, role, document, or audit objects are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('events', 'id'),
      ('events', 'status'),
      ('events', 'tournament_scope'),
      ('events', 'kabupaten_kota_id'),
      ('events', 'updated_at'),
      ('profiles', 'id'),
      ('profiles', 'kabupaten_kota_id'),
      ('event_approvals', 'event_id'),
      ('event_approvals', 'action'),
      ('event_approvals', 'notes'),
      ('event_approvals', 'approved_by'),
      ('issued_documents', 'source_entity_type'),
      ('issued_documents', 'source_entity_id'),
      ('issued_documents', 'document_type'),
      ('issued_documents', 'snapshot'),
      ('issued_documents', 'content_hash'),
      ('issued_documents', 'status'),
      ('audit_logs', 'action'),
      ('audit_logs', 'entity_type'),
      ('audit_logs', 'entity_id'),
      ('audit_logs', 'actor_id'),
      ('audit_logs', 'old_data'),
      ('audit_logs', 'new_data'),
      ('audit_logs', 'metadata')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: required event approval or recommendation columns are missing';
  END IF;
END;
$$;

ALTER TABLE public.event_approvals
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS from_status text,
  ADD COLUMN IF NOT EXISTS to_status text;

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
  SET status = 'DISETUJUI', updated_at = pg_catalog.now()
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

  RETURN pg_catalog.jsonb_build_object('success', true, 'status', 'DISETUJUI');
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_event_transactional_rpc(
  p_event_id uuid,
  p_reason text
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
  IF pg_catalog.length(pg_catalog.btrim(coalesce(p_reason, ''))) < 5 THEN
    RAISE EXCEPTION 'Alasan penolakan wajib diisi minimal 5 karakter';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event tidak ditemukan';
  END IF;
  IF v_event.status IS DISTINCT FROM 'DIAJUKAN' THEN
    RAISE EXCEPTION 'Event hanya dapat ditolak saat berstatus DIAJUKAN';
  END IF;

  IF public.has_role(v_caller, 'admin_provinsi'::public.app_role) THEN
    NULL;
  ELSIF public.has_role(v_caller, 'admin_kab_kota'::public.app_role) THEN
    SELECT p.kabupaten_kota_id INTO v_user_region
    FROM public.profiles AS p
    WHERE p.id = v_caller;

    IF v_event.tournament_scope::text IS DISTINCT FROM 'LOKAL_KABUPATEN' THEN
      RAISE EXCEPTION 'Penolakan event berskala Lintas Wilayah/Provinsi merupakan wewenang Admin Provinsi';
    END IF;
    IF v_user_region IS NULL OR v_user_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
      RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat menolak event di wilayahnya';
    END IF;
  ELSE
    RAISE EXCEPTION 'Hanya Admin Provinsi atau Admin Kabupaten/Kota yang dapat menolak event';
  END IF;

  UPDATE public.events
  SET status = 'DITOLAK', updated_at = pg_catalog.now()
  WHERE id = p_event_id;

  INSERT INTO public.event_approvals (
    event_id, approved_by, status, notes, action, from_status, to_status, created_at
  ) VALUES (
    p_event_id,
    v_caller,
    'rejected',
    pg_catalog.btrim(p_reason),
    'REJECT',
    'DIAJUKAN',
    'DITOLAK',
    pg_catalog.now()
  );

  RETURN pg_catalog.jsonb_build_object('success', true, 'status', 'DITOLAK');
END;
$$;

CREATE OR REPLACE FUNCTION public.add_regional_advisory_note_rpc(
  p_event_id uuid,
  p_note text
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
  IF pg_catalog.length(pg_catalog.btrim(coalesce(p_note, ''))) < 5 THEN
    RAISE EXCEPTION 'Catatan masukan wilayah wajib diisi minimal 5 karakter';
  END IF;
  IF NOT public.has_role(v_caller, 'admin_kab_kota'::public.app_role) THEN
    RAISE EXCEPTION 'Hanya Admin Kabupaten/Kota yang dapat memberikan masukan wilayah';
  END IF;

  SELECT e.* INTO v_event
  FROM public.events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event tidak ditemukan';
  END IF;
  SELECT p.kabupaten_kota_id INTO v_user_region
  FROM public.profiles AS p
  WHERE p.id = v_caller;

  IF v_user_region IS NULL OR v_user_region IS DISTINCT FROM v_event.kabupaten_kota_id THEN
    RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat memberi masukan untuk event di wilayahnya';
  END IF;
  IF v_event.tournament_scope::text IS NOT DISTINCT FROM 'LOKAL_KABUPATEN' THEN
    RAISE EXCEPTION 'Catatan masukan wilayah hanya tersedia untuk event berskala lintas wilayah atau lebih luas';
  END IF;

  INSERT INTO public.event_approvals (
    event_id, approved_by, status, notes, action, from_status, to_status, created_at
  ) VALUES (
    p_event_id,
    v_caller,
    'advisory_note',
    pg_catalog.btrim(p_note),
    'REVISION_REQUEST',
    v_event.status,
    v_event.status,
    pg_catalog.now()
  );

  RETURN pg_catalog.jsonb_build_object('success', true, 'status', v_event.status);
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
  v_document public.issued_documents%ROWTYPE;
BEGIN
  IF v_caller IS NULL OR NOT public.has_role(v_caller, 'admin_provinsi'::public.app_role) THEN
    RAISE EXCEPTION 'Penerbitan ulang Surat Rekomendasi hanya merupakan wewenang Admin Provinsi';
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
    'document_number', v_document.document_number
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_event_transactional_rpc(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reject_event_transactional_rpc(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_regional_advisory_note_rpc(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reissue_event_recommendation_rpc(uuid, text, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.approve_event_transactional_rpc(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reject_event_transactional_rpc(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_regional_advisory_note_rpc(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reissue_event_recommendation_rpc(uuid, text, jsonb) TO authenticated, service_role;

COMMIT;