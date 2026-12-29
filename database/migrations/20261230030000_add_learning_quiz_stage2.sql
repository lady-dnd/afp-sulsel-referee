BEGIN;

CREATE TABLE IF NOT EXISTS public.learning_quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id uuid REFERENCES public.learning_materials(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  time_limit_minutes integer,
  passing_score numeric(5,2) NOT NULL DEFAULT 80 CHECK (passing_score >= 0 AND passing_score <= 100),
  max_attempts integer,
  shuffle_questions boolean NOT NULL DEFAULT false,
  shuffle_answers boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.learning_quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.learning_quizzes(id) ON DELETE CASCADE,
  question_type text NOT NULL DEFAULT 'multiple_choice' CHECK (question_type IN ('multiple_choice','true_false','video_case')),
  prompt text NOT NULL,
  video_url text,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_answer text NOT NULL,
  explanation text,
  law_reference text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.learning_quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  quiz_id uuid NOT NULL REFERENCES public.learning_quizzes(id) ON DELETE CASCADE,
  score numeric(5,2) NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 100),
  passed boolean NOT NULL DEFAULT false,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  time_taken_seconds integer NOT NULL DEFAULT 0,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);

ALTER TABLE public.learning_quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_quiz_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Published quizzes readable by authenticated users" ON public.learning_quizzes;
CREATE POLICY "Published quizzes readable by authenticated users" ON public.learning_quizzes
  FOR SELECT TO authenticated USING (is_published = true);

DROP POLICY IF EXISTS "Admins can manage quizzes" ON public.learning_quizzes;
CREATE POLICY "Admins can manage quizzes" ON public.learning_quizzes
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can manage quiz questions" ON public.learning_quiz_questions;
CREATE POLICY "Admins can manage quiz questions" ON public.learning_quiz_questions
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can read quiz attempts" ON public.learning_quiz_attempts;
CREATE POLICY "Admins can read quiz attempts" ON public.learning_quiz_attempts
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Own quiz attempts readable" ON public.learning_quiz_attempts;
CREATE POLICY "Own quiz attempts readable" ON public.learning_quiz_attempts
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.submit_learning_quiz_rpc(p_quiz_id uuid, p_answers jsonb, p_time_taken_seconds integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_quiz public.learning_quizzes%ROWTYPE;
  v_attempt_count integer;
  v_total integer;
  v_correct integer := 0;
  v_score numeric(5,2);
  v_passed boolean;
  v_attempt_id uuid;
  v_answer jsonb;
  v_question public.learning_quiz_questions%ROWTYPE;
  v_review jsonb := '[]'::jsonb;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO v_quiz FROM public.learning_quizzes WHERE id = p_quiz_id AND is_published = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kuis tidak ditemukan'; END IF;

  SELECT count(*) INTO v_attempt_count FROM public.learning_quiz_attempts WHERE user_id = v_caller AND quiz_id = p_quiz_id;
  IF v_quiz.max_attempts IS NOT NULL AND v_attempt_count >= v_quiz.max_attempts THEN
    RAISE EXCEPTION 'Batas percobaan kuis telah tercapai';
  END IF;

  SELECT count(*) INTO v_total FROM public.learning_quiz_questions WHERE quiz_id = p_quiz_id;
  IF v_total = 0 THEN RAISE EXCEPTION 'Kuis belum memiliki soal'; END IF;

  FOR v_answer IN SELECT * FROM jsonb_array_elements(COALESCE(p_answers, '[]'::jsonb)) LOOP
    SELECT * INTO v_question FROM public.learning_quiz_questions
      WHERE id = (v_answer->>'question_id')::uuid AND quiz_id = p_quiz_id;
    IF FOUND THEN
      IF lower(btrim(v_answer->>'answer')) = lower(btrim(v_question.correct_answer)) THEN
        v_correct := v_correct + 1;
        v_review := v_review || jsonb_build_object('question_id', v_question.id, 'correct', true);
      ELSE
        v_review := v_review || jsonb_build_object(
          'question_id', v_question.id,
          'correct', false,
          'selected_answer', v_answer->>'answer',
          'correct_answer', v_question.correct_answer,
          'explanation', v_question.explanation,
          'law_reference', v_question.law_reference
        );
      END IF;
    END IF;
  END LOOP;

  v_score := round((v_correct::numeric / v_total::numeric) * 100, 2);
  v_passed := v_score >= v_quiz.passing_score;

  INSERT INTO public.learning_quiz_attempts (
    user_id, quiz_id, score, passed, submitted_at, time_taken_seconds, answers
  ) VALUES (
    v_caller, p_quiz_id, v_score, v_passed, now(), greatest(coalesce(p_time_taken_seconds, 0), 0), v_review
  ) RETURNING id INTO v_attempt_id;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt_id,
    'score', v_score,
    'passed', v_passed,
    'passing_score', v_quiz.passing_score,
    'review', v_review
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_learning_quiz_rpc(p_quiz_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quiz public.learning_quizzes%ROWTYPE;
  v_questions jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_quiz FROM public.learning_quizzes WHERE id = p_quiz_id AND is_published = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kuis tidak ditemukan'; END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'question_type', q.question_type,
    'prompt', q.prompt,
    'video_url', q.video_url,
    'options', q.options,
    'explanation', q.explanation,
    'law_reference', q.law_reference,
    'sort_order', q.sort_order
  ) ORDER BY q.sort_order, q.created_at), '[]'::jsonb)
  INTO v_questions
  FROM public.learning_quiz_questions q
  WHERE q.quiz_id = p_quiz_id;

  RETURN jsonb_build_object(
    'quiz', jsonb_build_object(
      'id', v_quiz.id,
      'title', v_quiz.title,
      'description', v_quiz.description,
      'time_limit_minutes', v_quiz.time_limit_minutes,
      'passing_score', v_quiz.passing_score,
      'max_attempts', v_quiz.max_attempts,
      'shuffle_questions', v_quiz.shuffle_questions,
      'shuffle_answers', v_quiz.shuffle_answers
    ),
    'questions', v_questions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_learning_quiz_rpc(uuid, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_learning_quiz_rpc(uuid, jsonb, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.get_learning_quiz_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_learning_quiz_rpc(uuid) TO authenticated;

COMMIT;
