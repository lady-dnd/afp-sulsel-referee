BEGIN;

-- Stage 3: LOTG question-bank administration. Stage 2 foundation is a dependency.

CREATE OR REPLACE FUNCTION public.quiz_create_question_rpc(
  p_code text,
  p_title text,
  p_description text,
  p_sport text,
  p_lotg_law text,
  p_rule_edition text,
  p_category_id uuid,
  p_question_category text,
  p_question_type text,
  p_difficulty text,
  p_content text,
  p_explanation text,
  p_reference_material text,
  p_is_subjective boolean DEFAULT false,
  p_options jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_question public.quiz_questions%ROWTYPE;
  v_option jsonb;
  v_correct_count integer := 0;
  v_index integer := 0;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF btrim(coalesce(p_code,'')) = '' OR btrim(coalesce(p_title,'')) = '' OR btrim(coalesce(p_content,'')) = '' THEN
    RAISE EXCEPTION 'Code, title, and content are required';
  END IF;
  IF p_sport NOT IN ('football','futsal') THEN RAISE EXCEPTION 'Invalid sport category'; END IF;
  IF p_question_type NOT IN ('single_select','multiple_select','true_false','case_study','scenario_based','video_test') THEN
    RAISE EXCEPTION 'Invalid question type';
  END IF;
  IF p_difficulty NOT IN ('easy','medium','hard','expert') THEN RAISE EXCEPTION 'Invalid difficulty'; END IF;

  INSERT INTO public.quiz_questions(
    code,title,description,sport,lotg_law,rule_edition,category_id,question_category,
    question_type,difficulty,content,explanation,reference_material,is_subjective,
    publication_status,created_by,updated_by
  ) VALUES (
    upper(btrim(p_code)),btrim(p_title),nullif(btrim(coalesce(p_description,'')),''),p_sport,
    nullif(btrim(coalesce(p_lotg_law,'')),''),nullif(btrim(coalesce(p_rule_edition,'')),''),p_category_id,
    nullif(btrim(coalesce(p_question_category,'')),''),p_question_type,p_difficulty,btrim(p_content),
    nullif(btrim(coalesce(p_explanation,'')),''),nullif(btrim(coalesce(p_reference_material,'')),''),
    coalesce(p_is_subjective,false),'draft',v_actor,v_actor
  ) RETURNING * INTO v_question;

  IF p_question_type IN ('single_select','multiple_select','true_false') THEN
    FOR v_option IN SELECT * FROM jsonb_array_elements(coalesce(p_options,'[]'::jsonb)) LOOP
      v_index := v_index + 1;
      IF btrim(coalesce(v_option->>'option_text','')) = '' THEN RAISE EXCEPTION 'Option text is required'; END IF;
      IF coalesce((v_option->>'is_correct')::boolean,false) THEN v_correct_count := v_correct_count + 1; END IF;
      INSERT INTO public.quiz_question_options(question_id,option_key,option_text,is_correct,sort_order)
      VALUES (v_question.id,
              coalesce(nullif(btrim(v_option->>'option_key'),''), chr(64 + v_index)),
              btrim(v_option->>'option_text'),
              coalesce((v_option->>'is_correct')::boolean,false),v_index);
    END LOOP;

    IF p_question_type = 'single_select' AND v_correct_count <> 1 THEN RAISE EXCEPTION 'Single select requires exactly one correct option'; END IF;
    IF p_question_type = 'multiple_select' AND v_correct_count < 1 THEN RAISE EXCEPTION 'Multiple select requires at least one correct option'; END IF;
    IF p_question_type = 'true_false' AND v_correct_count <> 1 THEN RAISE EXCEPTION 'True/false requires exactly one correct option'; END IF;
  END IF;

  RETURN jsonb_build_object('success',true,'id',v_question.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_update_question_rpc(
  p_question_id uuid,
  p_title text,
  p_description text,
  p_lotg_law text,
  p_rule_edition text,
  p_category_id uuid,
  p_question_category text,
  p_difficulty text,
  p_content text,
  p_explanation text,
  p_reference_material text,
  p_options jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_question public.quiz_questions%ROWTYPE;
  v_option jsonb;
  v_correct_count integer := 0;
  v_index integer := 0;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_question FROM public.quiz_questions WHERE id = p_question_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;

  UPDATE public.quiz_questions SET
    title=btrim(p_title),
    description=nullif(btrim(coalesce(p_description,'')),''),
    lotg_law=nullif(btrim(coalesce(p_lotg_law,'')),''),
    rule_edition=nullif(btrim(coalesce(p_rule_edition,'')),''),
    category_id=p_category_id,
    question_category=nullif(btrim(coalesce(p_question_category,'')),''),
    difficulty=p_difficulty,
    content=btrim(p_content),
    explanation=nullif(btrim(coalesce(p_explanation,'')),''),
    reference_material=nullif(btrim(coalesce(p_reference_material,'')),''),
    publication_status=CASE WHEN publication_status='published' THEN 'draft' ELSE publication_status END,
    version=CASE WHEN publication_status='published' THEN version+1 ELSE version END,
    updated_by=v_actor,
    updated_at=now()
  WHERE id=p_question_id
  RETURNING * INTO v_question;

  IF p_options IS NOT NULL AND v_question.question_type IN ('single_select','multiple_select','true_false') THEN
    DELETE FROM public.quiz_question_options WHERE question_id=p_question_id;
    FOR v_option IN SELECT * FROM jsonb_array_elements(p_options) LOOP
      v_index:=v_index+1;
      IF btrim(coalesce(v_option->>'option_text',''))='' THEN RAISE EXCEPTION 'Option text is required'; END IF;
      IF coalesce((v_option->>'is_correct')::boolean,false) THEN v_correct_count:=v_correct_count+1; END IF;
      INSERT INTO public.quiz_question_options(question_id,option_key,option_text,is_correct,sort_order)
      VALUES(p_question_id,coalesce(nullif(btrim(v_option->>'option_key'),''),chr(64+v_index)),btrim(v_option->>'option_text'),coalesce((v_option->>'is_correct')::boolean,false),v_index);
    END LOOP;
    IF v_question.question_type='single_select' AND v_correct_count<>1 THEN RAISE EXCEPTION 'Single select requires exactly one correct option'; END IF;
    IF v_question.question_type='multiple_select' AND v_correct_count<1 THEN RAISE EXCEPTION 'Multiple select requires at least one correct option'; END IF;
    IF v_question.question_type='true_false' AND v_correct_count<>1 THEN RAISE EXCEPTION 'True/false requires exactly one correct option'; END IF;
  END IF;

  RETURN jsonb_build_object('success',true,'id',v_question.id,'version',v_question.version);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_duplicate_question_rpc(p_question_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_source public.quiz_questions%ROWTYPE;
  v_copy public.quiz_questions%ROWTYPE;
  v_suffix text;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_source FROM public.quiz_questions WHERE id=p_question_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;
  v_suffix := upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

  INSERT INTO public.quiz_questions(
    code,title,description,sport,lotg_law,rule_edition,category_id,question_category,
    question_type,difficulty,content,explanation,reference_material,is_subjective,
    publication_status,video_asset_id,created_by,updated_by
  ) VALUES (
    v_source.code||'-'||v_suffix,v_source.title||' (Copy)',v_source.description,v_source.sport,
    v_source.lotg_law,v_source.rule_edition,v_source.category_id,v_source.question_category,
    v_source.question_type,v_source.difficulty,v_source.content,v_source.explanation,
    v_source.reference_material,v_source.is_subjective,'draft',v_source.video_asset_id,v_actor,v_actor
  ) RETURNING * INTO v_copy;

  INSERT INTO public.quiz_question_options(question_id,option_key,option_text,is_correct,sort_order)
  SELECT v_copy.id,option_key,option_text,is_correct,sort_order
  FROM public.quiz_question_options WHERE question_id=p_question_id;

  INSERT INTO public.quiz_question_media(question_id,media_type,source_url,storage_path,thumbnail_url,alt_text,caption,sort_order)
  SELECT v_copy.id,media_type,source_url,storage_path,thumbnail_url,alt_text,caption,sort_order
  FROM public.quiz_question_media WHERE question_id=p_question_id;

  RETURN jsonb_build_object('success',true,'id',v_copy.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_publish_question_rpc(p_question_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_question public.quiz_questions%ROWTYPE;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_question FROM public.quiz_questions WHERE id=p_question_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;

  IF v_question.question_type IN ('single_select','multiple_select','true_false') THEN
    IF NOT EXISTS (SELECT 1 FROM public.quiz_question_options WHERE question_id=p_question_id) THEN
      RAISE EXCEPTION 'Published questions require answer options';
    END IF;
  END IF;

  INSERT INTO public.quiz_question_versions(question_id,version,snapshot,published_by,published_at)
  VALUES(p_question_id,v_question.version,
    jsonb_build_object(
      'question',to_jsonb(v_question),
      'options',(SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.sort_order),'[]'::jsonb) FROM public.quiz_question_options o WHERE o.question_id=p_question_id),
      'media',(SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.sort_order),'[]'::jsonb) FROM public.quiz_question_media m WHERE m.question_id=p_question_id)
    ),v_actor,now())
  ON CONFLICT (question_id,version) DO UPDATE SET snapshot=EXCLUDED.snapshot,published_by=EXCLUDED.published_by,published_at=EXCLUDED.published_at;

  UPDATE public.quiz_questions SET publication_status='published',updated_by=v_actor,updated_at=now()
  WHERE id=p_question_id;

  RETURN jsonb_build_object('success',true,'id',p_question_id,'version',v_question.version);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_archive_question_rpc(p_question_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  UPDATE public.quiz_questions SET publication_status='archived',updated_by=v_actor,updated_at=now()
  WHERE id=p_question_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;
  RETURN jsonb_build_object('success',true,'id',p_question_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_bulk_import_questions_rpc(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_row jsonb;
  v_created integer := 0;
  v_result jsonb;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'CSV rows must be a JSON array'; END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    SELECT public.quiz_create_question_rpc(
      v_row->>'code',v_row->>'title',v_row->>'description',v_row->>'sport',v_row->>'lotg_law',
      v_row->>'rule_edition',nullif(v_row->>'category_id','')::uuid,v_row->>'question_category',
      v_row->>'question_type',coalesce(v_row->>'difficulty','medium'),v_row->>'content',
      v_row->>'explanation',v_row->>'reference_material',coalesce((v_row->>'is_subjective')::boolean,false),
      coalesce(v_row->'options','[]'::jsonb)
    ) INTO v_result;
    v_created := v_created + 1;
  END LOOP;

  RETURN jsonb_build_object('success',true,'created',v_created);
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_create_question_rpc(text,text,text,text,text,text,uuid,text,text,text,text,text,text,boolean,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_update_question_rpc(uuid,text,text,text,text,uuid,text,text,text,text,text,jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_duplicate_question_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_publish_question_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_archive_question_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_bulk_import_questions_rpc(jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.quiz_create_question_rpc(text,text,text,text,text,text,uuid,text,text,text,text,text,text,boolean,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_update_question_rpc(uuid,text,text,text,text,uuid,text,text,text,text,text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_duplicate_question_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_publish_question_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_archive_question_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_bulk_import_questions_rpc(jsonb) TO authenticated;

COMMIT;
