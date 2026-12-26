BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $preflight$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.evaluations') IS NULL
    OR to_regclass('public.evaluation_scores') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: registration or evaluation tables are missing';
  END IF;
END;
$preflight$;

CREATE OR REPLACE FUNCTION public.can_approve_registration(_admin_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL
      AND NOT public.is_admin_provinsi(auth.uid())
      AND (_admin_id <> auth.uid() OR NOT public.is_admin(auth.uid()))
    THEN false
    ELSE
      public.is_admin_provinsi(_admin_id)
      OR (
        public.has_role(_admin_id, 'admin_kab_kota'::public.app_role)
        AND (SELECT p.kabupaten_kota_id FROM public.profiles p WHERE p.id = _user_id) IS NOT NULL
        AND public.get_user_kabupaten_kota(_admin_id) IS NOT NULL
        AND (SELECT p.kabupaten_kota_id FROM public.profiles p WHERE p.id = _user_id)
          = public.get_user_kabupaten_kota(_admin_id)
      )
  END;
$function$;

CREATE OR REPLACE FUNCTION public.approve_registration(_user_id uuid, _role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_email text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF _role NOT IN ('wasit', 'panitia', 'manajer_klub', 'official_sekolah')
  THEN RAISE EXCEPTION 'INVALID_ROLE: %', _role; END IF;
  IF public.can_approve_registration(v_actor, _user_id) IS NOT TRUE
  THEN RAISE EXCEPTION 'FORBIDDEN_REGION_SCOPE'; END IF;

  SELECT email INTO v_email FROM public.profiles WHERE id = _user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND'; END IF;

  UPDATE public.profiles
  SET registration_status = 'approved',
      requested_role = _role,
      rejected_reason = NULL,
      approved_at = now(),
      approved_by = v_actor,
      updated_at = now()
  WHERE id = _user_id;

  DELETE FROM public.user_roles WHERE user_id = _user_id AND role IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role::public.app_role
  ) THEN
    INSERT INTO public.user_roles (user_id, email, role)
    VALUES (_user_id, v_email, _role::public.app_role);
  END IF;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.can_approve_registration(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_approve_registration(uuid, uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.approve_registration(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_registration(uuid, text) TO authenticated, service_role;

DROP POLICY IF EXISTS "Evaluators can create evaluations" ON public.evaluations;
CREATE POLICY "Evaluators can create evaluations"
  ON public.evaluations FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = evaluator_id
    AND referee_id IS NOT NULL
    AND referee_id <> auth.uid()
    AND (
      public.is_admin(auth.uid())
      OR public.has_role(auth.uid(), 'evaluator'::public.app_role)
    )
  );

DROP POLICY IF EXISTS "Evaluators can update their draft evaluations" ON public.evaluations;
CREATE POLICY "Evaluators can update their draft evaluations"
  ON public.evaluations FOR UPDATE TO authenticated
  USING (
    auth.uid() = evaluator_id
    AND status = 'draft'
    AND (
      public.is_admin(auth.uid())
      OR public.has_role(auth.uid(), 'evaluator'::public.app_role)
    )
  )
  WITH CHECK (
    auth.uid() = evaluator_id
    AND referee_id IS NOT NULL
    AND referee_id <> auth.uid()
    AND (
      public.is_admin(auth.uid())
      OR public.has_role(auth.uid(), 'evaluator'::public.app_role)
    )
  );

DROP POLICY IF EXISTS "Evaluators can manage scores for their evaluations" ON public.evaluation_scores;
CREATE POLICY "Evaluators can manage scores for their evaluations"
  ON public.evaluation_scores FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.evaluations e
      WHERE e.id = evaluation_scores.evaluation_id
        AND e.evaluator_id = auth.uid()
        AND e.referee_id IS NOT NULL
        AND e.referee_id <> auth.uid()
        AND e.status = 'draft'
        AND (
          public.is_admin(auth.uid())
          OR public.has_role(auth.uid(), 'evaluator'::public.app_role)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.evaluations e
      WHERE e.id = evaluation_scores.evaluation_id
        AND e.evaluator_id = auth.uid()
        AND e.referee_id IS NOT NULL
        AND e.referee_id <> auth.uid()
        AND e.status = 'draft'
        AND (
          public.is_admin(auth.uid())
          OR public.has_role(auth.uid(), 'evaluator'::public.app_role)
        )
    )
  );

COMMIT;
