BEGIN;

CREATE TABLE IF NOT EXISTS public.learning_course_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  course_id uuid NOT NULL REFERENCES public.learning_courses(id) ON DELETE CASCADE,
  issued_document_id uuid REFERENCES public.issued_documents(id) ON DELETE SET NULL,
  certificate_number text,
  verification_token text,
  issued_at timestamptz,
  UNIQUE (user_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_learning_course_certificates_user
  ON public.learning_course_certificates(user_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_learning_course_certificates_token
  ON public.learning_course_certificates(verification_token);

ALTER TABLE public.learning_course_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own learning certificates readable" ON public.learning_course_certificates;
CREATE POLICY "Own learning certificates readable" ON public.learning_course_certificates
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins read learning certificates" ON public.learning_course_certificates;
CREATE POLICY "Admins read learning certificates" ON public.learning_course_certificates
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

GRANT SELECT ON public.learning_course_certificates TO authenticated;

CREATE OR REPLACE FUNCTION public.issue_learning_course_certificate_rpc(p_course_id uuid, p_content_hash text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_course public.learning_courses%ROWTYPE;
  v_completion public.learning_course_completions%ROWTYPE;
  v_certificate public.learning_course_certificates%ROWTYPE;
  v_document public.issued_documents%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_snapshot jsonb;
  v_hash text;
  v_document_number text;
  v_verification_token text;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO v_course FROM public.learning_courses WHERE id = p_course_id AND is_published = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kursus tidak ditemukan'; END IF;

  SELECT * INTO v_completion
  FROM public.learning_course_completions
  WHERE user_id = v_caller AND course_id = p_course_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kursus belum selesai'; END IF;

  SELECT * INTO v_certificate
  FROM public.learning_course_certificates
  WHERE user_id = v_caller AND course_id = p_course_id;
  IF FOUND AND v_certificate.issued_document_id IS NOT NULL THEN
    SELECT * INTO v_document FROM public.issued_documents WHERE id = v_certificate.issued_document_id;
    RETURN jsonb_build_object(
      'certificate_id', v_certificate.id,
      'document_number', v_certificate.certificate_number,
      'verification_token', v_certificate.verification_token,
      'issued_at', v_certificate.issued_at,
      'already_issued', true
    );
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_caller;
  v_snapshot := jsonb_build_object(
    'course_id', v_course.id,
    'course_title', v_course.title,
    'recipient_name', v_profile.full_name,
    'recipient_id', v_caller,
    'cpd_hours', v_course.cpd_hours,
    'cpd_points', v_course.cpd_points,
    'completed_at', v_completion.completed_at
  );

  v_document_number := public.generate_official_document_number('learning_course_certificate', EXTRACT(year FROM now())::integer);
  v_verification_token := md5(random()::text || clock_timestamp()::text || gen_random_uuid()::text);
  IF btrim(coalesce(p_content_hash, '')) = '' THEN
    RAISE EXCEPTION 'Hash konten sertifikat wajib diisi';
  END IF;
  v_hash := btrim(p_content_hash);

  INSERT INTO public.issued_documents (
    document_number, verification_token, document_type, source_entity_type,
    source_entity_id, snapshot, content_hash, status, issued_by, issued_at
  ) VALUES (
    v_document_number, v_verification_token, 'learning_course_certificate', 'learning_courses',
    p_course_id, v_snapshot, v_hash, 'issued', v_caller, now()
  ) RETURNING * INTO v_document;

  INSERT INTO public.learning_course_certificates (
    user_id, course_id, issued_document_id, certificate_number, verification_token, issued_at
  ) VALUES (
    v_caller, p_course_id, v_document.id, v_document.document_number, v_document.verification_token, v_document.issued_at
  )
  ON CONFLICT (user_id, course_id) DO UPDATE SET
    issued_document_id = EXCLUDED.issued_document_id,
    certificate_number = EXCLUDED.certificate_number,
    verification_token = EXCLUDED.verification_token,
    issued_at = EXCLUDED.issued_at
  RETURNING * INTO v_certificate;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, new_data, metadata)
  VALUES (
    'LEARNING_COURSE_CERTIFICATE_ISSUE', 'learning_course_certificates', v_certificate.id,
    v_caller, v_snapshot,
    jsonb_build_object('document_number', v_document_number, 'verification_token', v_verification_token)
  );

  RETURN jsonb_build_object(
    'certificate_id', v_certificate.id,
    'document_number', v_document.document_number,
    'verification_token', v_document.verification_token,
    'issued_at', v_document.issued_at,
    'already_issued', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.learning_cpd_compliance_rpc(p_kabupaten_kota_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_year integer := EXTRACT(year FROM now())::integer;
  v_rows jsonb;
  v_total_referees integer;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(v_caller) THEN RAISE EXCEPTION 'Hanya Admin yang dapat melihat laporan kepatuhan CPD'; END IF;

  SELECT coalesce(jsonb_agg(row_data ORDER BY afk_name, full_name), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      p.id,
      p.full_name,
      kk.name AS afk_name,
      coalesce(sum(e.cpd_hours) FILTER (WHERE extract(year from e.activity_date) = v_year), 0)::numeric AS cpd_hours,
      coalesce(sum(e.cpd_points) FILTER (WHERE extract(year from e.activity_date) = v_year), 0)::numeric AS cpd_points,
      (SELECT count(*) FROM public.learning_course_completions cc WHERE cc.user_id = p.id) AS completed_courses,
      (SELECT count(*) FROM public.learning_course_certificates lc WHERE lc.user_id = p.id AND lc.issued_document_id IS NOT NULL) AS certificates,
      jsonb_build_object(
        'id', p.id,
        'full_name', p.full_name,
        'afk_name', kk.name,
        'cpd_hours', coalesce(sum(e.cpd_hours) FILTER (WHERE extract(year from e.activity_date) = v_year), 0)::numeric,
        'cpd_points', coalesce(sum(e.cpd_points) FILTER (WHERE extract(year from e.activity_date) = v_year), 0)::numeric,
        'completed_courses', (SELECT count(*) FROM public.learning_course_completions cc WHERE cc.user_id = p.id),
        'certificates', (SELECT count(*) FROM public.learning_course_certificates lc WHERE lc.user_id = p.id AND lc.issued_document_id IS NOT NULL)
      ) AS row_data
    FROM public.profiles p
    LEFT JOIN public.kabupaten_kota kk ON kk.id = p.kabupaten_kota_id
    LEFT JOIN public.learning_cpd_entries e ON e.user_id = p.id
    WHERE p.requested_role = 'wasit'
      AND (p_kabupaten_kota_id IS NULL OR p.kabupaten_kota_id = p_kabupaten_kota_id)
    GROUP BY p.id, p.full_name, kk.name
  ) compliance;

  SELECT count(*) INTO v_total_referees
  FROM public.profiles p
  WHERE p.requested_role = 'wasit'
    AND (p_kabupaten_kota_id IS NULL OR p.kabupaten_kota_id = p_kabupaten_kota_id);

  RETURN jsonb_build_object(
    'year', v_year,
    'total_referees', v_total_referees,
    'rows', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.issue_learning_course_certificate_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_learning_course_certificate_rpc(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.learning_cpd_compliance_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.learning_cpd_compliance_rpc(uuid) TO authenticated;

COMMIT;
