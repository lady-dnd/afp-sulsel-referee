BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.quiz_publish_package_rpc(p_package_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_question_count integer;
  v_lotg_count integer;
  v_video_count integer;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.quiz_packages WHERE id = p_package_id) THEN RAISE EXCEPTION 'Package not found'; END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE q.question_type <> 'video_test'),
    count(*) FILTER (WHERE q.question_type = 'video_test')
  INTO v_question_count, v_lotg_count, v_video_count
  FROM public.quiz_package_questions pq
  JOIN public.quiz_questions q ON q.id = pq.question_id
  WHERE pq.package_id = p_package_id
    AND q.publication_status = 'published';

  IF v_question_count < 2 THEN RAISE EXCEPTION 'Package must contain published LOTG and Video Test questions'; END IF;
  IF v_lotg_count < 1 THEN RAISE EXCEPTION 'Package must contain at least one published LOTG question'; END IF;
  IF v_video_count < 1 THEN RAISE EXCEPTION 'Package must contain at least one published Video Test question'; END IF;

  UPDATE public.quiz_packages
  SET publication_status = 'published', updated_at = now()
  WHERE id = p_package_id;

  RETURN jsonb_build_object(
    'success', true,
    'id', p_package_id,
    'question_count', v_question_count,
    'lotg_count', v_lotg_count,
    'video_count', v_video_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_publish_package_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_publish_package_rpc(uuid) TO authenticated;

COMMIT;
