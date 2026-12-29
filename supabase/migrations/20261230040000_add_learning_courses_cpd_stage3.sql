BEGIN;

CREATE TABLE IF NOT EXISTS public.learning_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  cpd_hours numeric(5,2) NOT NULL DEFAULT 0 CHECK (cpd_hours >= 0),
  cpd_points numeric(5,2) NOT NULL DEFAULT 0 CHECK (cpd_points >= 0),
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.learning_course_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.learning_courses(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('material', 'quiz')),
  material_id uuid REFERENCES public.learning_materials(id) ON DELETE CASCADE,
  quiz_id uuid REFERENCES public.learning_quizzes(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  is_required boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT learning_course_items_target_check CHECK (
    (item_type = 'material' AND material_id IS NOT NULL AND quiz_id IS NULL)
    OR (item_type = 'quiz' AND quiz_id IS NOT NULL AND material_id IS NULL)
  ),
  UNIQUE (course_id, item_type, material_id, quiz_id)
);

CREATE TABLE IF NOT EXISTS public.learning_course_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  course_id uuid NOT NULL REFERENCES public.learning_courses(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  cpd_entry_id uuid,
  UNIQUE (user_id, course_id)
);

CREATE TABLE IF NOT EXISTS public.learning_cpd_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  activity_type text NOT NULL CHECK (activity_type IN ('course', 'quiz', 'offline_workshop', 'offline_seminar', 'offline_clinic', 'other')),
  title text NOT NULL,
  description text,
  cpd_hours numeric(5,2) NOT NULL DEFAULT 0 CHECK (cpd_hours >= 0),
  cpd_points numeric(5,2) NOT NULL DEFAULT 0 CHECK (cpd_points >= 0),
  activity_date date NOT NULL,
  source_course_id uuid REFERENCES public.learning_courses(id) ON DELETE SET NULL,
  source_quiz_id uuid REFERENCES public.learning_quizzes(id) ON DELETE SET NULL,
  recorded_by uuid,
  evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'learning_course_completions_cpd_entry_id_fkey'
      AND conrelid = 'public.learning_course_completions'::regclass
  ) THEN
    ALTER TABLE public.learning_course_completions
      ADD CONSTRAINT learning_course_completions_cpd_entry_id_fkey
      FOREIGN KEY (cpd_entry_id) REFERENCES public.learning_cpd_entries(id) ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_learning_course_items_course ON public.learning_course_items(course_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_learning_course_completions_user ON public.learning_course_completions(user_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_learning_cpd_entries_user_date ON public.learning_cpd_entries(user_id, activity_date DESC);

ALTER TABLE public.learning_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_course_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_course_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_cpd_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Published courses readable" ON public.learning_courses;
CREATE POLICY "Published courses readable" ON public.learning_courses
  FOR SELECT TO authenticated USING (is_published = true);

DROP POLICY IF EXISTS "Course items readable with published course" ON public.learning_course_items;
CREATE POLICY "Course items readable with published course" ON public.learning_course_items
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.learning_courses c WHERE c.id = course_id AND c.is_published = true)
  );

DROP POLICY IF EXISTS "Own course completions readable" ON public.learning_course_completions;
CREATE POLICY "Own course completions readable" ON public.learning_course_completions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Own CPD entries readable" ON public.learning_cpd_entries;
CREATE POLICY "Own CPD entries readable" ON public.learning_cpd_entries
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins manage learning courses" ON public.learning_courses;
CREATE POLICY "Admins manage learning courses" ON public.learning_courses
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins manage learning course items" ON public.learning_course_items;
CREATE POLICY "Admins manage learning course items" ON public.learning_course_items
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins read course completions" ON public.learning_course_completions;
CREATE POLICY "Admins read course completions" ON public.learning_course_completions
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins manage CPD entries" ON public.learning_cpd_entries;
CREATE POLICY "Admins manage CPD entries" ON public.learning_cpd_entries
  FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

GRANT SELECT ON public.learning_courses TO authenticated;
GRANT SELECT ON public.learning_course_items TO authenticated;
GRANT SELECT ON public.learning_course_completions TO authenticated;
GRANT SELECT ON public.learning_cpd_entries TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_learning_course_rpc(p_course_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_course public.learning_courses%ROWTYPE;
  v_required_total integer;
  v_material_complete integer;
  v_quiz_passed integer;
  v_completion public.learning_course_completions%ROWTYPE;
  v_cpd_id uuid;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_course FROM public.learning_courses WHERE id = p_course_id AND is_published = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kursus tidak ditemukan'; END IF;

  SELECT count(*) INTO v_required_total
  FROM public.learning_course_items
  WHERE course_id = p_course_id AND is_required = true;
  IF v_required_total = 0 THEN RAISE EXCEPTION 'Kursus belum memiliki materi atau kuis wajib'; END IF;

  SELECT count(*) INTO v_material_complete
  FROM public.learning_course_items i
  WHERE i.course_id = p_course_id
    AND i.is_required = true
    AND i.item_type = 'material'
    AND EXISTS (
      SELECT 1 FROM public.learning_progress lp
      WHERE lp.material_id = i.material_id AND lp.user_id = v_caller AND lp.is_completed = true
    );

  SELECT count(*) INTO v_quiz_passed
  FROM public.learning_course_items i
  WHERE i.course_id = p_course_id
    AND i.is_required = true
    AND i.item_type = 'quiz'
    AND EXISTS (
      SELECT 1 FROM public.learning_quiz_attempts a
      WHERE a.quiz_id = i.quiz_id AND a.user_id = v_caller AND a.passed = true
    );

  IF v_material_complete + v_quiz_passed < v_required_total THEN
    RETURN jsonb_build_object('completed', false, 'remaining', v_required_total - v_material_complete - v_quiz_passed);
  END IF;

  SELECT * INTO v_completion FROM public.learning_course_completions WHERE user_id = v_caller AND course_id = p_course_id;
  IF FOUND THEN
    RETURN jsonb_build_object('completed', true, 'already_completed', true, 'completed_at', v_completion.completed_at);
  END IF;

  INSERT INTO public.learning_cpd_entries (
    user_id, activity_type, title, description, cpd_hours, cpd_points,
    activity_date, source_course_id, recorded_by
  ) VALUES (
    v_caller, 'course', v_course.title, 'Kursus LMS berhasil diselesaikan',
    v_course.cpd_hours, v_course.cpd_points, current_date, v_course.id, v_caller
  ) RETURNING id INTO v_cpd_id;

  INSERT INTO public.learning_course_completions (user_id, course_id, cpd_entry_id)
  VALUES (v_caller, p_course_id, v_cpd_id)
  RETURNING * INTO v_completion;

  RETURN jsonb_build_object(
    'completed', true,
    'already_completed', false,
    'completed_at', v_completion.completed_at,
    'cpd_hours', v_course.cpd_hours,
    'cpd_points', v_course.cpd_points
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.add_offline_cpd_rpc(
  p_user_id uuid,
  p_activity_type text,
  p_title text,
  p_description text,
  p_cpd_hours numeric,
  p_cpd_points numeric,
  p_activity_date date,
  p_evidence_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_entry public.learning_cpd_entries%ROWTYPE;
BEGIN
  IF v_caller IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_admin(v_caller) THEN RAISE EXCEPTION 'Hanya Admin yang dapat mencatat CPD luring'; END IF;
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'Wasit wajib dipilih'; END IF;
  IF btrim(coalesce(p_title, '')) = '' THEN RAISE EXCEPTION 'Judul kegiatan wajib diisi'; END IF;
  IF p_activity_type NOT IN ('offline_workshop', 'offline_seminar', 'offline_clinic', 'other') THEN RAISE EXCEPTION 'Jenis CPD luring tidak valid'; END IF;
  IF p_cpd_hours < 0 OR p_cpd_points < 0 THEN RAISE EXCEPTION 'Jam dan poin CPD tidak boleh negatif'; END IF;

  INSERT INTO public.learning_cpd_entries (
    user_id, activity_type, title, description, cpd_hours, cpd_points,
    activity_date, recorded_by, evidence_url
  ) VALUES (
    p_user_id, p_activity_type, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''),
    p_cpd_hours, p_cpd_points, coalesce(p_activity_date, current_date), v_caller,
    nullif(btrim(coalesce(p_evidence_url, '')), '')
  ) RETURNING * INTO v_entry;

  RETURN jsonb_build_object('success', true, 'entry_id', v_entry.id);
END;
$$;

REVOKE ALL ON FUNCTION public.complete_learning_course_rpc(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_learning_course_rpc(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.add_offline_cpd_rpc(uuid, text, text, text, numeric, numeric, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_offline_cpd_rpc(uuid, text, text, text, numeric, numeric, date, text) TO authenticated;

COMMIT;
