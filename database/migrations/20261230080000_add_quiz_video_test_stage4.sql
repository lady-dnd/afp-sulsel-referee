BEGIN;

-- Stage 4: YouTube/Vimeo Video Test management.
-- YouTube/Vimeo remain external embed sources; no MP4 upload is introduced.

CREATE OR REPLACE FUNCTION public.quiz_create_video_asset_rpc(
  p_code text,
  p_title text,
  p_description text,
  p_sport text,
  p_provider text,
  p_embed_url text,
  p_external_id text,
  p_thumbnail_url text,
  p_match_reference text,
  p_lotg_reference text,
  p_video_category text,
  p_difficulty text,
  p_duration_seconds integer,
  p_start_seconds integer,
  p_end_seconds integer,
  p_seek_policy text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_asset public.video_test_assets%ROWTYPE;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF btrim(coalesce(p_code,''))='' OR btrim(coalesce(p_title,''))='' THEN RAISE EXCEPTION 'Code and title are required'; END IF;
  IF p_sport NOT IN ('football','futsal') THEN RAISE EXCEPTION 'Invalid sport category'; END IF;
  IF p_provider NOT IN ('youtube','vimeo') THEN RAISE EXCEPTION 'Provider must be youtube or vimeo'; END IF;
  IF btrim(coalesce(p_embed_url,''))='' THEN RAISE EXCEPTION 'Embed URL is required'; END IF;
  IF p_provider='youtube' AND p_embed_url NOT LIKE 'https://www.youtube.com/embed/%' AND p_embed_url NOT LIKE 'https://youtube.com/embed/%' THEN
    RAISE EXCEPTION 'YouTube embed URL must use youtube.com/embed';
  END IF;
  IF p_provider='vimeo' AND p_embed_url NOT LIKE 'https://player.vimeo.com/video/%' THEN
    RAISE EXCEPTION 'Vimeo embed URL must use player.vimeo.com/video';
  END IF;
  IF p_difficulty NOT IN ('easy','medium','hard','expert') THEN RAISE EXCEPTION 'Invalid difficulty'; END IF;
  IF p_seek_policy NOT IN ('free','restricted','no_seek') THEN RAISE EXCEPTION 'Invalid seek policy'; END IF;
  IF coalesce(p_start_seconds,0)<0 THEN RAISE EXCEPTION 'Start timestamp cannot be negative'; END IF;
  IF p_end_seconds IS NOT NULL AND p_end_seconds<=coalesce(p_start_seconds,0) THEN RAISE EXCEPTION 'End timestamp must be after start timestamp'; END IF;

  INSERT INTO public.video_test_assets(
    code,title,description,sport,provider,external_id,embed_url,thumbnail_url,
    match_reference,lotg_reference,video_category,difficulty,duration_seconds,
    start_seconds,end_seconds,seek_policy,publication_status,created_by
  ) VALUES (
    upper(btrim(p_code)),btrim(p_title),nullif(btrim(coalesce(p_description,'')),''),p_sport,p_provider,
    nullif(btrim(coalesce(p_external_id,'')),''),btrim(p_embed_url),nullif(btrim(coalesce(p_thumbnail_url,'')),''),
    nullif(btrim(coalesce(p_match_reference,'')),''),nullif(btrim(coalesce(p_lotg_reference,'')),''),
    nullif(btrim(coalesce(p_video_category,'')),''),p_difficulty,p_duration_seconds,
    coalesce(p_start_seconds,0),p_end_seconds,p_seek_policy,'draft',v_actor
  ) RETURNING * INTO v_asset;

  RETURN jsonb_build_object('success',true,'id',v_asset.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_update_video_asset_rpc(
  p_asset_id uuid,
  p_title text,
  p_description text,
  p_embed_url text,
  p_external_id text,
  p_thumbnail_url text,
  p_match_reference text,
  p_lotg_reference text,
  p_video_category text,
  p_difficulty text,
  p_duration_seconds integer,
  p_start_seconds integer,
  p_end_seconds integer,
  p_seek_policy text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid:=auth.uid(); v_asset public.video_test_assets%ROWTYPE;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_asset FROM public.video_test_assets WHERE id=p_asset_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Video asset not found'; END IF;
  IF coalesce(p_start_seconds,0)<0 THEN RAISE EXCEPTION 'Start timestamp cannot be negative'; END IF;
  IF p_end_seconds IS NOT NULL AND p_end_seconds<=coalesce(p_start_seconds,0) THEN RAISE EXCEPTION 'End timestamp must be after start timestamp'; END IF;

  UPDATE public.video_test_assets SET
    title=btrim(p_title),description=nullif(btrim(coalesce(p_description,'')),''),embed_url=btrim(p_embed_url),
    external_id=nullif(btrim(coalesce(p_external_id,'')),''),thumbnail_url=nullif(btrim(coalesce(p_thumbnail_url,'')),''),
    match_reference=nullif(btrim(coalesce(p_match_reference,'')),''),lotg_reference=nullif(btrim(coalesce(p_lotg_reference,'')),''),
    video_category=nullif(btrim(coalesce(p_video_category,'')),''),difficulty=p_difficulty,
    duration_seconds=p_duration_seconds,start_seconds=coalesce(p_start_seconds,0),end_seconds=p_end_seconds,
    seek_policy=p_seek_policy,updated_at=now()
  WHERE id=p_asset_id;

  RETURN jsonb_build_object('success',true,'id',p_asset_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_publish_video_asset_rpc(p_asset_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  UPDATE public.video_test_assets SET publication_status='published',updated_at=now()
  WHERE id=p_asset_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Video asset not found'; END IF;
  RETURN jsonb_build_object('success',true,'id',p_asset_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_archive_video_asset_rpc(p_asset_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  UPDATE public.video_test_assets SET publication_status='archived',updated_at=now()
  WHERE id=p_asset_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Video asset not found'; END IF;
  RETURN jsonb_build_object('success',true,'id',p_asset_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_create_video_question_rpc(
  p_code text,
  p_title text,
  p_description text,
  p_sport text,
  p_lotg_law text,
  p_rule_edition text,
  p_category_id uuid,
  p_question_category text,
  p_difficulty text,
  p_content text,
  p_explanation text,
  p_reference_material text,
  p_video_asset_id uuid,
  p_options jsonb,
  p_is_subjective boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid:=auth.uid();
  v_question public.quiz_questions%ROWTYPE;
  v_asset public.video_test_assets%ROWTYPE;
  v_option jsonb;
  v_correct_count integer:=0;
  v_index integer:=0;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_asset FROM public.video_test_assets WHERE id=p_video_asset_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Video asset not found'; END IF;
  IF btrim(coalesce(p_code,''))='' OR btrim(coalesce(p_title,''))='' OR btrim(coalesce(p_content,''))='' THEN
    RAISE EXCEPTION 'Code, title, and content are required';
  END IF;

  INSERT INTO public.quiz_questions(
    code,title,description,sport,lotg_law,rule_edition,category_id,question_category,
    question_type,difficulty,content,explanation,reference_material,is_subjective,
    publication_status,video_asset_id,created_by,updated_by
  ) VALUES (
    upper(btrim(p_code)),btrim(p_title),nullif(btrim(coalesce(p_description,'')),''),p_sport,
    nullif(btrim(coalesce(p_lotg_law,'')),''),nullif(btrim(coalesce(p_rule_edition,'')),''),p_category_id,
    nullif(btrim(coalesce(p_question_category,'')),''),'video_test',p_difficulty,btrim(p_content),
    nullif(btrim(coalesce(p_explanation,'')),''),nullif(btrim(coalesce(p_reference_material,'')),''),
    coalesce(p_is_subjective,false),'draft',p_video_asset_id,v_actor,v_actor
  ) RETURNING * INTO v_question;

  FOR v_option IN SELECT * FROM jsonb_array_elements(coalesce(p_options,'[]'::jsonb)) LOOP
    v_index:=v_index+1;
    IF btrim(coalesce(v_option->>'option_text',''))='' THEN RAISE EXCEPTION 'Option text is required'; END IF;
    IF coalesce((v_option->>'is_correct')::boolean,false) THEN v_correct_count:=v_correct_count+1; END IF;
    INSERT INTO public.quiz_question_options(question_id,option_key,option_text,is_correct,sort_order)
    VALUES(v_question.id,coalesce(nullif(btrim(v_option->>'option_key'),''),chr(64+v_index)),btrim(v_option->>'option_text'),coalesce((v_option->>'is_correct')::boolean,false),v_index);
  END LOOP;

  IF NOT p_is_subjective AND v_correct_count<>1 THEN RAISE EXCEPTION 'Objective video questions require exactly one correct option'; END IF;

  RETURN jsonb_build_object('success',true,'id',v_question.id);
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_create_video_asset_rpc(text,text,text,text,text,text,text,text,text,text,text,text,integer,integer,integer,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_update_video_asset_rpc(uuid,text,text,text,text,text,text,text,text,text,integer,integer,integer,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_publish_video_asset_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_archive_video_asset_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_create_video_question_rpc(text,text,text,text,text,text,uuid,text,text,text,text,text,uuid,jsonb,boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.quiz_create_video_asset_rpc(text,text,text,text,text,text,text,text,text,text,text,text,integer,integer,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_update_video_asset_rpc(uuid,text,text,text,text,text,text,text,text,text,integer,integer,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_publish_video_asset_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_archive_video_asset_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_create_video_question_rpc(text,text,text,text,text,text,uuid,text,text,text,text,text,uuid,jsonb,boolean) TO authenticated;

COMMIT;
