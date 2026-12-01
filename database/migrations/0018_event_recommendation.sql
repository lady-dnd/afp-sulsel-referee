-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on public.events, public.issued_documents, public.is_admin(uuid), and existing official-document RPCs.
-- Adds applicant identity and a public token-based document-verification response.
-- Backup/restore, RLS matrix, and reviewer approval are required before application.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS applicant_name text,
  ADD COLUMN IF NOT EXISTS applicant_phone text,
  ADD COLUMN IF NOT EXISTS applicant_email text,
  ADD COLUMN IF NOT EXISTS applicant_organization text,
  ADD COLUMN IF NOT EXISTS recommendation_token text,
  ADD COLUMN IF NOT EXISTS recommendation_number text;

CREATE INDEX IF NOT EXISTS idx_events_recommendation_token
  ON public.events (recommendation_token);

CREATE UNIQUE INDEX IF NOT EXISTS idx_issued_documents_one_event_recommendation
  ON public.issued_documents (source_entity_id)
  WHERE document_type = 'event_recommendation'
    AND source_entity_type = 'events';

CREATE OR REPLACE FUNCTION public.generate_official_document_number(
  p_document_type text,
  p_year integer DEFAULT EXTRACT(year FROM now())::integer
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prefix text;
  v_sequence bigint;
BEGIN
  IF lower(btrim(coalesce(p_document_type, ''))) = 'event_recommendation' THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.generate_official_document_number:event_recommendation'),
      p_year
    );

    SELECT coalesce(max((pg_catalog.regexp_match(document_number, '^AFP-SULSEL/REK-EVENT/[0-9]{4}/([0-9]+)$'))[1]::bigint), 0) + 1
      INTO v_sequence
      FROM public.issued_documents
      WHERE document_type = 'event_recommendation'
        AND document_number ~ '^AFP-SULSEL/REK-EVENT/[0-9]{4}/[0-9]+$';

    RETURN pg_catalog.format(
      'AFP-SULSEL/REK-EVENT/%s/%s',
      p_year,
      pg_catalog.lpad(v_sequence::text, 6, '0')
    );
  END IF;

  v_prefix := upper(pg_catalog.regexp_replace(coalesce(p_document_type, 'DOCUMENT'), '[^a-zA-Z0-9]+', '-', 'g'));
  SELECT coalesce(max(split_part(document_number, '-', 3)::bigint), 0) + 1
    INTO v_sequence
    FROM public.issued_documents
    WHERE document_number LIKE v_prefix || '-' || p_year || '-%';

  RETURN pg_catalog.format('%s-%s-%s', v_prefix, p_year, pg_catalog.lpad(v_sequence::text, 6, '0'));
END;
$$;

REVOKE ALL ON FUNCTION public.generate_official_document_number(text, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.generate_official_document_number(text, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_official_document(p_verification_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_document public.issued_documents;
  v_public_snapshot jsonb;
BEGIN
  IF NULLIF(btrim(p_verification_token), '') IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'status', 'not_found', 'message', 'Dokumen tidak ditemukan.');
  END IF;

  SELECT d.*
    INTO v_document
    FROM public.issued_documents AS d
    WHERE d.verification_token = btrim(p_verification_token)
    LIMIT 1;

  IF v_document.id IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'status', 'not_found', 'message', 'Dokumen tidak ditemukan.');
  END IF;

  v_public_snapshot := v_document.snapshot - 'applicant_phone' - 'applicant_email';

  IF v_document.status = 'revoked' THEN
    RETURN jsonb_build_object(
      'valid', false,
      'status', 'revoked',
      'message', 'Dokumen telah dicabut.',
      'document', jsonb_build_object(
        'id', v_document.id,
        'document_number', v_document.document_number,
        'document_type', v_document.document_type,
        'issued_at', v_document.issued_at,
        'status', v_document.status,
        'content_hash', v_document.content_hash,
        'snapshot', v_public_snapshot
      )
    );
  END IF;

  IF v_document.content_hash IS NULL OR length(btrim(v_document.content_hash)) = 0 THEN
    RETURN jsonb_build_object(
      'valid', false,
      'status', 'integrity_failed',
      'message', 'Integritas dokumen gagal diverifikasi.',
      'document', jsonb_build_object(
        'id', v_document.id,
        'document_number', v_document.document_number,
        'document_type', v_document.document_type,
        'issued_at', v_document.issued_at,
        'status', v_document.status,
        'content_hash', v_document.content_hash,
        'snapshot', v_public_snapshot
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'status', 'issued',
    'message', 'Dokumen valid dan diterbitkan secara resmi.',
    'document', jsonb_build_object(
      'id', v_document.id,
      'document_number', v_document.document_number,
      'document_type', v_document.document_type,
      'issued_at', v_document.issued_at,
      'status', v_document.status,
      'content_hash', v_document.content_hash,
      'snapshot', v_public_snapshot
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_official_document(text) FROM public;
GRANT EXECUTE ON FUNCTION public.verify_official_document(text) TO anon, authenticated;

DROP POLICY IF EXISTS "Event creators can view their event issued documents" ON public.issued_documents;
CREATE POLICY "Event creators can view their event issued documents"
  ON public.issued_documents
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = issued_by
    OR public.is_admin((SELECT auth.uid()))
    OR (
      source_entity_type = 'events'
      AND EXISTS (
        SELECT 1
        FROM public.events AS e
        WHERE e.id = issued_documents.source_entity_id
          AND e.created_by = (SELECT auth.uid())
      )
    )
  );

COMMIT;