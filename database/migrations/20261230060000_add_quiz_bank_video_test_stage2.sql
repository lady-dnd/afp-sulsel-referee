BEGIN;

-- Preflight: this migration is additive and does not alter legacy learning_quiz_* objects.
DO $$
BEGIN
  IF to_regtype('public.app_role') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: public.app_role is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum
    WHERE enumtypid = 'public.app_role'::regtype
      AND enumlabel = 'super_admin'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: apply 20261230055000_add_super_admin_app_role.sql first';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.quiz_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name text NOT NULL,
  sport text NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_categories_code_sport_unique UNIQUE (code, sport),
  CONSTRAINT quiz_categories_sport_check CHECK (sport IN ('football','futsal'))
);

CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  title text NOT NULL,
  description text,
  sport text NOT NULL,
  lotg_law text,
  rule_edition text,
  category_id uuid REFERENCES public.quiz_categories(id),
  question_category text,
  question_type text NOT NULL,
  difficulty text NOT NULL DEFAULT 'medium',
  content text NOT NULL,
  explanation text,
  reference_material text,
  publication_status text NOT NULL DEFAULT 'draft',
  is_subjective boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_questions_code_unique UNIQUE (code),
  CONSTRAINT quiz_questions_sport_check CHECK (sport IN ('football','futsal')),
  CONSTRAINT quiz_questions_type_check CHECK (question_type IN ('single_select','multiple_select','true_false','case_study','scenario_based','video_test')),
  CONSTRAINT quiz_questions_difficulty_check CHECK (difficulty IN ('easy','medium','hard','expert')),
  CONSTRAINT quiz_questions_status_check CHECK (publication_status IN ('draft','published','archived')),
  CONSTRAINT quiz_questions_version_check CHECK (version >= 1),
  CONSTRAINT quiz_questions_subjective_check CHECK ((is_subjective = true AND question_type IN ('case_study','scenario_based','video_test')) OR is_subjective = false)
);

CREATE TABLE IF NOT EXISTS public.quiz_question_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  option_key text NOT NULL,
  option_text text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_question_options_unique UNIQUE (question_id, option_key),
  CONSTRAINT quiz_question_options_sort_unique UNIQUE (question_id, sort_order),
  CONSTRAINT quiz_question_options_sort_check CHECK (sort_order >= 1)
);

CREATE TABLE IF NOT EXISTS public.quiz_question_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  media_type text NOT NULL,
  source_url text,
  storage_path text,
  thumbnail_url text,
  alt_text text,
  caption text,
  sort_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_question_media_type_check CHECK (media_type IN ('image','youtube','vimeo','document')),
  CONSTRAINT quiz_question_media_source_check CHECK (
    (source_url IS NOT NULL AND storage_path IS NULL)
    OR (source_url IS NULL AND storage_path IS NOT NULL)
  ),
  CONSTRAINT quiz_question_media_sort_check CHECK (sort_order >= 1)
);

CREATE TABLE IF NOT EXISTS public.quiz_question_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  version integer NOT NULL,
  snapshot jsonb NOT NULL,
  published_by uuid REFERENCES public.profiles(id),
  published_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_question_versions_unique UNIQUE (question_id, version)
);

CREATE TABLE IF NOT EXISTS public.video_test_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  title text NOT NULL,
  description text,
  sport text NOT NULL,
  provider text NOT NULL,
  external_id text,
  embed_url text NOT NULL,
  thumbnail_url text,
  match_reference text,
  lotg_reference text,
  video_category text,
  difficulty text NOT NULL DEFAULT 'medium',
  duration_seconds integer,
  start_seconds integer NOT NULL DEFAULT 0,
  end_seconds integer,
  seek_policy text NOT NULL DEFAULT 'restricted',
  publication_status text NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT video_test_assets_code_unique UNIQUE (code),
  CONSTRAINT video_test_assets_sport_check CHECK (sport IN ('football','futsal')),
  CONSTRAINT video_test_assets_provider_check CHECK (provider IN ('youtube','vimeo')),
  CONSTRAINT video_test_assets_category_check CHECK (video_category IS NULL OR video_category IN ('Foul Recognition','Handball','Offside','DOGSO','SPA','Disciplinary Decisions','Penalty Decisions','Advantage','Match Control','Referee Positioning')),
  CONSTRAINT video_test_assets_difficulty_check CHECK (difficulty IN ('easy','medium','hard','expert')),
  CONSTRAINT video_test_assets_status_check CHECK (publication_status IN ('draft','published','archived')),
  CONSTRAINT video_test_assets_seek_check CHECK (seek_policy IN ('free','restricted','no_seek')),
  CONSTRAINT video_test_assets_duration_check CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  CONSTRAINT video_test_assets_range_check CHECK (start_seconds >= 0 AND (end_seconds IS NULL OR end_seconds > start_seconds))
);

ALTER TABLE public.quiz_questions
  ADD COLUMN IF NOT EXISTS video_asset_id uuid REFERENCES public.video_test_assets(id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'quiz_questions_video_asset_check'
      AND conrelid = 'public.quiz_questions'::regclass
  ) THEN
    ALTER TABLE public.quiz_questions
      ADD CONSTRAINT quiz_questions_video_asset_check
      CHECK ((question_type = 'video_test' AND video_asset_id IS NOT NULL)
             OR (question_type <> 'video_test' AND video_asset_id IS NULL));
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.quiz_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  title text NOT NULL,
  description text,
  sport text NOT NULL,
  competency_level text,
  duration_minutes integer,
  passing_score numeric(5,2) NOT NULL DEFAULT 80,
  max_attempts integer,
  randomize_questions boolean NOT NULL DEFAULT false,
  randomize_answers boolean NOT NULL DEFAULT false,
  answer_review_mode text NOT NULL DEFAULT 'after_submission',
  start_at timestamptz,
  end_at timestamptz,
  publication_status text NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_packages_code_unique UNIQUE (code),
  CONSTRAINT quiz_packages_sport_check CHECK (sport IN ('football','futsal')),
  CONSTRAINT quiz_packages_passing_check CHECK (passing_score >= 0 AND passing_score <= 100),
  CONSTRAINT quiz_packages_attempt_check CHECK (max_attempts IS NULL OR max_attempts >= 1),
  CONSTRAINT quiz_packages_duration_check CHECK (duration_minutes IS NULL OR duration_minutes >= 1),
  CONSTRAINT quiz_packages_review_check CHECK (answer_review_mode IN ('none','after_submission','after_end')),
  CONSTRAINT quiz_packages_status_check CHECK (publication_status IN ('draft','published','archived')),
  CONSTRAINT quiz_packages_dates_check CHECK (start_at IS NULL OR end_at IS NULL OR end_at >= start_at)
);

CREATE TABLE IF NOT EXISTS public.quiz_package_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid NOT NULL REFERENCES public.quiz_packages(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id),
  sort_order integer NOT NULL,
  points numeric(6,2) NOT NULL DEFAULT 1,
  required boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_package_questions_unique UNIQUE (package_id, question_id),
  CONSTRAINT quiz_package_questions_sort_unique UNIQUE (package_id, sort_order),
  CONSTRAINT quiz_package_questions_points_check CHECK (points > 0),
  CONSTRAINT quiz_package_questions_sort_check CHECK (sort_order >= 1)
);

CREATE TABLE IF NOT EXISTS public.quiz_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid NOT NULL REFERENCES public.quiz_packages(id),
  code text NOT NULL,
  title text NOT NULL,
  instructions text,
  start_at timestamptz,
  deadline_at timestamptz,
  duration_minutes integer,
  max_attempts integer,
  passing_score numeric(5,2),
  allow_duplicate_attempt boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_assignments_code_unique UNIQUE (code),
  CONSTRAINT quiz_assignments_dates_check CHECK (deadline_at IS NULL OR start_at IS NULL OR deadline_at >= start_at),
  CONSTRAINT quiz_assignments_duration_check CHECK (duration_minutes IS NULL OR duration_minutes >= 1),
  CONSTRAINT quiz_assignments_attempt_check CHECK (max_attempts IS NULL OR max_attempts >= 1),
  CONSTRAINT quiz_assignments_passing_check CHECK (passing_score IS NULL OR (passing_score >= 0 AND passing_score <= 100)),
  CONSTRAINT quiz_assignments_status_check CHECK (status IN ('draft','scheduled','available','in_progress','submitted','evaluated','expired','archived'))
);

CREATE TABLE IF NOT EXISTS public.quiz_assignment_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.quiz_assignments(id) ON DELETE CASCADE,
  referee_id uuid NOT NULL REFERENCES public.profiles(id),
  assignment_scope text NOT NULL DEFAULT 'individual',
  status text NOT NULL DEFAULT 'assigned',
  assigned_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_assignment_participants_unique UNIQUE (assignment_id, referee_id),
  CONSTRAINT quiz_assignment_participants_scope_check CHECK (assignment_scope IN ('all','afk','license_level','category','individual')),
  CONSTRAINT quiz_assignment_participants_status_check CHECK (status IN ('assigned','available','in_progress','submitted','evaluated','expired','cancelled'))
);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.quiz_assignments(id),
  package_id uuid NOT NULL REFERENCES public.quiz_packages(id),
  participant_id uuid NOT NULL REFERENCES public.quiz_assignment_participants(id),
  referee_id uuid NOT NULL REFERENCES public.profiles(id),
  attempt_number integer NOT NULL,
  status text NOT NULL DEFAULT 'in_progress',
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  expires_at timestamptz,
  duration_seconds integer,
  package_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  scoring_snapshot jsonb,
  submitted_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_attempts_number_unique UNIQUE (participant_id, attempt_number),
  CONSTRAINT quiz_attempts_attempt_check CHECK (attempt_number >= 1),
  CONSTRAINT quiz_attempts_status_check CHECK (status IN ('in_progress','submitted','evaluated','expired','cancelled')),
  CONSTRAINT quiz_attempts_duration_check CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  CONSTRAINT quiz_attempts_submission_check CHECK ((status IN ('submitted','evaluated') AND submitted_at IS NOT NULL) OR status NOT IN ('submitted','evaluated'))
);

CREATE TABLE IF NOT EXISTS public.quiz_attempt_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id),
  question_version integer NOT NULL,
  question_snapshot jsonb NOT NULL,
  selected_option_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  text_answer text,
  is_correct boolean,
  points_awarded numeric(6,2) NOT NULL DEFAULT 0,
  requires_manual_review boolean NOT NULL DEFAULT false,
  review_status text NOT NULL DEFAULT 'pending_auto',
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_attempt_answers_unique UNIQUE (attempt_id, question_id),
  CONSTRAINT quiz_attempt_answers_points_check CHECK (points_awarded >= 0),
  CONSTRAINT quiz_attempt_answers_review_check CHECK (review_status IN ('pending_auto','auto_scored','pending_manual','reviewed'))
);

CREATE TABLE IF NOT EXISTS public.quiz_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  referee_id uuid NOT NULL REFERENCES public.profiles(id),
  lotg_score numeric(6,2) NOT NULL DEFAULT 0,
  video_score numeric(6,2) NOT NULL DEFAULT 0,
  overall_score numeric(6,2) NOT NULL DEFAULT 0,
  max_score numeric(6,2) NOT NULL DEFAULT 0,
  correct_answers integer NOT NULL DEFAULT 0,
  incorrect_answers integer NOT NULL DEFAULT 0,
  unanswered_questions integer NOT NULL DEFAULT 0,
  passing_status text NOT NULL DEFAULT 'pending',
  calculated_at timestamptz,
  calculated_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_results_attempt_unique UNIQUE (attempt_id),
  CONSTRAINT quiz_results_counts_check CHECK (correct_answers >= 0 AND incorrect_answers >= 0 AND unanswered_questions >= 0),
  CONSTRAINT quiz_results_passing_check CHECK (passing_status IN ('pending','passed','failed','manual_review'))
);

CREATE TABLE IF NOT EXISTS public.quiz_answer_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_answer_id uuid NOT NULL REFERENCES public.quiz_attempt_answers(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES public.profiles(id),
  decision text NOT NULL,
  score_awarded numeric(6,2) NOT NULL DEFAULT 0,
  feedback text,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quiz_answer_reviews_decision_check CHECK (decision IN ('approved','partial','rejected')),
  CONSTRAINT quiz_answer_reviews_score_check CHECK (score_awarded >= 0)
);

CREATE TABLE IF NOT EXISTS public.quiz_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL,
  old_values jsonb,
  new_values jsonb,
  performed_by uuid REFERENCES public.profiles(id),
  performed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_sport_status ON public.quiz_questions(sport, publication_status);
CREATE INDEX IF NOT EXISTS idx_quiz_questions_category ON public.quiz_questions(category_id);
CREATE INDEX IF NOT EXISTS idx_quiz_questions_law ON public.quiz_questions(lotg_law);
CREATE INDEX IF NOT EXISTS idx_quiz_question_options_question ON public.quiz_question_options(question_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_video_test_assets_provider ON public.video_test_assets(provider, publication_status);
CREATE INDEX IF NOT EXISTS idx_quiz_packages_status ON public.quiz_packages(publication_status, sport);
CREATE INDEX IF NOT EXISTS idx_quiz_assignments_status ON public.quiz_assignments(status, start_at, deadline_at);
CREATE INDEX IF NOT EXISTS idx_quiz_assignment_participants_referee ON public.quiz_assignment_participants(referee_id, status);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_referee ON public.quiz_attempts(referee_id, status);
CREATE INDEX IF NOT EXISTS idx_quiz_attempt_answers_attempt ON public.quiz_attempt_answers(attempt_id);
CREATE INDEX IF NOT EXISTS idx_quiz_results_referee ON public.quiz_results(referee_id, passing_status);
CREATE INDEX IF NOT EXISTS idx_quiz_audit_entity ON public.quiz_audit_logs(entity_type, entity_id, performed_at DESC);

CREATE OR REPLACE FUNCTION public.quiz_is_administrator(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = p_user_id
      AND role IN (
        'super_admin'::public.app_role,
        'admin_provinsi'::public.app_role,
        'admin_kab_kota'::public.app_role
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.quiz_is_reviewer(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.quiz_is_administrator(p_user_id)
    OR EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = p_user_id
        AND role = 'evaluator'::public.app_role
    );
$$;

CREATE OR REPLACE FUNCTION public.quiz_is_assigned(p_referee_id uuid, p_assignment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.quiz_assignment_participants participant
    JOIN public.quiz_assignments assignment ON assignment.id = participant.assignment_id
    WHERE participant.referee_id = p_referee_id
      AND participant.assignment_id = p_assignment_id
      AND participant.status <> 'cancelled'
      AND assignment.status IN ('available','in_progress','submitted','evaluated')
  );
$$;

ALTER TABLE public.quiz_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_question_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_question_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_test_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_package_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_assignment_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_answer_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Quiz admins manage categories" ON public.quiz_categories;
CREATE POLICY "Quiz admins manage categories" ON public.quiz_categories FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz admins manage questions" ON public.quiz_questions;
CREATE POLICY "Quiz admins manage questions" ON public.quiz_questions FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz answer keys admin only" ON public.quiz_question_options;
CREATE POLICY "Quiz answer keys admin only" ON public.quiz_question_options FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz media admin only" ON public.quiz_question_media;
CREATE POLICY "Quiz media admin only" ON public.quiz_question_media FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz versions admin only" ON public.quiz_question_versions;
CREATE POLICY "Quiz versions admin only" ON public.quiz_question_versions FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz admins manage video assets" ON public.video_test_assets;
CREATE POLICY "Quiz admins manage video assets" ON public.video_test_assets FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz admins manage packages" ON public.quiz_packages;
CREATE POLICY "Quiz admins manage packages" ON public.quiz_packages FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz admins manage package questions" ON public.quiz_package_questions;
CREATE POLICY "Quiz admins manage package questions" ON public.quiz_package_questions FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz admins manage assignments" ON public.quiz_assignments;
CREATE POLICY "Quiz admins manage assignments" ON public.quiz_assignments FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Referee sees own assignment" ON public.quiz_assignment_participants;
CREATE POLICY "Referee sees own assignment" ON public.quiz_assignment_participants FOR SELECT TO authenticated
USING (referee_id = auth.uid() OR public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Quiz admins manage participants" ON public.quiz_assignment_participants;
CREATE POLICY "Quiz admins manage participants" ON public.quiz_assignment_participants FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Referee sees own attempts" ON public.quiz_attempts;
CREATE POLICY "Referee sees own attempts" ON public.quiz_attempts FOR SELECT TO authenticated
USING (referee_id = auth.uid() OR public.quiz_is_administrator(auth.uid()) OR public.quiz_is_reviewer(auth.uid()));

DROP POLICY IF EXISTS "Quiz admins manage attempts" ON public.quiz_attempts;
CREATE POLICY "Quiz admins manage attempts" ON public.quiz_attempts FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Referee sees own attempt answers" ON public.quiz_attempt_answers;
CREATE POLICY "Referee sees own attempt answers" ON public.quiz_attempt_answers FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.quiz_attempts attempt
  WHERE attempt.id = attempt_id
    AND (attempt.referee_id = auth.uid() OR public.quiz_is_administrator(auth.uid()) OR public.quiz_is_reviewer(auth.uid()))
));

DROP POLICY IF EXISTS "Quiz admins manage attempt answers" ON public.quiz_attempt_answers;
CREATE POLICY "Quiz admins manage attempt answers" ON public.quiz_attempt_answers FOR ALL TO authenticated
USING (public.quiz_is_administrator(auth.uid())) WITH CHECK (public.quiz_is_administrator(auth.uid()));

DROP POLICY IF EXISTS "Referee sees own quiz result" ON public.quiz_results;
CREATE POLICY "Referee sees own quiz result" ON public.quiz_results FOR SELECT TO authenticated
USING (referee_id = auth.uid() OR public.quiz_is_administrator(auth.uid()) OR public.quiz_is_reviewer(auth.uid()));

DROP POLICY IF EXISTS "Quiz reviewers manage results" ON public.quiz_results;
CREATE POLICY "Quiz reviewers manage results" ON public.quiz_results FOR ALL TO authenticated
USING (public.quiz_is_reviewer(auth.uid())) WITH CHECK (public.quiz_is_reviewer(auth.uid()));

DROP POLICY IF EXISTS "Referee sees own answer reviews" ON public.quiz_answer_reviews;
CREATE POLICY "Referee sees own answer reviews" ON public.quiz_answer_reviews FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1
  FROM public.quiz_attempt_answers answer
  JOIN public.quiz_attempts attempt ON attempt.id = answer.attempt_id
  WHERE answer.id = attempt_answer_id
    AND (attempt.referee_id = auth.uid() OR public.quiz_is_reviewer(auth.uid()))
));

DROP POLICY IF EXISTS "Quiz reviewers manage answer reviews" ON public.quiz_answer_reviews;
CREATE POLICY "Quiz reviewers manage answer reviews" ON public.quiz_answer_reviews FOR ALL TO authenticated
USING (public.quiz_is_reviewer(auth.uid())) WITH CHECK (public.quiz_is_reviewer(auth.uid()));

DROP POLICY IF EXISTS "Quiz audit readable by admin" ON public.quiz_audit_logs;
CREATE POLICY "Quiz audit readable by admin" ON public.quiz_audit_logs FOR SELECT TO authenticated
USING (public.quiz_is_administrator(auth.uid()));

REVOKE ALL ON TABLE public.quiz_categories, public.quiz_questions, public.quiz_question_options,
  public.quiz_question_media, public.quiz_question_versions, public.video_test_assets,
  public.quiz_packages, public.quiz_package_questions, public.quiz_assignments,
  public.quiz_assignment_participants, public.quiz_attempts, public.quiz_attempt_answers,
  public.quiz_results, public.quiz_answer_reviews, public.quiz_audit_logs
FROM PUBLIC, anon;

GRANT SELECT ON public.quiz_categories TO authenticated;
GRANT SELECT ON public.quiz_assignment_participants TO authenticated;
GRANT SELECT ON public.quiz_attempts TO authenticated;
GRANT SELECT ON public.quiz_attempt_answers TO authenticated;
GRANT SELECT ON public.quiz_results TO authenticated;
GRANT SELECT ON public.quiz_answer_reviews TO authenticated;
GRANT SELECT ON public.quiz_audit_logs TO authenticated;

CREATE OR REPLACE FUNCTION public.quiz_audit_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.quiz_audit_logs(entity_type, entity_id, action, old_values, new_values, performed_by)
    VALUES (TG_TABLE_NAME, NEW.id, 'CREATE', NULL, to_jsonb(NEW), auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.quiz_audit_logs(entity_type, entity_id, action, old_values, new_values, performed_by)
    VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS quiz_question_audit_trigger ON public.quiz_questions;
CREATE TRIGGER quiz_question_audit_trigger AFTER INSERT OR UPDATE ON public.quiz_questions
FOR EACH ROW EXECUTE FUNCTION public.quiz_audit_guard();

DROP TRIGGER IF EXISTS quiz_package_audit_trigger ON public.quiz_packages;
CREATE TRIGGER quiz_package_audit_trigger AFTER INSERT OR UPDATE ON public.quiz_packages
FOR EACH ROW EXECUTE FUNCTION public.quiz_audit_guard();

DROP TRIGGER IF EXISTS quiz_attempt_audit_trigger ON public.quiz_attempts;
CREATE TRIGGER quiz_attempt_audit_trigger AFTER INSERT OR UPDATE ON public.quiz_attempts
FOR EACH ROW EXECUTE FUNCTION public.quiz_audit_guard();

CREATE OR REPLACE FUNCTION public.quiz_start_attempt(p_assignment_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_assignment public.quiz_assignments%ROWTYPE;
  v_participant public.quiz_assignment_participants%ROWTYPE;
  v_attempt public.quiz_attempts%ROWTYPE;
  v_attempt_count integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO v_assignment FROM public.quiz_assignments
  WHERE id = p_assignment_id AND status IN ('available','in_progress');
  IF NOT FOUND THEN RAISE EXCEPTION 'Penugasan kuis tidak tersedia'; END IF;

  SELECT * INTO v_participant FROM public.quiz_assignment_participants
  WHERE assignment_id = p_assignment_id AND referee_id = v_actor AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Kuis tidak ditugaskan kepada pengguna'; END IF;

  IF v_assignment.start_at IS NOT NULL AND now() < v_assignment.start_at THEN
    RAISE EXCEPTION 'Kuis belum tersedia';
  END IF;
  IF v_assignment.deadline_at IS NOT NULL AND now() > v_assignment.deadline_at THEN
    RAISE EXCEPTION 'Batas waktu kuis telah berakhir';
  END IF;

  SELECT count(*) INTO v_attempt_count FROM public.quiz_attempts
  WHERE participant_id = v_participant.id;

  IF v_assignment.max_attempts IS NOT NULL AND v_attempt_count >= v_assignment.max_attempts THEN
    RAISE EXCEPTION 'Batas percobaan kuis telah tercapai';
  END IF;

  SELECT * INTO v_attempt FROM public.quiz_attempts
  WHERE participant_id = v_participant.id AND status = 'in_progress'
  ORDER BY started_at DESC LIMIT 1;

  IF FOUND THEN
    UPDATE public.quiz_attempts SET updated_at = now()
    WHERE id = v_attempt.id;
    RETURN jsonb_build_object('success', true, 'attempt_id', v_attempt.id, 'resumed', true);
  END IF;

  INSERT INTO public.quiz_attempts (
    assignment_id, package_id, participant_id, referee_id,
    attempt_number, status, expires_at, package_snapshot
  )
  SELECT v_assignment.id, v_assignment.package_id, v_participant.id, v_actor,
         v_attempt_count + 1, 'in_progress',
         CASE WHEN v_assignment.duration_minutes IS NULL THEN NULL
              ELSE now() + make_interval(mins => v_assignment.duration_minutes) END,
         to_jsonb(package_row)
  FROM public.quiz_packages package_row
  WHERE package_row.id = v_assignment.package_id
  RETURNING * INTO v_attempt;

  UPDATE public.quiz_assignment_participants
  SET status = 'in_progress'
  WHERE id = v_participant.id;

  RETURN jsonb_build_object('success', true, 'attempt_id', v_attempt.id, 'resumed', false);
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_is_administrator(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_is_reviewer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_is_assigned(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quiz_start_attempt(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_is_administrator(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_is_reviewer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_is_assigned(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quiz_start_attempt(uuid) TO authenticated;

COMMIT;
