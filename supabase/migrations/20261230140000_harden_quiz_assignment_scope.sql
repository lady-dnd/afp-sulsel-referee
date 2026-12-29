BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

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
  SELECT * INTO v_package FROM public.quiz_packages WHERE id = p_package_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Package not found'; END IF;
  IF v_package.publication_status <> 'published' THEN RAISE EXCEPTION 'Only published packages can be assigned'; END IF;
  IF btrim(coalesce(p_code, '')) = '' OR btrim(coalesce(p_title, '')) = '' THEN RAISE EXCEPTION 'Code and title are required'; END IF;
  IF p_deadline_at IS NOT NULL AND p_start_at IS NOT NULL AND p_deadline_at <= p_start_at THEN RAISE EXCEPTION 'Deadline must be after start date'; END IF;
  IF p_deadline_at IS NOT NULL AND p_deadline_at <= now() THEN RAISE EXCEPTION 'Deadline must be in the future'; END IF;
  IF p_duration_minutes IS NOT NULL AND p_duration_minutes < 1 THEN RAISE EXCEPTION 'Duration must be at least one minute'; END IF;
  IF p_max_attempts IS NOT NULL AND p_max_attempts < 1 THEN RAISE EXCEPTION 'Maximum attempts must be at least one'; END IF;
  IF p_passing_score IS NOT NULL AND (p_passing_score < 0 OR p_passing_score > 100) THEN RAISE EXCEPTION 'Passing score must be between 0 and 100'; END IF;
  IF p_scope NOT IN ('all', 'afk', 'license_level', 'category', 'individual') THEN RAISE EXCEPTION 'Invalid assignment scope'; END IF;
  IF p_scope = 'afk' AND coalesce(cardinality(p_afk_ids), 0) = 0 THEN RAISE EXCEPTION 'Select at least one AFK'; END IF;
  IF p_scope = 'license_level' AND coalesce(cardinality(p_license_levels), 0) = 0 THEN RAISE EXCEPTION 'Select at least one license level'; END IF;
  IF p_scope = 'category' AND coalesce(cardinality(p_categories), 0) = 0 THEN RAISE EXCEPTION 'Select at least one license category'; END IF;
  IF p_scope = 'individual' AND coalesce(cardinality(p_referee_ids), 0) = 0 THEN RAISE EXCEPTION 'Select at least one referee'; END IF;

  INSERT INTO public.quiz_assignments(
    package_id, code, title, instructions, start_at, deadline_at, duration_minutes,
    max_attempts, passing_score, allow_duplicate_attempt, status, created_by
  ) VALUES (
    p_package_id, upper(btrim(p_code)), btrim(p_title), nullif(btrim(coalesce(p_instructions, '')), ''),
    p_start_at, p_deadline_at, p_duration_minutes, p_max_attempts, p_passing_score,
    false, CASE WHEN p_start_at IS NOT NULL AND p_start_at > now() THEN 'scheduled' ELSE 'available' END, v_actor
  ) RETURNING * INTO v_assignment;

  IF p_scope = 'all' THEN
    INSERT INTO public.quiz_assignment_participants(assignment_id, referee_id, assignment_scope, status)
    SELECT v_assignment.id, p.id, p_scope, 'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id = p.id
    WHERE r.role = 'wasit'::public.app_role AND coalesce(p.is_active, true) = true
    ON CONFLICT (assignment_id, referee_id) DO NOTHING;
  ELSIF p_scope = 'afk' THEN
    INSERT INTO public.quiz_assignment_participants(assignment_id, referee_id, assignment_scope, status)
    SELECT v_assignment.id, p.id, p_scope, 'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id = p.id
    WHERE r.role = 'wasit'::public.app_role AND coalesce(p.is_active, true) = true
      AND p.kabupaten_kota_id = ANY(p_afk_ids)
    ON CONFLICT (assignment_id, referee_id) DO NOTHING;
  ELSIF p_scope = 'license_level' THEN
    INSERT INTO public.quiz_assignment_participants(assignment_id, referee_id, assignment_scope, status)
    SELECT v_assignment.id, p.id, p_scope, 'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id = p.id
    WHERE r.role = 'wasit'::public.app_role AND coalesce(p.is_active, true) = true
      AND p.license_level = ANY(p_license_levels)
    ON CONFLICT (assignment_id, referee_id) DO NOTHING;
  ELSIF p_scope = 'category' THEN
    INSERT INTO public.quiz_assignment_participants(assignment_id, referee_id, assignment_scope, status)
    SELECT v_assignment.id, p.id, p_scope, 'available'
    FROM public.profiles p
    JOIN public.user_roles r ON r.user_id = p.id
    WHERE r.role = 'wasit'::public.app_role AND coalesce(p.is_active, true) = true
      AND p.license_level = ANY(p_categories)
    ON CONFLICT (assignment_id, referee_id) DO NOTHING;
  ELSE
    INSERT INTO public.quiz_assignment_participants(assignment_id, referee_id, assignment_scope, status)
    SELECT v_assignment.id, un.referee_id, p_scope, 'available'
    FROM unnest(p_referee_ids) AS un(referee_id)
    JOIN public.profiles p ON p.id = un.referee_id
    JOIN public.user_roles r ON r.user_id = p.id
    WHERE r.role = 'wasit'::public.app_role AND coalesce(p.is_active, true) = true
    ON CONFLICT (assignment_id, referee_id) DO NOTHING;
  END IF;

  SELECT count(*) INTO v_participant_count
  FROM public.quiz_assignment_participants
  WHERE assignment_id = v_assignment.id;
  IF v_participant_count = 0 THEN RAISE EXCEPTION 'Assignment scope did not match any active referees'; END IF;

  RETURN jsonb_build_object('success', true, 'id', v_assignment.id, 'participant_count', v_participant_count);
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_create_assignment_rpc(uuid,text,text,text,timestamptz,timestamptz,integer,integer,numeric,text,uuid[],uuid[],text[],text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.quiz_create_assignment_rpc(uuid,text,text,text,timestamptz,timestamptz,integer,integer,numeric,text,uuid[],uuid[],text[],text[]) TO authenticated;

COMMIT;
