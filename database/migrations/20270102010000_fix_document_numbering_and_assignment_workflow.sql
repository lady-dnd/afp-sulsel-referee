BEGIN;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS recommendation_stale_at timestamptz,
  ADD COLUMN IF NOT EXISTS assignment_letter_stale_at timestamptz;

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
  v_sequence bigint;
  v_roman_month text;
  v_normalized_type text := lower(pg_catalog.btrim(coalesce(p_document_type, '')));
BEGIN
  v_roman_month := CASE EXTRACT(month FROM pg_catalog.now())::integer
    WHEN 1 THEN 'I' WHEN 2 THEN 'II' WHEN 3 THEN 'III' WHEN 4 THEN 'IV'
    WHEN 5 THEN 'V' WHEN 6 THEN 'VI' WHEN 7 THEN 'VII' WHEN 8 THEN 'VIII'
    WHEN 9 THEN 'IX' WHEN 10 THEN 'X' WHEN 11 THEN 'XI' WHEN 12 THEN 'XII'
  END;

  IF v_normalized_type IN ('event_recommendation', 'referee_assignment_letter') THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.generate_official_document_number:afpsulsel_20_400'),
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
      WHERE document_type IN ('event_recommendation', 'referee_assignment_letter')
        AND document_number ~ pg_catalog.format(
          '^20[.]400/[0-9]+-AFPSulsel/[IVXLCDM]+/%s$', p_year
        );

    RETURN pg_catalog.format('20.400/%s-AFPSulsel/%s/%s', pg_catalog.lpad(v_sequence::text, 4, '0'), v_roman_month, p_year);
  END IF;

  SELECT coalesce(max(pg_catalog.split_part(document_number, '-', 3)::bigint), 0) + 1
    INTO v_sequence
    FROM public.issued_documents
    WHERE document_number LIKE upper(pg_catalog.regexp_replace(coalesce(p_document_type, 'DOCUMENT'), '[^a-zA-Z0-9]+', '-', 'g')) || '-' || p_year || '-%';

  RETURN pg_catalog.format('%s-%s-%s', upper(pg_catalog.regexp_replace(coalesce(p_document_type, 'DOCUMENT'), '[^a-zA-Z0-9]+', '-', 'g')), p_year, pg_catalog.lpad(v_sequence::text, 6, '0'));
END;
$$;

REVOKE ALL ON FUNCTION public.generate_official_document_number(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_official_document_number(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_assignment_letter_documents_stale()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id uuid;
  v_finalized_at timestamptz;
  v_old_active boolean := false;
  v_new_active boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_event_id := NEW.event_id;
    v_new_active := NEW.deleted_at IS NULL AND NEW.status IN ('confirmed', 'pending');
    IF v_new_active THEN
      SELECT referee_assignment_finalized_at INTO v_finalized_at FROM public.events WHERE id = v_event_id;
      IF v_finalized_at IS NOT NULL THEN
        UPDATE public.events
        SET recommendation_stale_at = COALESCE(recommendation_stale_at, pg_catalog.now()),
            assignment_letter_stale_at = COALESCE(assignment_letter_stale_at, pg_catalog.now())
        WHERE id = v_event_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  v_event_id := NEW.event_id;
  v_old_active := OLD.deleted_at IS NULL AND OLD.status IN ('confirmed', 'pending');
  v_new_active := NEW.deleted_at IS NULL AND NEW.status IN ('confirmed', 'pending');
  IF (v_old_active IS DISTINCT FROM v_new_active)
      OR (v_new_active AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at OR OLD.role IS DISTINCT FROM NEW.role)) THEN
    SELECT referee_assignment_finalized_at INTO v_finalized_at FROM public.events WHERE id = v_event_id;
    IF v_finalized_at IS NOT NULL THEN
      UPDATE public.events
      SET recommendation_stale_at = COALESCE(recommendation_stale_at, pg_catalog.now()),
          assignment_letter_stale_at = COALESCE(assignment_letter_stale_at, pg_catalog.now())
      WHERE id = v_event_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mark_assignment_letter_documents_stale ON public.event_assignments;
CREATE TRIGGER mark_assignment_letter_documents_stale
AFTER INSERT OR UPDATE OF status, deleted_at, role ON public.event_assignments
FOR EACH ROW
EXECUTE FUNCTION public.mark_assignment_letter_documents_stale();

ALTER TABLE public.assignment_notifications
  ADD COLUMN IF NOT EXISTS notification_kind text NOT NULL DEFAULT 'assignment_offer';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'assignment_notifications_notification_kind_check'
      AND conrelid = 'public.assignment_notifications'::regclass
  ) THEN
    ALTER TABLE public.assignment_notifications
      ADD CONSTRAINT assignment_notifications_notification_kind_check
      CHECK (notification_kind IN ('assignment_offer', 'assignment_letter'));
  END IF;
END;
$$;

ALTER TABLE public.assignment_notifications
  DROP CONSTRAINT IF EXISTS assignment_notifications_assignment_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS assignment_notifications_assignment_kind_unique
  ON public.assignment_notifications (assignment_id, notification_kind);
CREATE INDEX IF NOT EXISTS idx_assignment_notifications_assignment_kind
  ON public.assignment_notifications (assignment_id, notification_kind);

ALTER TABLE public.notification_channel_claims
  ADD COLUMN IF NOT EXISTS notification_kind text NOT NULL DEFAULT 'assignment_offer';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'notification_channel_claims_notification_kind_check'
      AND conrelid = 'public.notification_channel_claims'::regclass
  ) THEN
    ALTER TABLE public.notification_channel_claims
      ADD CONSTRAINT notification_channel_claims_notification_kind_check
      CHECK (notification_kind IN ('assignment_offer', 'assignment_letter'));
  END IF;
END;
$$;

ALTER TABLE public.notification_channel_claims
  DROP CONSTRAINT IF EXISTS notification_channel_claims_pkey;
ALTER TABLE public.notification_channel_claims
  ADD PRIMARY KEY (assignment_id, channel, notification_kind);

CREATE OR REPLACE FUNCTION public.reactivate_event_assignment_rpc(
  p_assignment_id uuid,
  p_role text DEFAULT NULL
)
RETURNS public.event_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_assignment public.event_assignments;
  v_event public.events;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED_ACTOR: authenticated user required';
  END IF;

  SELECT * INTO v_assignment FROM public.event_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND';
  END IF;
  IF v_assignment.status NOT IN ('declined', 'cancelled') THEN
    RAISE EXCEPTION 'ASSIGNMENT_NOT_INACTIVE';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_assignment.event_id;
  IF v_event.status IS DISTINCT FROM 'DISETUJUI' THEN
    RAISE EXCEPTION 'Event belum disetujui';
  END IF;

  IF NOT public.is_admin_provinsi(v_actor) THEN
    IF NOT public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      OR v_event.kabupaten_kota_id IS DISTINCT FROM public.get_user_kabupaten_kota(v_actor) THEN
      RAISE EXCEPTION 'CROSS_REGION_ACCESS';
    END IF;
  END IF;

  UPDATE public.event_assignments
  SET status = 'pending',
      role = CASE WHEN pg_catalog.btrim(coalesce(p_role, '')) IN ('UTAMA', 'CADANGAN') THEN p_role::public.referee_role ELSE role END,
      deleted_at = NULL,
      cancellation_reason = NULL,
      cancelled_by = NULL,
      updated_at = pg_catalog.now()
  WHERE id = p_assignment_id
  RETURNING * INTO v_assignment;

  UPDATE public.assignment_notifications
  SET notification_kind = 'assignment_offer',
      whatsapp_status = 'pending',
      whatsapp_sent_at = NULL,
      whatsapp_error_code = NULL,
      whatsapp_message_id = NULL,
      whatsapp_request_id = NULL,
      updated_at = pg_catalog.now()
  WHERE assignment_id = p_assignment_id;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, old_data, new_data, metadata)
  VALUES (
    'EVENT_ASSIGNMENT_REACTIVATED',
    'event_assignments',
    p_assignment_id,
    v_actor,
    pg_catalog.jsonb_build_object('status', 'inactive'),
    pg_catalog.jsonb_build_object('status', 'pending'),
    pg_catalog.jsonb_build_object('assignment_id', p_assignment_id, 'event_id', v_assignment.event_id, 'referee_id', v_assignment.referee_id)
  );

  RETURN v_assignment;
END;
$$;

REVOKE ALL ON FUNCTION public.reactivate_event_assignment_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reactivate_event_assignment_rpc(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.reissue_event_recommendation_rpc(
  p_event_id uuid,
  p_new_document_hash text,
  p_new_metadata jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_document public.issued_documents%ROWTYPE;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT e.* INTO v_event FROM public.events AS e WHERE e.id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event tidak ditemukan'; END IF;

  IF NOT (public.has_role(v_caller, 'super_admin'::public.app_role)
       OR public.has_role(v_caller, 'admin_provinsi'::public.app_role)
       OR public.has_role(v_caller, 'admin_kab_kota'::public.app_role)) THEN
    RAISE EXCEPTION 'Hanya Super Admin, Admin Provinsi, atau Admin Kabupaten/Kota yang dapat memperbarui Surat Rekomendasi';
  END IF;

  IF NOT public.has_role(v_caller, 'super_admin'::public.app_role)
     AND NOT public.has_role(v_caller, 'admin_provinsi'::public.app_role)
     AND public.has_role(v_caller, 'admin_kab_kota'::public.app_role) THEN
    IF v_event.kabupaten_kota_id IS DISTINCT FROM public.get_user_kabupaten_kota(v_caller) THEN
      RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat memperbarui surat untuk event di wilayahnya';
    END IF;
  END IF;

  IF pg_catalog.length(pg_catalog.btrim(coalesce(p_new_document_hash, ''))) = 0 OR p_new_metadata IS NULL THEN
    RAISE EXCEPTION 'Hash dan metadata dokumen baru wajib diisi';
  END IF;

  SELECT d.* INTO v_document
  FROM public.issued_documents AS d
  WHERE d.source_entity_type = 'events'
    AND d.source_entity_id = p_event_id
    AND d.document_type = 'event_recommendation'
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Surat rekomendasi event belum pernah diterbitkan'; END IF;
  IF v_document.status = 'revoked' THEN RAISE EXCEPTION 'Surat rekomendasi yang telah dicabut tidak dapat diterbitkan ulang'; END IF;

  UPDATE public.issued_documents
  SET snapshot = p_new_metadata,
      content_hash = pg_catalog.btrim(p_new_document_hash),
      issued_by = v_caller,
      issued_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_document.id;

  UPDATE public.events
  SET recommendation_status = 'issued', updated_at = pg_catalog.now()
  WHERE id = p_event_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'document_number', v_document.document_number,
    'verification_token', v_document.verification_token,
    'snapshot', p_new_metadata
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reissue_event_recommendation_rpc(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reissue_event_recommendation_rpc(uuid, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.issue_referee_assignment_letter_rpc(
  p_event_id uuid,
  p_content_hash text,
  p_snapshot jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_event public.events%ROWTYPE;
  v_document public.issued_documents%ROWTYPE;
  v_document_number text;
  v_verification_token text;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT e.* INTO v_event FROM public.events AS e WHERE e.id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event tidak ditemukan'; END IF;
  IF v_event.status NOT IN ('DISETUJUI', 'SELESAI') THEN RAISE EXCEPTION 'Event belum disetujui'; END IF;

  IF NOT (public.has_role(v_caller, 'super_admin'::public.app_role)
       OR public.has_role(v_caller, 'admin_provinsi'::public.app_role)
       OR public.has_role(v_caller, 'admin_kab_kota'::public.app_role)) THEN
    RAISE EXCEPTION 'Hanya Super Admin, Admin Provinsi, atau Admin Kabupaten/Kota yang dapat menerbitkan Surat Tugas';
  END IF;

  IF NOT public.has_role(v_caller, 'super_admin'::public.app_role)
     AND NOT public.has_role(v_caller, 'admin_provinsi'::public.app_role)
     AND public.has_role(v_caller, 'admin_kab_kota'::public.app_role)
     AND v_event.kabupaten_kota_id IS DISTINCT FROM public.get_user_kabupaten_kota(v_caller) THEN
    RAISE EXCEPTION 'Admin Kabupaten/Kota hanya dapat menerbitkan Surat Tugas untuk event di wilayahnya';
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
    IF v_document.status = 'revoked' THEN RAISE EXCEPTION 'Surat Tugas yang telah dicabut tidak dapat diterbitkan ulang'; END IF;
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

REVOKE ALL ON FUNCTION public.issue_referee_assignment_letter_rpc(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_referee_assignment_letter_rpc(uuid, text, jsonb) TO authenticated;

COMMIT;
