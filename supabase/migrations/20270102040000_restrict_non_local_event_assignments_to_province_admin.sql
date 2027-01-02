BEGIN;

DROP POLICY IF EXISTS "Admins can manage assignments" ON public.event_assignments;
CREATE POLICY "Admins can manage assignments"
ON public.event_assignments
AS PERMISSIVE
FOR ALL
TO authenticated
USING (
  public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.events scoped_event
      WHERE scoped_event.id = event_assignments.event_id
        AND scoped_event.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
        AND coalesce(scoped_event.tournament_scope, 'LOKAL_KABUPATEN'::public.tournament_scope) = 'LOKAL_KABUPATEN'::public.tournament_scope
    )
  )
)
WITH CHECK (
  public.is_admin_provinsi(auth.uid())
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND EXISTS (
      SELECT 1
      FROM public.events scoped_event
      WHERE scoped_event.id = event_assignments.event_id
        AND scoped_event.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
        AND coalesce(scoped_event.tournament_scope, 'LOKAL_KABUPATEN'::public.tournament_scope) = 'LOKAL_KABUPATEN'::public.tournament_scope
    )
  )
);

CREATE OR REPLACE FUNCTION public.transition_event_assignment_status(
  p_assignment_id uuid,
  p_target_status text,
  p_reason text DEFAULT NULL
)
RETURNS public.event_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_assignment public.event_assignments;
  v_old_status text;
  v_event_region uuid;
  v_event_scope public.tournament_scope;
  v_actor_role text := 'unauthorized';
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED_ACTOR: authenticated user required';
  END IF;

  SELECT * INTO v_assignment FROM public.event_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF v_assignment.id IS NULL OR v_assignment.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND';
  END IF;

  v_old_status := v_assignment.status;
  IF p_target_status IS NULL OR p_target_status NOT IN ('pending', 'confirmed', 'declined', 'cancelled') THEN
    RAISE EXCEPTION 'INVALID_STATUS: %', p_target_status;
  END IF;

  SELECT kabupaten_kota_id, tournament_scope
    INTO v_event_region, v_event_scope
  FROM public.events
  WHERE id = v_assignment.event_id;

  IF public.is_admin_provinsi(v_actor)
    OR public.has_role(v_actor, 'super_admin'::public.app_role) THEN
    v_actor_role := 'admin_provinsi';
  ELSIF public.has_role(v_actor, 'admin_kab_kota'::public.app_role) THEN
    IF coalesce(v_event_scope, 'LOKAL_KABUPATEN'::public.tournament_scope) IS DISTINCT FROM 'LOKAL_KABUPATEN'::public.tournament_scope THEN
      RAISE EXCEPTION 'NON_LOCAL_SCOPE_REQUIRES_PROVINCE_ADMIN';
    END IF;
    IF v_event_region IS NOT NULL
      AND v_event_region = public.get_user_kabupaten_kota(v_actor) THEN
      v_actor_role := 'admin_kab_kota';
    END IF;
  ELSIF v_assignment.referee_id = v_actor
    AND v_assignment.status = 'pending'
    AND p_target_status IN ('confirmed', 'declined') THEN
    v_actor_role := 'referee';
  END IF;

  IF v_actor_role = 'admin_provinsi' THEN
    IF (v_assignment.status = 'pending' AND p_target_status IN ('confirmed', 'cancelled'))
      OR (v_assignment.status = 'confirmed' AND p_target_status = 'cancelled') THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'INVALID_TRANSITION: % -> %', v_assignment.status, p_target_status;
    END IF;
  ELSIF v_actor_role = 'admin_kab_kota' THEN
    IF (v_assignment.status = 'pending' AND p_target_status IN ('confirmed', 'cancelled'))
      OR (v_assignment.status = 'confirmed' AND p_target_status = 'cancelled') THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'INVALID_TRANSITION: % -> %', v_assignment.status, p_target_status;
    END IF;
  ELSIF v_actor_role = 'referee' THEN
    IF v_assignment.status = 'pending' AND p_target_status IN ('confirmed', 'declined') THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'INVALID_TRANSITION: % -> %', v_assignment.status, p_target_status;
    END IF;
  ELSE
    IF public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
      AND v_event_region IS NOT NULL
      AND v_event_region != public.get_user_kabupaten_kota(v_actor) THEN
      RAISE EXCEPTION 'CROSS_REGION_ACCESS';
    END IF;
    RAISE EXCEPTION 'UNAUTHORIZED_ACTOR: % cannot mutate assignment status', v_actor;
  END IF;

  UPDATE public.event_assignments
  SET status = p_target_status,
      cancellation_reason = CASE WHEN p_target_status = 'cancelled' THEN COALESCE(p_reason, cancellation_reason) ELSE NULL END,
      cancelled_by = CASE WHEN p_target_status = 'cancelled' THEN v_actor ELSE cancelled_by END,
      updated_at = now()
  WHERE id = v_assignment.id
    AND status = v_old_status
  RETURNING * INTO v_assignment;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'CONCURRENT_STATUS_CHANGE';
  END IF;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, old_data, new_data, metadata)
  VALUES (
    'EVENT_ASSIGNMENT_STATUS_CHANGED',
    'event_assignments',
    v_assignment.id,
    v_actor,
    jsonb_build_object('status', v_old_status, 'referee_id', v_assignment.referee_id, 'event_id', v_assignment.event_id, 'reason', p_reason),
    jsonb_build_object('status', p_target_status, 'referee_id', v_assignment.referee_id, 'event_id', v_assignment.event_id, 'reason', p_reason, 'cancelled_by', CASE WHEN p_target_status = 'cancelled' THEN v_actor ELSE NULL END),
    jsonb_build_object('actor_role', v_actor_role, 'event_region', v_event_region, 'tournament_scope', v_event_scope::text, 'assignment_id', v_assignment.id, 'event_id', v_assignment.event_id, 'referee_id', v_assignment.referee_id)
  );

  RETURN v_assignment;
END;
$$;
REVOKE ALL ON FUNCTION public.transition_event_assignment_status(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.transition_event_assignment_status(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_event_assignment_status(uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.reactivate_event_assignment_rpc(
  p_assignment_id uuid,
  p_role text DEFAULT NULL
)
RETURNS public.event_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_assignment public.event_assignments;
  v_event public.events;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED_ACTOR: authenticated user required';
  END IF;

  SELECT * INTO v_assignment FROM public.event_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'ASSIGNMENT_NOT_FOUND';
  END IF;
  IF v_assignment.status NOT IN ('declined', 'cancelled') THEN
    RAISE EXCEPTION 'ASSIGNMENT_NOT_INACTIVE';
  END IF;

  SELECT * INTO v_event FROM public.events WHERE id = v_assignment.event_id;
  IF v_event.status IS DISTINCT FROM 'DISETUJUI' THEN
    RAISE EXCEPTION 'Event belum disetujui';
  END IF;

  IF NOT public.is_admin_provinsi(v_actor)
    AND NOT public.has_role(v_actor, 'super_admin'::public.app_role) THEN
    IF NOT public.has_role(v_actor, 'admin_kab_kota'::public.app_role) THEN
      RAISE EXCEPTION 'UNAUTHORIZED_ACTOR';
    END IF;
    IF coalesce(v_event.tournament_scope, 'LOKAL_KABUPATEN'::public.tournament_scope) IS DISTINCT FROM 'LOKAL_KABUPATEN'::public.tournament_scope THEN
      RAISE EXCEPTION 'NON_LOCAL_SCOPE_REQUIRES_PROVINCE_ADMIN';
    END IF;
    IF v_event.kabupaten_kota_id IS DISTINCT FROM public.get_user_kabupaten_kota(v_actor) THEN
      RAISE EXCEPTION 'CROSS_REGION_ACCESS';
    END IF;
  END IF;

  UPDATE public.event_assignments
  SET status = 'pending',
      role = CASE WHEN pg_catalog.btrim(coalesce(p_role, '')) IN ('UTAMA', 'CADANGAN') THEN p_role::public.referee_role ELSE role END,
      deleted_at = NULL,
      cancellation_reason = NULL,
      cancelled_by = NULL,
      updated_at = pg_catalog.now()
  WHERE id = p_assignment_id
  RETURNING * INTO v_assignment;

  UPDATE public.assignment_notifications
  SET notification_kind = 'assignment_offer',
      whatsapp_status = 'pending',
      whatsapp_sent_at = NULL,
      whatsapp_error_code = NULL,
      whatsapp_message_id = NULL,
      whatsapp_request_id = NULL,
      updated_at = pg_catalog.now()
  WHERE assignment_id = p_assignment_id;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, old_data, new_data, metadata)
  VALUES (
    'EVENT_ASSIGNMENT_REACTIVATED',
    'event_assignments',
    p_assignment_id,
    v_actor,
    pg_catalog.jsonb_build_object('status', 'inactive'),
    pg_catalog.jsonb_build_object('status', 'pending'),
    pg_catalog.jsonb_build_object('assignment_id', p_assignment_id, 'event_id', v_assignment.event_id, 'referee_id', v_assignment.referee_id, 'tournament_scope', v_event.tournament_scope::text)
  );

  RETURN v_assignment;
END;
$$;
REVOKE ALL ON FUNCTION public.reactivate_event_assignment_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reactivate_event_assignment_rpc(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_referee_dispatcher_readiness(
  p_event_id uuid,
  p_kabupaten_kota_id uuid
)
RETURNS TABLE (
  referee_id uuid,
  full_name text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  license_level text,
  is_license_active boolean,
  latest_fitness_date date,
  latest_fitness_type text,
  latest_fitness_status text,
  fitness_clearance_status text,
  has_schedule_conflict boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  event_region_id uuid;
  event_start_date date;
  event_end_date date;
  event_status text;
  event_scope public.tournament_scope;
  caller_id uuid := auth.uid();
  caller_is_province boolean;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT e.kabupaten_kota_id, e.start_date, e.end_date, e.status::text, e.tournament_scope
    INTO event_region_id, event_start_date, event_end_date, event_status, event_scope
  FROM public.events AS e
  WHERE e.id = p_event_id;

  IF NOT FOUND OR event_region_id IS DISTINCT FROM p_kabupaten_kota_id THEN
    RAISE EXCEPTION 'EVENT_REGION_MISMATCH' USING ERRCODE = '22023';
  END IF;
  IF event_status <> 'DISETUJUI' THEN
    RAISE EXCEPTION 'EVENT_NOT_APPROVED' USING ERRCODE = '22023';
  END IF;
  IF event_start_date IS NULL THEN
    RAISE EXCEPTION 'EVENT_DATES_MISSING' USING ERRCODE = '22023';
  END IF;

  caller_is_province := public.is_admin_provinsi(caller_id)
    OR public.has_role(caller_id, 'super_admin'::public.app_role);

  IF NOT caller_is_province
    AND NOT (
      public.has_role(caller_id, 'admin_kab_kota'::public.app_role)
      AND coalesce(event_scope, 'LOKAL_KABUPATEN'::public.tournament_scope) = 'LOKAL_KABUPATEN'::public.tournament_scope
      AND public.is_same_region(p_kabupaten_kota_id, caller_id)
    ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    referee_profile.id,
    referee_profile.full_name::text,
    referee_profile.kabupaten_kota_id,
    region.name::text,
    coalesce(active_license.license_level::text, referee_profile.license_level::text),
    coalesce(active_license.is_active, referee_profile.license_level IS NOT NULL AND referee_profile.is_active, false),
    latest_test.test_date,
    latest_test.test_type::text,
    latest_test.status::text,
    CASE
      WHEN latest_test.test_date IS NULL THEN 'missing'
      WHEN latest_test.status = 'failed' THEN 'failed'
      WHEN latest_test.test_date < current_date - 365 THEN 'stale'
      ELSE 'passed'
    END::text,
    EXISTS (
      SELECT 1
      FROM public.event_assignments AS assignment
      JOIN public.events AS assigned_event ON assigned_event.id = assignment.event_id
      WHERE assignment.referee_id = referee_profile.id
        AND assignment.event_id <> p_event_id
        AND assignment.status IN ('pending', 'confirmed')
        AND assigned_event.deleted_at IS NULL
        AND assigned_event.start_date <= coalesce(event_end_date, event_start_date)
        AND coalesce(assigned_event.end_date, assigned_event.start_date) >= event_start_date
    )
  FROM public.profiles AS referee_profile
  LEFT JOIN public.kabupaten_kota AS region ON region.id = referee_profile.kabupaten_kota_id
  LEFT JOIN LATERAL (
    SELECT license.license_level, license.is_active
    FROM public.referee_licenses AS license
    WHERE license.user_id = referee_profile.id
    ORDER BY license.is_active DESC, license.issued_date DESC NULLS LAST, license.created_at DESC
    LIMIT 1
  ) AS active_license ON true
  LEFT JOIN LATERAL (
    SELECT fitness.test_date, fitness.test_type, fitness.status
    FROM public.referee_fitness_tests AS fitness
    WHERE fitness.user_id = referee_profile.id
    ORDER BY fitness.test_date DESC, fitness.created_at DESC
    LIMIT 1
  ) AS latest_test ON true
  WHERE referee_profile.is_active IS TRUE
    AND public.has_role(referee_profile.id, 'wasit'::public.app_role)
    AND (
      (caller_is_province AND coalesce(event_scope, 'LOKAL_KABUPATEN'::public.tournament_scope) <> 'LOKAL_KABUPATEN'::public.tournament_scope)
      OR (NOT caller_is_province AND referee_profile.kabupaten_kota_id = p_kabupaten_kota_id)
      OR (caller_is_province AND coalesce(event_scope, 'LOKAL_KABUPATEN'::public.tournament_scope) = 'LOKAL_KABUPATEN'::public.tournament_scope AND referee_profile.kabupaten_kota_id = p_kabupaten_kota_id)
    )
  ORDER BY referee_profile.full_name;
END;
$$;
REVOKE ALL ON FUNCTION public.get_referee_dispatcher_readiness(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referee_dispatcher_readiness(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_referees(
  _license_level text DEFAULT NULL,
  _is_active boolean DEFAULT NULL,
  _kabupaten_kota_id uuid DEFAULT NULL,
  _search text DEFAULT NULL,
  _limit integer DEFAULT 100,
  _offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid,
  full_name text,
  birth_date date,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  license_level text,
  license_expiry date,
  profile_photo_url text,
  is_active boolean,
  is_profile_complete boolean,
  afk_origin text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_is_province_admin boolean;
  v_is_admin_kab_kota boolean;
  v_effective_region uuid;
BEGIN
  v_is_province_admin := public.is_admin_provinsi(v_actor_id)
    OR public.has_role(v_actor_id, 'super_admin'::public.app_role);
  v_is_admin_kab_kota := v_actor_id IS NOT NULL
    AND public.has_role(v_actor_id, 'admin_kab_kota'::public.app_role);

  IF NOT v_is_province_admin AND NOT v_is_admin_kab_kota THEN
    RETURN;
  END IF;

  IF v_is_admin_kab_kota AND NOT v_is_province_admin THEN
    v_effective_region := public.get_user_kabupaten_kota(v_actor_id);
    IF v_effective_region IS NULL
      OR (_kabupaten_kota_id IS NOT NULL AND _kabupaten_kota_id <> v_effective_region) THEN
      RETURN;
    END IF;
  ELSE
    v_effective_region := _kabupaten_kota_id;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.full_name::text,
    p.birth_date,
    p.kabupaten_kota_id,
    kk.name::text,
    p.license_level::text,
    p.license_expiry,
    p.profile_photo_url,
    p.is_active,
    p.is_profile_complete,
    p.afk_origin::text,
    p.created_at
  FROM public.profiles p
  INNER JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'wasit'::public.app_role
  LEFT JOIN public.kabupaten_kota kk ON kk.id = p.kabupaten_kota_id
  WHERE p.deleted_at IS NULL
    AND (v_is_province_admin OR v_is_admin_kab_kota OR p.is_active IS TRUE)
    AND (v_effective_region IS NULL OR p.kabupaten_kota_id = v_effective_region)
    AND (_license_level IS NULL OR p.license_level::text = _license_level)
    AND (_is_active IS NULL OR p.is_active = _is_active)
    AND (
      _search IS NULL
      OR p.full_name ILIKE '%' || _search || '%'
      OR p.license_level::text ILIKE '%' || _search || '%'
      OR p.afk_origin ILIKE '%' || _search || '%'
    )
  ORDER BY p.full_name
  LIMIT GREATEST(0, LEAST(COALESCE(_limit, 100), 500))
  OFFSET GREATEST(0, COALESCE(_offset, 0));
END;
$$;
REVOKE ALL ON FUNCTION public.get_referees(text, boolean, uuid, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referees(text, boolean, uuid, text, integer, integer) TO authenticated, service_role;

COMMIT;
