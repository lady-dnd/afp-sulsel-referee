BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.match_sheet_referee_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.event_matches(id) ON DELETE RESTRICT,
  signer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approval_role text NOT NULL CHECK (approval_role IN ('referee_1', 'referee_2')),
  signer_name text NOT NULL,
  signer_license_level text,
  snapshot_hash text NOT NULL CHECK (snapshot_hash ~ '^[0-9a-f]{64}$'),
  approved_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_sheet_referee_approvals_match_role_key UNIQUE (match_id, approval_role),
  CONSTRAINT match_sheet_referee_approvals_match_signer_key UNIQUE (match_id, signer_id)
);

ALTER TABLE public.match_sheet_referee_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.match_sheet_referee_approvals FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_match_sheet_referee_approvals_snapshot
  ON public.match_sheet_referee_approvals (match_id, snapshot_hash);

CREATE OR REPLACE FUNCTION public.build_match_sheet_public_snapshot(_match_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'event_name', event_row.name,
    'match_number', match_row.match_number,
    'stage_round', match_row.stage_round,
    'match_date', match_row.match_date,
    'kickoff_time', match_row.kickoff_time,
    'venue_court', match_row.venue_court,
    'team_a', match_row.team_a_name,
    'team_b', match_row.team_b_name,
    'score_a', match_row.score_a,
    'score_b', match_row.score_b,
    'finalized_at', match_row.finalized_at,
    'officials', pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'role', 'Wasit 1',
        'name', referee_1.full_name,
        'license_level', referee_1.license_level::text
      ),
      pg_catalog.jsonb_build_object(
        'role', 'Wasit 2',
        'name', referee_2.full_name,
        'license_level', referee_2.license_level::text
      )
    )
  )
  FROM public.event_matches AS match_row
  JOIN public.events AS event_row ON event_row.id = match_row.event_id
  LEFT JOIN public.profiles AS referee_1 ON referee_1.id = match_row.referee_1_id
  LEFT JOIN public.profiles AS referee_2 ON referee_2.id = match_row.referee_2_id
  WHERE match_row.id = _match_id
    AND match_row.status_code::text = 'completed'
    AND match_row.finalized_at IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.build_match_sheet_public_snapshot(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_match_sheet_approval_status(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_match public.event_matches%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_document public.issued_documents%ROWTYPE;
  v_approvals jsonb;
  v_approval_count integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_match
  FROM public.event_matches AS match_row
  WHERE match_row.id = p_match_id;
  IF v_match.id IS NULL THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  SELECT * INTO v_event
  FROM public.events AS event_row
  WHERE event_row.id = v_match.event_id;

  IF NOT (
    (
      (v_actor IS NOT DISTINCT FROM v_match.referee_1_id
        OR v_actor IS NOT DISTINCT FROM v_match.referee_2_id)
      AND public.has_role(v_actor, 'wasit'::public.app_role)
    )
    OR v_actor IS NOT DISTINCT FROM v_event.created_by
    OR v_actor IS NOT DISTINCT FROM v_event.organizer_user_id
    OR public.is_admin(v_actor)
    OR public.has_role(v_actor, 'admin_provinsi'::public.app_role)
    OR (
      public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(v_actor, v_event.kabupaten_kota_id)
    )
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'role', approval.approval_role,
        'name', approval.signer_name,
        'license_level', approval.signer_license_level,
        'approved_at', approval.approved_at
      ) ORDER BY approval.approval_role
    ),
    '[]'::jsonb
  ), count(*)::integer
  INTO v_approvals, v_approval_count
  FROM public.match_sheet_referee_approvals AS approval
  WHERE approval.match_id = p_match_id;

  SELECT * INTO v_document
  FROM public.issued_documents AS document
  WHERE document.document_type = 'digital_match_sheet'
    AND document.source_entity_type = 'event_matches'
    AND document.source_entity_id = p_match_id
  ORDER BY document.issued_at DESC
  LIMIT 1;

  RETURN pg_catalog.jsonb_build_object(
    'status', CASE
      WHEN v_document.id IS NOT NULL THEN v_document.status
      WHEN v_match.status_code::text <> 'completed' OR v_match.finalized_at IS NULL THEN 'not_finalized'
      ELSE 'awaiting_approvals'
    END,
    'approval_count', v_approval_count,
    'approvals', v_approvals,
    'both_referees_assigned',
      v_match.referee_1_id IS NOT NULL AND v_match.referee_2_id IS NOT NULL,
    'can_approve',
      v_match.status_code::text = 'completed'
      AND v_match.finalized_at IS NOT NULL
      AND v_match.referee_1_id IS NOT NULL
      AND v_match.referee_2_id IS NOT NULL
      AND public.has_role(v_actor, 'wasit'::public.app_role)
      AND (
        v_actor IS NOT DISTINCT FROM v_match.referee_1_id
        OR v_actor IS NOT DISTINCT FROM v_match.referee_2_id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.match_sheet_referee_approvals AS approval
        WHERE approval.match_id = p_match_id
          AND approval.signer_id = v_actor
      ),
    'document_number', v_document.document_number,
    'verification_token', v_document.verification_token,
    'issued_at', v_document.issued_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_match_sheet(p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_match public.event_matches%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_snapshot jsonb;
  v_match_hash text;
  v_approval_role text;
  v_existing public.match_sheet_referee_approvals%ROWTYPE;
  v_approvals jsonb;
  v_approval_count integer;
  v_role_count integer;
  v_hash_count integer;
  v_token text;
  v_document_number text;
  v_document_snapshot jsonb;
  v_document_hash text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  SELECT * INTO v_match
  FROM public.event_matches AS match_row
  WHERE match_row.id = p_match_id
  FOR UPDATE;
  IF v_match.id IS NULL THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;
  IF v_match.status_code::text <> 'completed' OR v_match.finalized_at IS NULL THEN
    RAISE EXCEPTION 'MATCH_NOT_FINALIZED';
  END IF;
  IF v_match.referee_1_id IS NULL OR v_match.referee_2_id IS NULL THEN
    RAISE EXCEPTION 'BOTH_REFEREES_REQUIRED';
  END IF;
  IF NOT public.has_role(v_actor, 'wasit'::public.app_role) THEN
    RAISE EXCEPTION 'REFEREE_ROLE_REQUIRED';
  END IF;

  IF v_actor = v_match.referee_1_id THEN
    v_approval_role := 'referee_1';
  ELSIF v_actor = v_match.referee_2_id THEN
    v_approval_role := 'referee_2';
  ELSE
    RAISE EXCEPTION 'NOT_ASSIGNED_REFEREE_1_OR_2';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles AS profile
  WHERE profile.id = v_actor;
  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'REFEREE_PROFILE_NOT_FOUND';
  END IF;

  v_snapshot := public.build_match_sheet_public_snapshot(p_match_id);
  IF v_snapshot IS NULL THEN
    RAISE EXCEPTION 'MATCH_SNAPSHOT_NOT_AVAILABLE';
  END IF;
  IF NULLIF(pg_catalog.btrim(v_profile.full_name), '') IS NULL
    OR NULLIF(pg_catalog.btrim(v_snapshot->'officials'->0->>'name'), '') IS NULL
    OR NULLIF(pg_catalog.btrim(v_snapshot->'officials'->1->>'name'), '') IS NULL THEN
    RAISE EXCEPTION 'REFEREE_NAME_NOT_AVAILABLE';
  END IF;
  v_match_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_snapshot::text, 'UTF8'), 'sha256'),
    'hex'
  );

  SELECT * INTO v_existing
  FROM public.match_sheet_referee_approvals AS approval
  WHERE approval.match_id = p_match_id
    AND approval.approval_role = v_approval_role;
  IF v_existing.id IS NOT NULL THEN
    IF v_existing.signer_id = v_actor AND v_existing.snapshot_hash = v_match_hash THEN
      RETURN public.get_match_sheet_approval_status(p_match_id);
    END IF;
    RAISE EXCEPTION 'APPROVAL_ALREADY_RECORDED';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.match_sheet_referee_approvals AS approval
    WHERE approval.match_id = p_match_id
      AND approval.signer_id = v_actor
  ) THEN
    RAISE EXCEPTION 'REFEREE_CANNOT_APPROVE_TWICE';
  END IF;

  INSERT INTO public.match_sheet_referee_approvals (
    match_id,
    signer_id,
    approval_role,
    signer_name,
    signer_license_level,
    snapshot_hash
  ) VALUES (
    p_match_id,
    v_actor,
    v_approval_role,
    v_profile.full_name,
    v_profile.license_level::text,
    v_match_hash
  );

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, new_data, metadata)
  VALUES (
    'MATCH_SHEET_REFEREE_APPROVED',
    'event_matches',
    p_match_id,
    v_actor,
    pg_catalog.jsonb_build_object('approval_role', v_approval_role, 'signer_name', v_profile.full_name),
    pg_catalog.jsonb_build_object('snapshot_hash', v_match_hash)
  );

  SELECT count(*)::integer,
         count(DISTINCT approval.approval_role)::integer,
         count(DISTINCT approval.snapshot_hash)::integer
  INTO v_approval_count, v_role_count, v_hash_count
  FROM public.match_sheet_referee_approvals AS approval
  WHERE approval.match_id = p_match_id;

  IF v_approval_count = 2 AND v_role_count = 2 AND v_hash_count = 1 THEN
    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'role', approval.approval_role,
          'name', approval.signer_name,
          'license_level', approval.signer_license_level,
          'approved_at', approval.approved_at,
          'snapshot_hash', approval.snapshot_hash
        ) ORDER BY approval.approval_role
      ),
      '[]'::jsonb
    ) INTO v_approvals
    FROM public.match_sheet_referee_approvals AS approval
    WHERE approval.match_id = p_match_id;

    v_document_snapshot := v_snapshot || pg_catalog.jsonb_build_object(
      'match_hash', v_match_hash,
      'approvals', v_approvals
    );
    v_document_hash := pg_catalog.encode(
      extensions.digest(pg_catalog.convert_to(v_document_snapshot::text, 'UTF8'), 'sha256'),
      'hex'
    );
    v_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
    v_document_number := pg_catalog.format(
      'AFP-MATCH-%s-%s',
      pg_catalog.to_char(now(), 'YYYY'),
      pg_catalog.upper(pg_catalog.substr(v_token, 1, 10))
    );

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
      v_document_number,
      v_token,
      'digital_match_sheet',
      'event_matches',
      p_match_id,
      v_document_snapshot,
      v_document_hash,
      'issued',
      v_actor,
      now()
    );

    INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, new_data, metadata)
    VALUES (
      'MATCH_SHEET_DOCUMENT_ISSUED',
      'event_matches',
      p_match_id,
      v_actor,
      pg_catalog.jsonb_build_object('document_number', v_document_number),
      pg_catalog.jsonb_build_object('content_hash', v_document_hash)
    );
  ELSIF v_hash_count > 1 THEN
    RAISE EXCEPTION 'MATCH_SNAPSHOT_CHANGED_BETWEEN_APPROVALS';
  END IF;

  RETURN public.get_match_sheet_approval_status(p_match_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_match_sheet_document(p_verification_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_document public.issued_documents%ROWTYPE;
  v_expected_hash text;
  v_match_hash text;
  v_approval_count integer;
  v_role_count integer;
  v_hash_count integer;
BEGIN
  IF NULLIF(pg_catalog.btrim(p_verification_token), '') IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('valid', false, 'status', 'not_found', 'message', 'Dokumen tidak ditemukan.');
  END IF;

  SELECT * INTO v_document
  FROM public.issued_documents AS document
  WHERE document.verification_token = pg_catalog.btrim(p_verification_token)
    AND document.document_type = 'digital_match_sheet'
  LIMIT 1;
  IF v_document.id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('valid', false, 'status', 'not_found', 'message', 'Dokumen tidak ditemukan.');
  END IF;

  IF v_document.status = 'revoked' THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'status', 'revoked',
      'message', 'Dokumen pertandingan telah dicabut.',
      'document', pg_catalog.jsonb_build_object(
        'document_number', v_document.document_number,
        'issued_at', v_document.issued_at,
        'status', v_document.status
      )
    );
  END IF;

  v_expected_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_document.snapshot::text, 'UTF8'), 'sha256'),
    'hex'
  );
  v_match_hash := v_document.snapshot->>'match_hash';
  IF v_document.content_hash IS DISTINCT FROM v_expected_hash OR v_match_hash IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'status', 'integrity_failed',
      'message', 'Integritas lembar pertandingan gagal diverifikasi.'
    );
  END IF;
  IF pg_catalog.jsonb_typeof(v_document.snapshot->'approvals') IS DISTINCT FROM 'array' THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'status', 'integrity_failed',
      'message', 'Integritas lembar pertandingan gagal diverifikasi.'
    );
  END IF;
  IF pg_catalog.jsonb_array_length(v_document.snapshot->'approvals') <> 2 THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'status', 'integrity_failed',
      'message', 'Integritas lembar pertandingan gagal diverifikasi.'
    );
  END IF;

  SELECT count(*)::integer,
         count(DISTINCT approval.approval_role)::integer,
         count(DISTINCT approval.snapshot_hash)::integer
  INTO v_approval_count, v_role_count, v_hash_count
  FROM public.match_sheet_referee_approvals AS approval
  WHERE approval.match_id = v_document.source_entity_id
    AND approval.snapshot_hash = v_match_hash;

  IF v_approval_count <> 2 OR v_role_count <> 2 OR v_hash_count <> 1 THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'status', 'integrity_failed',
      'message', 'Persetujuan Wasit 1 dan Wasit 2 tidak dapat diverifikasi.'
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'valid', true,
    'status', 'issued',
    'message', 'Lembar pertandingan valid dan disetujui Wasit 1 serta Wasit 2.',
    'document', pg_catalog.jsonb_build_object(
      'document_number', v_document.document_number,
      'issued_at', v_document.issued_at,
      'status', v_document.status,
      'content_hash', v_document.content_hash,
      'snapshot', v_document.snapshot
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_match_sheet_approval_status(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.approve_match_sheet(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.verify_match_sheet_document(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_match_sheet_approval_status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_match_sheet(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_match_sheet_document(text) TO anon, authenticated;

COMMIT;