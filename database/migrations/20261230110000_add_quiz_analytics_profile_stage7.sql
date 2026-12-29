BEGIN;

-- Stage 7: secure analytics and referee history/profile integration.

CREATE OR REPLACE FUNCTION public.quiz_admin_analytics_rpc(
  p_start_at timestamptz DEFAULT NULL,
  p_end_at timestamptz DEFAULT NULL,
  p_kabupaten_kota_id uuid DEFAULT NULL,
  p_license_level text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_result jsonb;
BEGIN
  IF NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT jsonb_build_object(
    'summary', (
      SELECT jsonb_build_object(
        'total_assessments', count(DISTINCT assignment.id),
        'total_participants', count(DISTINCT participant.referee_id),
        'completed_attempts', count(result.id),
        'average_score', coalesce(round(avg(result.overall_score),2),0),
        'passing_rate', CASE WHEN count(result.id)=0 THEN 0 ELSE round(count(*) FILTER (WHERE result.passing_status='passed')::numeric/count(result.id)*100,2) END,
        'failure_rate', CASE WHEN count(result.id)=0 THEN 0 ELSE round(count(*) FILTER (WHERE result.passing_status='failed')::numeric/count(result.id)*100,2) END,
        'lotg_average', coalesce(round(avg(result.lotg_score),2),0),
        'video_average', coalesce(round(avg(result.video_score),2),0)
      )
      FROM public.quiz_assignments assignment
      LEFT JOIN public.quiz_attempts attempt ON attempt.assignment_id=assignment.id
      LEFT JOIN public.quiz_results result ON result.attempt_id=attempt.id
      LEFT JOIN public.quiz_assignment_participants participant ON participant.id=attempt.participant_id
      LEFT JOIN public.profiles referee ON referee.id=participant.referee_id
      WHERE (p_start_at IS NULL OR attempt.submitted_at>=p_start_at)
        AND (p_end_at IS NULL OR attempt.submitted_at<=p_end_at)
        AND (p_kabupaten_kota_id IS NULL OR referee.kabupaten_kota_id=p_kabupaten_kota_id)
        AND (p_license_level IS NULL OR referee.license_level=p_license_level)
    ),
    'by_afk', (
      SELECT coalesce(jsonb_agg(row_to_json(r) ORDER BY r.afk_name),'[]'::jsonb)
      FROM (
        SELECT coalesce(region.name,'Tidak ada AFK') AS afk_name,
               count(result.id) AS completed_attempts,
               coalesce(round(avg(result.overall_score),2),0) AS average_score,
               coalesce(round(count(*) FILTER (WHERE result.passing_status='passed')::numeric/nullif(count(result.id),0)*100,2),0) AS passing_rate
        FROM public.quiz_results result
        JOIN public.quiz_attempts attempt ON attempt.id=result.attempt_id
        JOIN public.profiles referee ON referee.id=result.referee_id
        LEFT JOIN public.kabupaten_kota region ON region.id=referee.kabupaten_kota_id
        WHERE (p_start_at IS NULL OR attempt.submitted_at>=p_start_at)
          AND (p_end_at IS NULL OR attempt.submitted_at<=p_end_at)
          AND (p_kabupaten_kota_id IS NULL OR referee.kabupaten_kota_id=p_kabupaten_kota_id)
          AND (p_license_level IS NULL OR referee.license_level=p_license_level)
        GROUP BY region.name
      ) r
    ),
    'by_license', (
      SELECT coalesce(jsonb_agg(row_to_json(r) ORDER BY r.license_level),'[]'::jsonb)
      FROM (
        SELECT coalesce(referee.license_level,'Tidak tercatat') AS license_level,
               count(result.id) AS completed_attempts,
               coalesce(round(avg(result.overall_score),2),0) AS average_score,
               coalesce(round(count(*) FILTER (WHERE result.passing_status='passed')::numeric/nullif(count(result.id),0)*100,2),0) AS passing_rate
        FROM public.quiz_results result
        JOIN public.quiz_attempts attempt ON attempt.id=result.attempt_id
        JOIN public.profiles referee ON referee.id=result.referee_id
        WHERE (p_start_at IS NULL OR attempt.submitted_at>=p_start_at)
          AND (p_end_at IS NULL OR attempt.submitted_at<=p_end_at)
          AND (p_kabupaten_kota_id IS NULL OR referee.kabupaten_kota_id=p_kabupaten_kota_id)
          AND (p_license_level IS NULL OR referee.license_level=p_license_level)
        GROUP BY referee.license_level
      ) r
    ),
    'by_category', (
      SELECT coalesce(jsonb_agg(row_to_json(r) ORDER BY r.category),'[]'::jsonb)
      FROM (
        SELECT coalesce(question.question_category,'Lainnya') AS category,
               count(answer.id) AS answer_count,
               count(answer.id) FILTER (WHERE answer.is_correct=true) AS correct_count,
               CASE WHEN count(answer.id)=0 THEN 0 ELSE round(count(answer.id) FILTER (WHERE answer.is_correct=true)::numeric/count(answer.id)*100,2) END AS success_rate
        FROM public.quiz_attempt_answers answer
        JOIN public.quiz_attempts attempt ON attempt.id=answer.attempt_id
        JOIN public.quiz_questions question ON question.id=answer.question_id
        JOIN public.profiles referee ON referee.id=attempt.referee_id
        WHERE (p_start_at IS NULL OR attempt.submitted_at>=p_start_at)
          AND (p_end_at IS NULL OR attempt.submitted_at<=p_end_at)
          AND (p_kabupaten_kota_id IS NULL OR referee.kabupaten_kota_id=p_kabupaten_kota_id)
          AND (p_license_level IS NULL OR referee.license_level=p_license_level)
        GROUP BY question.question_category
      ) r
    ),
    'question_analysis', (
      SELECT coalesce(jsonb_agg(row_to_json(r) ORDER BY r.success_rate ASC,r.answer_count DESC),'[]'::jsonb)
      FROM (
        SELECT question.id AS question_id,question.code,question.title,
               count(answer.id) AS answer_count,
               count(answer.id) FILTER (WHERE answer.is_correct=true) AS correct_count,
               count(answer.id) FILTER (WHERE answer.is_correct=false) AS incorrect_count,
               CASE WHEN count(answer.id)=0 THEN 0 ELSE round(count(answer.id) FILTER (WHERE answer.is_correct=true)::numeric/count(answer.id)*100,2) END AS success_rate
        FROM public.quiz_attempt_answers answer
        JOIN public.quiz_attempts attempt ON attempt.id=answer.attempt_id
        JOIN public.quiz_questions question ON question.id=answer.question_id
        JOIN public.profiles referee ON referee.id=attempt.referee_id
        WHERE (p_start_at IS NULL OR attempt.submitted_at>=p_start_at)
          AND (p_end_at IS NULL OR attempt.submitted_at<=p_end_at)
          AND (p_kabupaten_kota_id IS NULL OR referee.kabupaten_kota_id=p_kabupaten_kota_id)
          AND (p_license_level IS NULL OR referee.license_level=p_license_level)
        GROUP BY question.id,question.code,question.title
      ) r
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_individual_history_rpc(p_referee_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_referee uuid := coalesce(p_referee_id,v_actor);
  v_profile public.profiles%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF v_referee<>v_actor AND NOT public.quiz_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id=v_referee;

  SELECT jsonb_build_object(
    'profile', jsonb_build_object('id',v_profile.id,'full_name',v_profile.full_name,'license_level',v_profile.license_level),
    'summary', (
      SELECT jsonb_build_object(
        'total_attempts',count(attempt.id),
        'completed_attempts',count(result.id),
        'passed_attempts',count(*) FILTER (WHERE result.passing_status='passed'),
        'average_score',coalesce(round(avg(result.overall_score),2),0)
      )
      FROM public.quiz_attempts attempt
      LEFT JOIN public.quiz_results result ON result.attempt_id=attempt.id
      WHERE attempt.referee_id=v_referee
    ),
    'lotg_history', (
      SELECT coalesce(jsonb_agg(row_to_json(r) ORDER BY r.submitted_at DESC),'[]'::jsonb)
      FROM (
        SELECT attempt.id AS attempt_id,assignment.title AS assignment_title,package.title AS package_title,
               package.sport,result.lotg_score,result.video_score,result.overall_score,
               result.passing_status,result.correct_answers,result.incorrect_answers,
               result.unanswered_questions,attempt.submitted_at
        FROM public.quiz_attempts attempt
        JOIN public.quiz_assignments assignment ON assignment.id=attempt.assignment_id
        JOIN public.quiz_packages package ON package.id=attempt.package_id
        LEFT JOIN public.quiz_results result ON result.attempt_id=attempt.id
        WHERE attempt.referee_id=v_referee
      ) r
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.quiz_manual_review_rpc(
  p_attempt_answer_id uuid,
  p_decision text,
  p_score_awarded numeric,
  p_feedback text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE
  v_actor uuid:=auth.uid();
  v_answer public.quiz_attempt_answers%ROWTYPE;
  v_attempt public.quiz_attempts%ROWTYPE;
  v_review public.quiz_answer_reviews%ROWTYPE;
BEGIN
  IF NOT public.quiz_is_reviewer(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_decision NOT IN ('approved','partial','rejected') THEN RAISE EXCEPTION 'Invalid review decision'; END IF;
  IF p_score_awarded<0 THEN RAISE EXCEPTION 'Score cannot be negative'; END IF;

  SELECT * INTO v_answer FROM public.quiz_attempt_answers WHERE id=p_attempt_answer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Attempt answer not found'; END IF;
  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE id=v_answer.attempt_id;

  INSERT INTO public.quiz_answer_reviews(attempt_answer_id,reviewer_id,decision,score_awarded,feedback)
  VALUES(p_attempt_answer_id,v_actor,p_decision,p_score_awarded,nullif(btrim(coalesce(p_feedback,'')),''))
  RETURNING * INTO v_review;

  UPDATE public.quiz_attempt_answers SET
    is_correct=CASE WHEN p_decision='approved' THEN true WHEN p_decision='rejected' THEN false ELSE null END,
    points_awarded=p_score_awarded,review_status='reviewed',updated_at=now()
  WHERE id=p_attempt_answer_id;

  UPDATE public.quiz_attempts SET status='evaluated',updated_at=now() WHERE id=v_answer.attempt_id;
  UPDATE public.quiz_assignment_participants SET status='evaluated',completed_at=coalesce(completed_at,now())
  WHERE id=v_attempt.participant_id;

  RETURN jsonb_build_object('success',true,'review_id',v_review.id,'status','evaluated');
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_admin_analytics_rpc(timestamptz,timestamptz,uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_individual_history_rpc(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_manual_review_rpc(uuid,text,numeric,text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.quiz_admin_analytics_rpc(timestamptz,timestamptz,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_individual_history_rpc(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_manual_review_rpc(uuid,text,numeric,text) TO authenticated;

COMMIT;
