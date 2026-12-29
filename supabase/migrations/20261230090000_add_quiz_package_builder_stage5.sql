BEGIN;

-- Stage 5: quiz package builder and question distribution.
-- Grants are additive and RLS remains the authorization boundary.

GRANT SELECT ON public.quiz_questions, public.quiz_question_options,
  public.quiz_question_media, public.quiz_question_versions,
  public.video_test_assets, public.quiz_packages, public.quiz_package_questions
TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_create_package_rpc(
  p_code text,
  p_title text,
  p_description text,
  p_sport text,
  p_competency_level text,
  p_duration_minutes integer,
  p_passing_score numeric,
  p_max_attempts integer,
  p_randomize_questions boolean,
  p_randomize_answers boolean,
  p_answer_review_mode text,
  p_start_at timestamptz,
  p_end_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_package public.quiz_packages%ROWTYPE;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF btrim(coalesce(p_code,''))='' OR btrim(coalesce(p_title,''))='' THEN RAISE EXCEPTION 'Code and title are required'; END IF;
  IF p_sport NOT IN ('football','futsal') THEN RAISE EXCEPTION 'Invalid sport category'; END IF;
  IF p_passing_score IS NULL OR p_passing_score < 0 OR p_passing_score > 100 THEN RAISE EXCEPTION 'Passing score must be between 0 and 100'; END IF;
  IF p_duration_minutes IS NOT NULL AND p_duration_minutes < 1 THEN RAISE EXCEPTION 'Duration must be at least one minute'; END IF;
  IF p_max_attempts IS NOT NULL AND p_max_attempts < 1 THEN RAISE EXCEPTION 'Maximum attempts must be at least one'; END IF;
  IF p_answer_review_mode NOT IN ('none','after_submission','after_end') THEN RAISE EXCEPTION 'Invalid answer review mode'; END IF;
  IF p_start_at IS NOT NULL AND p_end_at IS NOT NULL AND p_end_at < p_start_at THEN RAISE EXCEPTION 'End date must be after start date'; END IF;

  INSERT INTO public.quiz_packages(
    code,title,description,sport,competency_level,duration_minutes,passing_score,max_attempts,
    randomize_questions,randomize_answers,answer_review_mode,start_at,end_at,
    publication_status,created_by
  ) VALUES (
    upper(btrim(p_code)),btrim(p_title),nullif(btrim(coalesce(p_description,'')),''),p_sport,
    nullif(btrim(coalesce(p_competency_level,'')),''),p_duration_minutes,p_passing_score,p_max_attempts,
    coalesce(p_randomize_questions,false),coalesce(p_randomize_answers,false),p_answer_review_mode,
    p_start_at,p_end_at,'draft',v_actor
  ) RETURNING * INTO v_package;

  RETURN jsonb_build_object('success',true,'id',v_package.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_update_package_rpc(
  p_package_id uuid,
  p_title text,
  p_description text,
  p_competency_level text,
  p_duration_minutes integer,
  p_passing_score numeric,
  p_max_attempts integer,
  p_randomize_questions boolean,
  p_randomize_answers boolean,
  p_answer_review_mode text,
  p_start_at timestamptz,
  p_end_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_package public.quiz_packages%ROWTYPE;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_package FROM public.quiz_packages WHERE id=p_package_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package not found'; END IF;
  IF p_passing_score IS NULL OR p_passing_score < 0 OR p_passing_score > 100 THEN RAISE EXCEPTION 'Passing score must be between 0 and 100'; END IF;
  IF p_duration_minutes IS NOT NULL AND p_duration_minutes < 1 THEN RAISE EXCEPTION 'Duration must be at least one minute'; END IF;
  IF p_max_attempts IS NOT NULL AND p_max_attempts < 1 THEN RAISE EXCEPTION 'Maximum attempts must be at least one'; END IF;
  IF p_answer_review_mode NOT IN ('none','after_submission','after_end') THEN RAISE EXCEPTION 'Invalid answer review mode'; END IF;
  IF p_start_at IS NOT NULL AND p_end_at IS NOT NULL AND p_end_at < p_start_at THEN RAISE EXCEPTION 'End date must be after start date'; END IF;

  UPDATE public.quiz_packages SET
    title=btrim(p_title),description=nullif(btrim(coalesce(p_description,'')),''),
    competency_level=nullif(btrim(coalesce(p_competency_level,'')),''),duration_minutes=p_duration_minutes,
    passing_score=p_passing_score,max_attempts=p_max_attempts,
    randomize_questions=coalesce(p_randomize_questions,false),randomize_answers=coalesce(p_randomize_answers,false),
    answer_review_mode=p_answer_review_mode,start_at=p_start_at,end_at=p_end_at,
    publication_status=CASE WHEN publication_status='published' THEN 'draft' ELSE publication_status END,
    updated_at=now()
  WHERE id=p_package_id;

  RETURN jsonb_build_object('success',true,'id',p_package_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_set_package_questions_rpc(p_package_id uuid,p_questions jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_package public.quiz_packages%ROWTYPE;
  v_row jsonb;
  v_sort integer := 0;
  v_question public.quiz_questions%ROWTYPE;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_package FROM public.quiz_packages WHERE id=p_package_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package not found'; END IF;
  IF p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array' THEN RAISE EXCEPTION 'Questions must be a JSON array'; END IF;

  DELETE FROM public.quiz_package_questions WHERE package_id=p_package_id;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_questions) LOOP
    v_sort := v_sort + 1;
    SELECT * INTO v_question FROM public.quiz_questions WHERE id=(v_row->>'question_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;
    IF v_question.publication_status <> 'published' THEN RAISE EXCEPTION 'Only published questions can be added to a package'; END IF;
    IF v_question.sport <> v_package.sport THEN RAISE EXCEPTION 'Question sport must match package sport'; END IF;

    INSERT INTO public.quiz_package_questions(package_id,question_id,sort_order,points,required)
    VALUES(p_package_id,v_question.id,v_sort,
      CASE WHEN coalesce((v_row->>'points')::numeric,0)>0 THEN (v_row->>'points')::numeric ELSE 1 END,
      coalesce((v_row->>'required')::boolean,true));
  END LOOP;

  RETURN jsonb_build_object('success',true,'question_count',v_sort);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_publish_package_rpc(p_package_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_count integer;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.quiz_packages WHERE id=p_package_id) THEN RAISE EXCEPTION 'Package not found'; END IF;

  SELECT count(*) INTO v_count FROM public.quiz_package_questions WHERE package_id=p_package_id;
  IF v_count < 1 THEN RAISE EXCEPTION 'Package must contain at least one published question'; END IF;

  UPDATE public.quiz_packages SET publication_status='published',updated_at=now() WHERE id=p_package_id;
  RETURN jsonb_build_object('success',true,'id',p_package_id,'question_count',v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_archive_package_rpc(p_package_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid := auth.uid();
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  UPDATE public.quiz_packages SET publication_status='archived',updated_at=now() WHERE id=p_package_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package not found'; END IF;
  RETURN jsonb_build_object('success',true,'id',p_package_id);
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_create_package_rpc(text,text,text,text,text,integer,numeric,integer,boolean,boolean,text,timestamptz,timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_update_package_rpc(uuid,text,text,text,integer,numeric,integer,boolean,boolean,text,timestamptz,timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_set_package_questions_rpc(uuid,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_publish_package_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_archive_package_rpc(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.quiz_create_package_rpc(text,text,text,text,text,integer,numeric,integer,boolean,boolean,text,timestamptz,timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_update_package_rpc(uuid,text,text,text,integer,numeric,integer,boolean,boolean,text,timestamptz,timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_set_package_questions_rpc(uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_publish_package_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_archive_package_rpc(uuid) TO authenticated;

COMMIT;
