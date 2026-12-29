BEGIN;

-- Stage 6: assignment management, assigned examination, answer persistence, and server-side scoring.

CREATE OR REPLACE FUNCTION public.quiz_create_assignment_rpc(
  p_package_id uuid,
  p_code text,
  p_title text,
  p_instructions text,
  p_start_at timestamptz,
  p_deadline_at timestamptz,
  p_duration_minutes integer,
  p_max_attempts integer,
  p_passing_score numeric,
  p_scope text,
  p_referee_ids uuid[] DEFAULT '{}',
  p_afk_ids uuid[] DEFAULT '{}',
  p_license_levels text[] DEFAULT '{}',
  p_categories text[] DEFAULT '{}'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_assignment public.quiz_assignments%ROWTYPE;
  v_package public.quiz_packages%ROWTYPE;
  v_participant_count integer := 0;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_package FROM public.quiz_packages WHERE id=p_package_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package not found'; END IF;
  IF btrim(coalesce(p_code,''))='' OR btrim(coalesce(p_title,''))='' THEN RAISE EXCEPTION 'Code and title are required'; END IF;
  IF p_deadline_at IS NOT NULL AND p_start_at IS NOT NULL AND p_deadline_at<p_start_at THEN RAISE EXCEPTION 'Deadline must be after start date'; END IF;
  IF p_duration_minutes IS NOT NULL AND p_duration_minutes<1 THEN RAISE EXCEPTION 'Duration must be at least one minute'; END IF;
  IF p_max_attempts IS NOT NULL AND p_max_attempts<1 THEN RAISE EXCEPTION 'Maximum attempts must be at least one'; END IF;
  IF p_passing_score IS NOT NULL AND (p_passing_score<0 OR p_passing_score>100) THEN RAISE EXCEPTION 'Passing score must be between 0 and 100'; END IF;
  IF p_scope NOT IN ('all','afk','license_level','category','individual') THEN RAISE EXCEPTION 'Invalid assignment scope'; END IF;

  INSERT INTO public.quiz_assignments(
    package_id,code,title,instructions,start_at,deadline_at,duration_minutes,max_attempts,
    passing_score,allow_duplicate_attempt,status,created_by
  ) VALUES (
    p_package_id,upper(btrim(p_code)),btrim(p_title),nullif(btrim(coalesce(p_instructions,'')),''),
    p_start_at,p_deadline_at,p_duration_minutes,p_max_attempts,p_passing_score,
    false,CASE WHEN p_start_at IS NOT NULL AND p_start_at>now() THEN 'scheduled' ELSE 'available' END,v_actor
  ) RETURNING * INTO v_assignment;

  IF p_scope='all' THEN
    INSERT INTO public.quiz_assignment_participants(assignment_id,referee_id,assignment_scope,status)
    SELECT v_assignment.id,p.id,p_scope,'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id=p.id
    WHERE r.role='wasit'::public.app_role AND coalesce(p.is_active,true)=true
    ON CONFLICT (assignment_id,referee_id) DO NOTHING;
  ELSIF p_scope='afk' THEN
    INSERT INTO public.quiz_assignment_participants(assignment_id,referee_id,assignment_scope,status)
    SELECT v_assignment.id,p.id,p_scope,'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id=p.id
    WHERE r.role='wasit'::public.app_role AND coalesce(p.is_active,true)=true
      AND p.kabupaten_kota_id=ANY(p_afk_ids)
    ON CONFLICT (assignment_id,referee_id) DO NOTHING;
  ELSIF p_scope='license_level' THEN
    INSERT INTO public.quiz_assignment_participants(assignment_id,referee_id,assignment_scope,status)
    SELECT v_assignment.id,p.id,p_scope,'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id=p.id
    WHERE r.role='wasit'::public.app_role AND coalesce(p.is_active,true)=true
      AND p.license_level=ANY(p_license_levels)
    ON CONFLICT (assignment_id,referee_id) DO NOTHING;
  ELSIF p_scope='category' THEN
    -- Existing profile data has no separate sport category column. Category assignment is mapped to license category values.
    INSERT INTO public.quiz_assignment_participants(assignment_id,referee_id,assignment_scope,status)
    SELECT v_assignment.id,p.id,p_scope,'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id=p.id
    WHERE r.role='wasit'::public.app_role AND coalesce(p.is_active,true)=true
      AND p.license_level=ANY(p_categories)
    ON CONFLICT (assignment_id,referee_id) DO NOTHING;
  ELSE
    INSERT INTO public.quiz_assignment_participants(assignment_id,referee_id,assignment_scope,status)
    SELECT v_assignment.id,un.n, p_scope,'available'
    FROM unnest(p_referee_ids) un(n)
    JOIN public.profiles p ON p.id=un.n
    JOIN public.user_roles r ON r.user_id=p.id
    WHERE r.role='wasit'::public.app_role AND coalesce(p.is_active,true)=true
    ON CONFLICT (assignment_id,referee_id) DO NOTHING;
  END IF;

  SELECT count(*) INTO v_participant_count FROM public.quiz_assignment_participants
  WHERE assignment_id=v_assignment.id;

  RETURN jsonb_build_object('success',true,'id',v_assignment.id,'participant_count',v_participant_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_set_assignment_status_rpc(p_assignment_id uuid,p_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_status NOT IN ('draft','scheduled','available','in_progress','submitted','evaluated','expired','archived') THEN RAISE EXCEPTION 'Invalid assignment status'; END IF;
  UPDATE public.quiz_assignments SET status=p_status,updated_at=now() WHERE id=p_assignment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assignment not found'; END IF;
  RETURN jsonb_build_object('success',true,'id',p_assignment_id,'status',p_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_get_assigned_assessments_rpc()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE v_actor uuid:=auth.uid(); v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT coalesce(jsonb_agg(row_to_json(r) ORDER BY r.start_at DESC NULLS LAST,r.created_at DESC),'[]'::jsonb)
  INTO v_result
  FROM (
    SELECT a.*,p.title AS package_title,p.sport,p.description AS package_description,
           participant.id AS participant_id,participant.status AS participant_status,
           (SELECT count(*) FROM public.quiz_attempts t WHERE t.participant_id=participant.id) AS attempt_count
    FROM public.quiz_assignment_participants participant
    JOIN public.quiz_assignments a ON a.id=participant.assignment_id
    JOIN public.quiz_packages p ON p.id=a.package_id
    WHERE participant.referee_id=v_actor
      AND participant.status<> 'cancelled'
      AND a.status IN ('scheduled','available','in_progress')
  ) r;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_get_assessment_rpc(p_assignment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  v_actor uuid:=auth.uid();
  v_assignment public.quiz_assignments%ROWTYPE;
  v_participant public.quiz_assignment_participants%ROWTYPE;
  v_package public.quiz_packages%ROWTYPE;
  v_attempt public.quiz_attempts%ROWTYPE;
  v_questions jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO v_assignment FROM public.quiz_assignments WHERE id=p_assignment_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assignment not found'; END IF;
  SELECT * INTO v_participant FROM public.quiz_assignment_participants
  WHERE assignment_id=p_assignment_id AND referee_id=v_actor AND status<> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Assessment is not assigned to this referee'; END IF;
  SELECT * INTO v_package FROM public.quiz_packages WHERE id=v_assignment.package_id;

  IF v_assignment.start_at IS NOT NULL AND now()<v_assignment.start_at THEN RAISE EXCEPTION 'Assessment is not available yet'; END IF;
  IF v_assignment.deadline_at IS NOT NULL AND now()>v_assignment.deadline_at THEN RAISE EXCEPTION 'Assessment deadline has passed'; END IF;

  SELECT * INTO v_attempt FROM public.quiz_attempts
  WHERE participant_id=v_participant.id AND status='in_progress'
  ORDER BY started_at DESC LIMIT 1;

  IF NOT FOUND THEN
    IF v_assignment.max_attempts IS NOT NULL AND (
      SELECT count(*) FROM public.quiz_attempts WHERE participant_id=v_participant.id
    )>=v_assignment.max_attempts THEN RAISE EXCEPTION 'Maximum attempts reached'; END IF;

    INSERT INTO public.quiz_attempts(
      assignment_id,package_id,participant_id,referee_id,attempt_number,status,
      expires_at,package_snapshot
    ) VALUES (
      v_assignment.id,v_package.id,v_participant.id,v_actor,
      (SELECT count(*)+1 FROM public.quiz_attempts WHERE participant_id=v_participant.id),'in_progress',
      CASE WHEN v_assignment.duration_minutes IS NULL THEN NULL ELSE now()+make_interval(mins=>v_assignment.duration_minutes) END,
      to_jsonb(v_package)
    ) RETURNING * INTO v_attempt;

    UPDATE public.quiz_assignment_participants SET status='in_progress' WHERE id=v_participant.id;
  END IF;

  IF v_attempt.expires_at IS NOT NULL AND now()>v_attempt.expires_at THEN
    UPDATE public.quiz_attempts SET status='expired',updated_at=now() WHERE id=v_attempt.id;
    RAISE EXCEPTION 'Assessment attempt has expired';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',q.id,'code',q.code,'title',q.title,'description',q.description,
    'sport',q.sport,'lotg_law',q.lotg_law,'rule_edition',q.rule_edition,
    'question_type',q.question_type,'difficulty',q.difficulty,'content',q.content,
    'is_subjective',q.is_subjective,'video_asset_id',q.video_asset_id,
    'video_asset',(SELECT to_jsonb(v) - 'created_by' - 'updated_at' FROM public.video_test_assets v WHERE v.id=q.video_asset_id AND v.publication_status='published'),
    'options',(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'option_key',o.option_key,'option_text',o.option_text,'sort_order',o.sort_order
    ) ORDER BY o.sort_order),'[]'::jsonb) FROM public.quiz_question_options o WHERE o.question_id=q.id)
  ) ORDER BY pq.sort_order),'[]'::jsonb)
  INTO v_questions
  FROM public.quiz_package_questions pq
  JOIN public.quiz_questions q ON q.id=pq.question_id
  WHERE pq.package_id=v_package.id AND q.publication_status='published';

  RETURN jsonb_build_object(
    'assignment',jsonb_build_object('id',v_assignment.id,'title',v_assignment.title,'instructions',v_assignment.instructions,'deadline_at',v_assignment.deadline_at),
    'package',jsonb_build_object('id',v_package.id,'title',v_package.title,'duration_minutes',coalesce(v_assignment.duration_minutes,v_package.duration_minutes),'passing_score',coalesce(v_assignment.passing_score,v_package.passing_score),'randomize_questions',v_package.randomize_questions,'randomize_answers',v_package.randomize_answers,'answer_review_mode',v_package.answer_review_mode),
    'attempt',jsonb_build_object('id',v_attempt.id,'attempt_number',v_attempt.attempt_number,'started_at',v_attempt.started_at,'expires_at',v_attempt.expires_at),
    'questions',v_questions
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_save_answer_rpc(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_keys jsonb DEFAULT '[]'::jsonb,
  p_text_answer text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  v_actor uuid:=auth.uid();
  v_attempt public.quiz_attempts%ROWTYPE;
  v_question public.quiz_questions%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE id=p_attempt_id AND referee_id=v_actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Attempt not found'; END IF;
  IF v_attempt.status<> 'in_progress' THEN RAISE EXCEPTION 'Attempt is not editable'; END IF;
  IF v_attempt.expires_at IS NOT NULL AND now()>v_attempt.expires_at THEN
    UPDATE public.quiz_attempts SET status='expired',updated_at=now() WHERE id=p_attempt_id;
    RAISE EXCEPTION 'Attempt has expired';
  END IF;
  SELECT * INTO v_question FROM public.quiz_questions WHERE id=p_question_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Question not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.quiz_package_questions WHERE package_id=v_attempt.package_id AND question_id=p_question_id) THEN
    RAISE EXCEPTION 'Question does not belong to this attempt';
  END IF;

  INSERT INTO public.quiz_attempt_answers(
    attempt_id,question_id,question_version,question_snapshot,selected_option_keys,text_answer,answered_at
  ) VALUES (
    p_attempt_id,p_question_id,v_question.version,to_jsonb(v_question),coalesce(p_selected_keys,'[]'::jsonb),
    nullif(btrim(coalesce(p_text_answer,'')),''),now()
  )
  ON CONFLICT (attempt_id,question_id) DO UPDATE SET
    selected_option_keys=EXCLUDED.selected_option_keys,text_answer=EXCLUDED.text_answer,
    answered_at=now(),updated_at=now();

  RETURN jsonb_build_object('success',true,'saved',true);
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_submit_attempt_rpc(p_attempt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  v_actor uuid:=auth.uid();
  v_attempt public.quiz_attempts%ROWTYPE;
  v_assignment public.quiz_assignments%ROWTYPE;
  v_result public.quiz_results%ROWTYPE;
  v_package public.quiz_packages%ROWTYPE;
  v_answer public.quiz_attempt_answers%ROWTYPE;
  v_question public.quiz_questions%ROWTYPE;
  v_pq public.quiz_package_questions%ROWTYPE;
  v_correct_keys text[];
  v_selected_keys text[];
  v_correct boolean;
  v_lotg_points numeric:=0;
  v_video_points numeric:=0;
  v_max_points numeric:=0;
  v_total_points numeric:=0;
  v_correct_count integer:=0;
  v_incorrect_count integer:=0;
  v_unanswered_count integer:=0;
  v_manual_count integer:=0;
  v_passing_score numeric;
  v_passing_status text;
  v_elapsed integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE id=p_attempt_id AND referee_id=v_actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Attempt not found'; END IF;
  IF v_attempt.status='submitted' OR v_attempt.status='evaluated' THEN
    SELECT * INTO v_result FROM public.quiz_results WHERE attempt_id=p_attempt_id;
    IF FOUND THEN RETURN jsonb_build_object('success',true,'already_submitted',true,'result_id',v_result.id,'passing_status',v_result.passing_status,'overall_score',v_result.overall_score); END IF;
  END IF;
  IF v_attempt.status<> 'in_progress' THEN RAISE EXCEPTION 'Attempt is not submitted'; END IF;

  SELECT * INTO v_assignment FROM public.quiz_assignments WHERE id=v_attempt.assignment_id;
  SELECT * INTO v_package FROM public.quiz_packages WHERE id=v_attempt.package_id;
  v_passing_score:=coalesce(v_assignment.passing_score,v_package.passing_score);

  FOR v_pq IN SELECT * FROM public.quiz_package_questions WHERE package_id=v_attempt.package_id ORDER BY sort_order LOOP
    SELECT * INTO v_question FROM public.quiz_questions WHERE id=v_pq.question_id;
    v_max_points:=v_max_points+v_pq.points;

    SELECT * INTO v_answer FROM public.quiz_attempt_answers WHERE attempt_id=p_attempt_id AND question_id=v_pq.question_id;
    IF NOT FOUND THEN
      v_unanswered_count:=v_unanswered_count+1;
      IF v_pq.required THEN v_incorrect_count:=v_incorrect_count+1; END IF;
      CONTINUE;
    END IF;

    IF v_question.is_subjective OR v_question.question_type IN ('case_study','scenario_based') THEN
      v_manual_count:=v_manual_count+1;
      UPDATE public.quiz_attempt_answers SET requires_manual_review=true,review_status='pending_manual',updated_at=now() WHERE id=v_answer.id;
      CONTINUE;
    END IF;

    SELECT coalesce(array_agg(option_key ORDER BY option_key),'{}'::text[]) INTO v_correct_keys
    FROM public.quiz_question_options WHERE question_id=v_question.id AND is_correct=true;
    SELECT coalesce(array_agg(value::text ORDER BY value::text),'{}'::text[])
    INTO v_selected_keys
    FROM jsonb_array_elements_text(coalesce(v_answer.selected_option_keys,'[]'::jsonb));

    v_correct := v_correct_keys=v_selected_keys;
    IF v_correct THEN
      v_correct_count:=v_correct_count+1;
      v_total_points:=v_total_points+v_pq.points;
      IF v_question.question_type='video_test' THEN v_video_points:=v_video_points+v_pq.points;
      ELSE v_lotg_points:=v_lotg_points+v_pq.points;
      END IF;
      UPDATE public.quiz_attempt_answers SET is_correct=true,points_awarded=v_pq.points,review_status='auto_scored',updated_at=now() WHERE id=v_answer.id;
    ELSE
      v_incorrect_count:=v_incorrect_count+1;
      UPDATE public.quiz_attempt_answers SET is_correct=false,points_awarded=0,review_status='auto_scored',updated_at=now() WHERE id=v_answer.id;
    END IF;
  END LOOP;

  v_elapsed:=greatest(coalesce(extract(epoch FROM (now()-v_attempt.started_at))::integer,0),0);

  IF v_manual_count>0 THEN
    v_passing_status:='manual_review';
  ELSE
    v_passing_status:=CASE WHEN v_max_points>0 AND (v_total_points/v_max_points*100)>=v_passing_score THEN 'passed' ELSE 'failed' END;
  END IF;

  INSERT INTO public.quiz_results(
    attempt_id,referee_id,lotg_score,video_score,overall_score,max_score,
    correct_answers,incorrect_answers,unanswered_questions,passing_status,calculated_at,calculated_by
  ) VALUES (
    p_attempt_id,v_actor,
    CASE WHEN v_max_points>0 THEN round(v_lotg_points/v_max_points*100,2) ELSE 0 END,
    CASE WHEN v_max_points>0 THEN round(v_video_points/v_max_points*100,2) ELSE 0 END,
    CASE WHEN v_max_points>0 THEN round(v_total_points/v_max_points*100,2) ELSE 0 END,
    v_max_points,v_correct_count,v_incorrect_count,v_unanswered_count,v_passing_status,now(),v_actor
  ) ON CONFLICT (attempt_id) DO UPDATE SET
    lotg_score=EXCLUDED.lotg_score,video_score=EXCLUDED.video_score,overall_score=EXCLUDED.overall_score,
    max_score=EXCLUDED.max_score,correct_answers=EXCLUDED.correct_answers,
    incorrect_answers=EXCLUDED.incorrect_answers,unanswered_questions=EXCLUDED.unanswered_questions,
    passing_status=EXCLUDED.passing_status,calculated_at=now(),calculated_by=v_actor,updated_at=now()
  RETURNING * INTO v_result;

  UPDATE public.quiz_attempts SET status=CASE WHEN v_manual_count>0 THEN 'submitted' ELSE 'evaluated' END,
    submitted_at=coalesce(submitted_at,now()),duration_seconds=v_elapsed,
    scoring_snapshot=to_jsonb(v_result),updated_at=now()
  WHERE id=p_attempt_id;

  UPDATE public.quiz_assignment_participants SET status=CASE WHEN v_manual_count>0 THEN 'submitted' ELSE 'evaluated' END,
    completed_at=now()
  WHERE id=v_attempt.participant_id;

  RETURN jsonb_build_object(
    'success',true,'result_id',v_result.id,'lotg_score',v_result.lotg_score,
    'video_score',v_result.video_score,'overall_score',v_result.overall_score,
    'passing_status',v_result.passing_status,'correct_answers',v_result.correct_answers,
    'incorrect_answers',v_result.incorrect_answers,'unanswered_questions',v_result.unanswered_questions
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_get_attempt_result_rpc(p_attempt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE v_actor uuid:=auth.uid(); v_attempt public.quiz_attempts%ROWTYPE; v_result public.quiz_results%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE id=p_attempt_id AND referee_id=v_actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Attempt not found'; END IF;
  SELECT * INTO v_result FROM public.quiz_results WHERE attempt_id=p_attempt_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Result not available'; END IF;
  RETURN to_jsonb(v_result);
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_create_assignment_rpc(uuid,text,text,text,timestamptz,timestamptz,integer,integer,numeric,text,uuid[],uuid[],text[],text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_set_assignment_status_rpc(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_get_assigned_assessments_rpc() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_get_assessment_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_save_answer_rpc(uuid,uuid,jsonb,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_submit_attempt_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_get_attempt_result_rpc(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.quiz_create_assignment_rpc(uuid,text,text,text,timestamptz,timestamptz,integer,integer,numeric,text,uuid[],uuid[],text[],text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_set_assignment_status_rpc(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_get_assigned_assessments_rpc() TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_get_assessment_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_save_answer_rpc(uuid,uuid,jsonb,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_submit_attempt_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_get_attempt_result_rpc(uuid) TO authenticated;

COMMIT;
