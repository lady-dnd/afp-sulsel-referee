-- 1. Tighten public-role RLS policies that call get_user_kabupaten_kota so anon revoke is safe
DROP POLICY IF EXISTS "Admin kab_kota can manage pengurus in their region" ON public.pengurus;
CREATE POLICY "Admin kab_kota can manage pengurus in their region"
  ON public.pengurus
  FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND level = 'KAB_KOTA'::public.pengurus_level
    AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND level = 'KAB_KOTA'::public.pengurus_level
    AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
  );

DROP POLICY IF EXISTS "Admin kab_kota can view profiles in their region" ON public.profiles;
CREATE POLICY "Admin kab_kota can view profiles in their region"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
  );

DROP POLICY IF EXISTS "Admin kab_kota can update profiles in their region" ON public.profiles;
CREATE POLICY "Admin kab_kota can update profiles in their region"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
    AND kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
  );

-- 2. Bind region/approval helper functions to caller and revoke anon/public execute
CREATE OR REPLACE FUNCTION public.get_user_kabupaten_kota(_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL
      OR _user_id = auth.uid()
      OR public.is_admin_provinsi(auth.uid())
    THEN (SELECT kabupaten_kota_id FROM public.profiles WHERE id = _user_id)
    ELSE NULL
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_user_kabupaten_kota(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_kabupaten_kota(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_accessible_regions(_user_id uuid)
RETURNS SETOF uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
    AND _user_id <> auth.uid()
    AND NOT public.is_admin_provinsi(auth.uid())
  THEN
    RETURN;
  END IF;

  IF public.is_admin_provinsi(_user_id) THEN
    RETURN QUERY SELECT id FROM public.kabupaten_kota;
  ELSE
    RETURN QUERY
      SELECT kabupaten_kota_id
      FROM public.profiles
      WHERE id = _user_id
        AND kabupaten_kota_id IS NOT NULL;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_accessible_regions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_accessible_regions(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_access_region(_user_id uuid, _kabupaten_kota_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL
      AND _user_id <> auth.uid()
      AND NOT public.is_admin_provinsi(auth.uid())
    THEN false
    ELSE
      public.is_admin_provinsi(_user_id)
      OR (public.has_role(_user_id, 'admin_kab_kota'::public.app_role) AND public.get_user_kabupaten_kota(_user_id) = _kabupaten_kota_id)
      OR (public.get_user_kabupaten_kota(_user_id) = _kabupaten_kota_id)
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.can_access_region(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_region(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_approve_registration(_admin_id uuid, _user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL
      AND NOT public.is_admin_provinsi(auth.uid())
      AND (_admin_id <> auth.uid() OR NOT public.is_admin(auth.uid()))
    THEN false
    ELSE
      public.is_admin_provinsi(_admin_id)
      OR (
        public.has_role(_admin_id, 'admin_kab_kota'::public.app_role)
        AND (SELECT kabupaten_kota_id FROM public.profiles WHERE id = _user_id) = public.get_user_kabupaten_kota(_admin_id)
      )
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.can_approve_registration(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_approve_registration(uuid, uuid) TO authenticated, service_role;

-- 3. Prevent club managers from poaching/moving arbitrary players
CREATE OR REPLACE FUNCTION public.affiliate_player_to_club_rpc(
  p_player_id uuid,
  p_club_id uuid,
  p_started_at date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller uuid := (SELECT auth.uid());
  v_is_admin boolean := false;
  v_is_club_manager boolean := false;
  affiliation_id uuid;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_is_admin := public.is_admin_provinsi(caller)
    OR (
      public.has_role(caller, 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.clubs AS club
        WHERE club.id = p_club_id
          AND public.is_same_region(club.kabupaten_kota_id, caller)
      )
    );

  v_is_club_manager := EXISTS (
    SELECT 1 FROM public.clubs AS club
    JOIN public.club_managers AS manager ON manager.club_id = club.id
    WHERE club.id = p_club_id
      AND manager.is_active = true
      AND manager.user_id = caller
  );

  IF NOT (v_is_admin OR v_is_club_manager) THEN
    RAISE EXCEPTION 'Only an active club manager or authorized administrator may affiliate players';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = p_player_id) THEN
    RAISE EXCEPTION 'Player not found';
  END IF;

  IF NOT v_is_admin THEN
    IF EXISTS (
      SELECT 1 FROM public.player_club_affiliations pca
      WHERE pca.player_id = p_player_id
        AND pca.is_active = true
        AND pca.club_id <> p_club_id
    ) THEN
      RAISE EXCEPTION 'Pemain masih terafiliasi aktif dengan klub lain; perpindahan harus disetujui admin';
    END IF;

    IF NOT (
      EXISTS (
        SELECT 1 FROM public.players p
        WHERE p.id = p_player_id
          AND p.created_by = caller
      )
      OR EXISTS (
        SELECT 1 FROM public.player_club_affiliations pca
        WHERE pca.player_id = p_player_id
          AND pca.club_id = p_club_id
      )
    ) THEN
      RAISE EXCEPTION 'Manajer klub hanya dapat mengafiliasikan pemain yang didaftarkan sendiri atau sudah terdaftar di klub ini';
    END IF;
  END IF;

  UPDATE public.player_club_affiliations
  SET is_active = false,
      ended_at = COALESCE(p_started_at, current_date)
  WHERE player_id = p_player_id
    AND is_active = true;

  INSERT INTO public.player_club_affiliations (
    player_id, club_id, is_active, started_at, ended_at
  ) VALUES (
    p_player_id, p_club_id, true, COALESCE(p_started_at, current_date), NULL
  )
  ON CONFLICT (player_id, club_id) DO UPDATE
  SET is_active = true,
      started_at = COALESCE(EXCLUDED.started_at, public.player_club_affiliations.started_at),
      ended_at = NULL
  RETURNING id INTO affiliation_id;

  RETURN affiliation_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.affiliate_player_to_club_rpc(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.affiliate_player_to_club_rpc(uuid, uuid, date) TO authenticated, service_role;

-- 4. Guard discussion_topics.is_pinned / is_locked so only admins can change them
CREATE OR REPLACE FUNCTION public.guard_discussion_topic_moderation_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (COALESCE(NEW.is_pinned, false) = true OR COALESCE(NEW.is_locked, false) = true)
      AND auth.uid() IS NOT NULL
      AND NOT public.is_admin(auth.uid())
    THEN
      RAISE EXCEPTION 'Hanya admin yang dapat menyematkan atau mengunci diskusi';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF (NEW.is_pinned IS DISTINCT FROM OLD.is_pinned OR NEW.is_locked IS DISTINCT FROM OLD.is_locked)
      AND auth.uid() IS NOT NULL
      AND NOT public.is_admin(auth.uid())
    THEN
      RAISE EXCEPTION 'Hanya admin yang dapat mengubah status sematan atau kunci diskusi';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_discussion_topic_moderation_fields ON public.discussion_topics;
CREATE TRIGGER trg_guard_discussion_topic_moderation_fields
  BEFORE INSERT OR UPDATE ON public.discussion_topics
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_discussion_topic_moderation_fields();

-- 5. Restrict get_booked_event_dates & check_event_schedule_conflict to authenticated panitia/admins
CREATE OR REPLACE FUNCTION public.get_booked_event_dates(
  p_kabupaten_kota_id uuid,
  p_exclude_event_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(event_id uuid, event_name text, start_date date, end_date date, status text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF v_caller IS NULL OR NOT (
      public.is_admin(v_caller)
      OR public.has_role(v_caller, 'panitia'::public.app_role)
    ) THEN
      RAISE EXCEPTION 'Authorization required to inspect booked event dates';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    e.id AS event_id,
    CASE
      WHEN e.status = 'DISETUJUI'
        OR v_caller IS NULL
        OR public.is_admin(v_caller)
        OR e.created_by = v_caller
        OR e.organizer_user_id = v_caller
      THEN e.name
      ELSE 'Tanggal Sudah Dibooking'
    END AS event_name,
    COALESCE(e.start_date, e.date) AS start_date,
    COALESCE(e.end_date, e.start_date, e.date) AS end_date,
    e.status AS status
  FROM public.events e
  WHERE e.deleted_at IS NULL
    AND e.kabupaten_kota_id = p_kabupaten_kota_id
    AND e.status IN ('DIAJUKAN', 'DISETUJUI')
    AND (p_exclude_event_id IS NULL OR e.id <> p_exclude_event_id)
  ORDER BY COALESCE(e.start_date, e.date) ASC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_booked_event_dates(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booked_event_dates(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_event_schedule_conflict(
  p_kabupaten_kota_id uuid,
  p_start_date date,
  p_end_date date,
  p_exclude_event_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
  conflict_event_id uuid,
  conflict_event_name text,
  conflict_start_date date,
  conflict_end_date date,
  conflict_status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF v_caller IS NULL OR NOT (
      public.is_admin(v_caller)
      OR public.has_role(v_caller, 'panitia'::public.app_role)
    ) THEN
      RAISE EXCEPTION 'Authorization required to check event schedule conflicts';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    e.id AS conflict_event_id,
    CASE
      WHEN e.status = 'DISETUJUI'
        OR v_caller IS NULL
        OR public.is_admin(v_caller)
        OR e.created_by = v_caller
        OR e.organizer_user_id = v_caller
      THEN e.name
      ELSE 'Tanggal Sudah Dibooking'
    END AS conflict_event_name,
    COALESCE(e.start_date, e.date) AS conflict_start_date,
    COALESCE(e.end_date, e.start_date, e.date) AS conflict_end_date,
    e.status AS conflict_status
  FROM public.events e
  WHERE e.deleted_at IS NULL
    AND e.kabupaten_kota_id = p_kabupaten_kota_id
    AND e.status IN ('DIAJUKAN', 'DISETUJUI')
    AND (p_exclude_event_id IS NULL OR e.id <> p_exclude_event_id)
    AND COALESCE(e.start_date, e.date) <= p_end_date
    AND COALESCE(e.end_date, e.start_date, e.date) >= p_start_date
  ORDER BY COALESCE(e.start_date, e.date) ASC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_event_schedule_conflict(uuid, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_event_schedule_conflict(uuid, date, date, uuid) TO authenticated, service_role;

-- 6. Guard auto_mark_expired_cards to admin/service_role only
CREATE OR REPLACE FUNCTION public.auto_mark_expired_cards()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  updated_count integer;
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN
      RAISE EXCEPTION 'Admin access required';
    END IF;
  END IF;

  UPDATE public.referee_cards
  SET status = 'expired',
      updated_at = now()
  WHERE status = 'active'
    AND expires_at < now()
    AND expires_at IS NOT NULL;
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN json_build_object(
    'success', true,
    'cards_marked_expired', updated_count,
    'executed_at', now()
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.auto_mark_expired_cards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auto_mark_expired_cards() TO authenticated, service_role;

-- 7. Tighten event_assignments SELECT/UPDATE policies (active role, non-deleted, non-cancelled)
DROP POLICY IF EXISTS "Admins can view all assignments" ON public.event_assignments;
CREATE POLICY "Admins can view all assignments"
  ON public.event_assignments
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_provinsi(auth.uid())
    OR (
      public.has_role(auth.uid(), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.events scoped_event
        WHERE scoped_event.id = event_assignments.event_id
          AND scoped_event.kabupaten_kota_id = public.get_user_kabupaten_kota(auth.uid())
      )
    )
    OR (
      deleted_at IS NULL
      AND public.has_role(auth.uid(), 'panitia'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.events own_event
        WHERE own_event.id = event_assignments.event_id
          AND (own_event.created_by = auth.uid() OR own_event.organizer_user_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Referees can view their own assignments" ON public.event_assignments;
CREATE POLICY "Referees can view their own assignments"
  ON public.event_assignments
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = referee_id
    AND deleted_at IS NULL
    AND status <> 'cancelled'
    AND public.has_role(auth.uid(), 'wasit'::public.app_role)
  );

DROP POLICY IF EXISTS "Referees can update their own assignment status" ON public.event_assignments;
CREATE POLICY "Referees can update their own assignment status"
  ON public.event_assignments
  FOR UPDATE
  TO authenticated
  USING (
    referee_id = auth.uid()
    AND deleted_at IS NULL
    AND status <> 'cancelled'
    AND public.has_role(auth.uid(), 'wasit'::public.app_role)
  )
  WITH CHECK (
    referee_id = auth.uid()
    AND deleted_at IS NULL
    AND public.has_role(auth.uid(), 'wasit'::public.app_role)
    AND status = ANY (ARRAY['confirmed'::text, 'declined'::text])
  );

-- 8. Authorize check_player_match_eligibility caller against match/event/player
CREATE OR REPLACE FUNCTION public.check_player_match_eligibility(
  p_match_id uuid,
  p_player_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_event_id uuid;
  v_home_team_id uuid;
  v_away_team_id uuid;
  v_match_date date;
  v_unpaid_count integer := 0;
  v_unpaid_total numeric(12, 2) := 0;
  v_has_red_card boolean := false;
  v_yellow_count integer := 0;
BEGIN
  IF v_caller IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT event_id, home_team_id, away_team_id, match_date
  INTO v_event_id, v_home_team_id, v_away_team_id, v_match_date
  FROM public.event_matches
  WHERE id = p_match_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match not found';
  END IF;

  IF v_caller IS NOT NULL AND NOT (
    public.is_admin(v_caller)
    OR EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = v_event_id
        AND (e.created_by = v_caller OR e.organizer_user_id = v_caller)
    )
    OR EXISTS (
      SELECT 1 FROM public.event_assignments ea
      WHERE ea.event_id = v_event_id
        AND ea.referee_id = v_caller
        AND ea.deleted_at IS NULL
        AND ea.status <> 'cancelled'
    )
    OR EXISTS (
      SELECT 1 FROM public.event_teams et
      WHERE et.id IN (v_home_team_id, v_away_team_id)
        AND (
          et.created_by = v_caller
          OR (et.club_id IS NOT NULL AND public.is_club_manager(v_caller, et.club_id))
          OR (et.school_id IS NOT NULL AND public.is_school_manager(v_caller, et.school_id))
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = p_player_id
        AND p.created_by = v_caller
    )
  ) THEN
    RAISE EXCEPTION 'Tidak memiliki izin untuk memeriksa kelayakan pemain pada pertandingan ini';
  END IF;

  SELECT COUNT(*), COALESCE(SUM(fine_amount), 0)
  INTO v_unpaid_count, v_unpaid_total
  FROM public.match_card_fines
  WHERE event_id = v_event_id
    AND player_id = p_player_id
    AND match_id <> p_match_id
    AND payment_status = 'UNPAID';

  IF v_unpaid_count > 0 THEN
    RETURN pg_catalog.jsonb_build_object(
      'is_eligible', false,
      'code', 'UNPAID_FINE',
      'unpaid_fines_count', v_unpaid_count,
      'unpaid_amount', v_unpaid_total,
      'message', 'Pemain memiliki denda kartu belum lunas sebesar Rp ' || v_unpaid_total::text
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.match_incidents AS i
    JOIN public.event_matches AS m ON m.id = i.match_id
    WHERE m.event_id = v_event_id
      AND i.player_id = p_player_id
      AND i.incident_type_code = 'red_card'
      AND i.match_id <> p_match_id
      AND COALESCE(m.status_code, m.status::public.match_status) = 'completed'
      AND m.match_date <= v_match_date
  ) INTO v_has_red_card;

  IF v_has_red_card THEN
    RETURN pg_catalog.jsonb_build_object(
      'is_eligible', false,
      'code', 'RED_CARD_SUSPENSION',
      'message', 'Pemain sedang dalam masa sanksi kartu merah'
    );
  END IF;

  SELECT COUNT(*)
  INTO v_yellow_count
  FROM public.match_incidents AS i
  JOIN public.event_matches AS m ON m.id = i.match_id
  WHERE m.event_id = v_event_id
    AND i.player_id = p_player_id
    AND i.match_id <> p_match_id
    AND i.incident_type_code = 'yellow_card'
    AND COALESCE(m.status_code, m.status::public.match_status) = 'completed';

  IF v_yellow_count >= 2 THEN
    RETURN pg_catalog.jsonb_build_object(
      'is_eligible', false,
      'code', 'YELLOW_ACCUMULATION',
      'yellow_cards', v_yellow_count,
      'message', 'Pemain sedang dalam masa sanksi akumulasi kartu kuning'
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'is_eligible', true,
    'code', 'ELIGIBLE',
    'message', 'Pemain memenuhi syarat bertanding'
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_player_match_eligibility(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_player_match_eligibility(uuid, uuid) TO authenticated, service_role;

-- 9. Protect get_honor_statistics
CREATE OR REPLACE FUNCTION public.get_honor_statistics(_referee_id uuid DEFAULT NULL::uuid)
RETURNS TABLE(
  referee_id uuid,
  total_verified bigint,
  total_pending bigint,
  total_rejected bigint,
  total_earned bigint,
  pending_amount bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_is_provinsi boolean := false;
  v_is_kab_kota boolean := false;
  v_caller_region uuid := NULL;
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF v_caller IS NULL THEN
      RAISE EXCEPTION 'Authentication required';
    END IF;
    v_is_provinsi := public.is_admin_provinsi(v_caller);
    v_is_kab_kota := public.has_role(v_caller, 'admin_kab_kota'::public.app_role);
    IF NOT v_is_provinsi AND NOT v_is_kab_kota THEN
      IF _referee_id IS NULL OR _referee_id <> v_caller THEN
        RAISE EXCEPTION 'Forbidden: you can only view your own honor statistics';
      END IF;
    ELSIF v_is_kab_kota AND NOT v_is_provinsi THEN
      v_caller_region := public.get_user_kabupaten_kota(v_caller);
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    h.referee_id,
    COUNT(*) FILTER (WHERE h.status = 'verified') AS total_verified,
    COUNT(*) FILTER (WHERE h.status = 'submitted') AS total_pending,
    COUNT(*) FILTER (WHERE h.status = 'rejected') AS total_rejected,
    COALESCE(SUM(h.amount) FILTER (WHERE h.status = 'verified'), 0)::bigint AS total_earned,
    COALESCE(SUM(h.amount) FILTER (WHERE h.status = 'submitted'), 0)::bigint AS pending_amount
  FROM public.honors h
  LEFT JOIN public.profiles p ON p.id = h.referee_id
  WHERE (_referee_id IS NULL OR h.referee_id = _referee_id)
    AND (v_caller_region IS NULL OR p.kabupaten_kota_id = v_caller_region)
  GROUP BY h.referee_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_honor_statistics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_honor_statistics(uuid) TO authenticated, service_role;

-- 10. Tighten event_approvals SELECT policies to require active role membership
DROP POLICY IF EXISTS "Admins can view event approvals" ON public.event_approvals;
CREATE POLICY "Admins can view event approvals"
  ON public.event_approvals
  FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Event creators and approvers can view event approvals" ON public.event_approvals;
CREATE POLICY "Event creators and approvers can view event approvals"
  ON public.event_approvals
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR (
      public.has_role(auth.uid(), 'panitia'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.events e
        WHERE e.id = event_approvals.event_id
          AND (e.created_by = auth.uid() OR e.organizer_user_id = auth.uid())
      )
    )
  );

-- 11. Protect get_admin_dashboard_summary, get_referee_income_summary, get_referee_event_count
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_summary(
  _kabupaten_kota_id uuid DEFAULT NULL::uuid,
  _start_date date DEFAULT NULL::date,
  _end_date date DEFAULT NULL::date
)
RETURNS TABLE(
  total_referees bigint,
  active_referees bigint,
  total_events bigint,
  completed_events bigint,
  total_verified_income bigint,
  total_pending_income bigint,
  avg_income_per_referee numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_effective_region uuid := _kabupaten_kota_id;
  v_caller_region uuid;
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF v_caller IS NULL OR NOT public.is_admin(v_caller) THEN
      RAISE EXCEPTION 'Admin access required';
    END IF;
    IF NOT public.is_admin_provinsi(v_caller) THEN
      v_caller_region := public.get_user_kabupaten_kota(v_caller);
      IF _kabupaten_kota_id IS NOT NULL AND _kabupaten_kota_id <> v_caller_region THEN
        RAISE EXCEPTION 'Forbidden: outside assigned region';
      END IF;
      v_effective_region := v_caller_region;
    END IF;
  END IF;

  RETURN QUERY
  WITH referee_stats AS (
    SELECT
      COUNT(DISTINCT p.id) AS total_referees,
      COUNT(DISTINCT p.id) FILTER (WHERE p.is_active = true) AS active_referees
    FROM public.profiles p
    INNER JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'wasit'
    WHERE (v_effective_region IS NULL OR p.kabupaten_kota_id = v_effective_region)
  ),
  event_stats AS (
    SELECT
      COUNT(DISTINCT e.id) AS total_events,
      COUNT(DISTINCT e.id) FILTER (WHERE e.status = 'SELESAI') AS completed_events
    FROM public.events e
    WHERE (v_effective_region IS NULL OR e.kabupaten_kota_id = v_effective_region)
      AND (_start_date IS NULL OR e.date >= _start_date)
      AND (_end_date IS NULL OR e.date <= _end_date)
  ),
  income_stats AS (
    SELECT
      COALESCE(SUM(h.amount) FILTER (WHERE h.status = 'verified'), 0) AS total_verified_income,
      COALESCE(SUM(h.amount) FILTER (WHERE h.status = 'submitted'), 0) AS total_pending_income
    FROM public.honors h
    LEFT JOIN public.events e ON e.id = h.event_id
    LEFT JOIN public.profiles p ON p.id = h.referee_id
    WHERE (v_effective_region IS NULL OR p.kabupaten_kota_id = v_effective_region)
      AND (_start_date IS NULL OR e.date >= _start_date OR h.event_id IS NULL)
      AND (_end_date IS NULL OR e.date <= _end_date OR h.event_id IS NULL)
  )
  SELECT
    rs.total_referees,
    rs.active_referees,
    es.total_events,
    es.completed_events,
    ins.total_verified_income::bigint,
    ins.total_pending_income::bigint,
    CASE WHEN rs.total_referees > 0
      THEN ROUND(ins.total_verified_income::numeric / rs.total_referees, 2)
      ELSE 0
    END AS avg_income_per_referee
  FROM referee_stats rs, event_stats es, income_stats ins;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_admin_dashboard_summary(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary(uuid, date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_referee_income_summary(
  _kabupaten_kota_id uuid DEFAULT NULL::uuid,
  _start_date date DEFAULT NULL::date,
  _end_date date DEFAULT NULL::date
)
RETURNS TABLE(
  referee_id uuid,
  referee_name text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  total_verified_income bigint,
  total_pending_income bigint,
  verified_count bigint,
  pending_count bigint,
  rejected_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_effective_region uuid := _kabupaten_kota_id;
  v_caller_region uuid;
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF v_caller IS NULL OR NOT public.is_admin(v_caller) THEN
      RAISE EXCEPTION 'Admin access required';
    END IF;
    IF NOT public.is_admin_provinsi(v_caller) THEN
      v_caller_region := public.get_user_kabupaten_kota(v_caller);
      IF _kabupaten_kota_id IS NOT NULL AND _kabupaten_kota_id <> v_caller_region THEN
        RAISE EXCEPTION 'Forbidden: outside assigned region';
      END IF;
      v_effective_region := v_caller_region;
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    p.id AS referee_id,
    p.full_name AS referee_name,
    p.kabupaten_kota_id,
    kk.name AS kabupaten_kota_name,
    COALESCE(SUM(h.amount) FILTER (WHERE h.status = 'verified'), 0)::bigint AS total_verified_income,
    COALESCE(SUM(h.amount) FILTER (WHERE h.status = 'submitted'), 0)::bigint AS total_pending_income,
    COUNT(*) FILTER (WHERE h.status = 'verified') AS verified_count,
    COUNT(*) FILTER (WHERE h.status = 'submitted') AS pending_count,
    COUNT(*) FILTER (WHERE h.status = 'rejected') AS rejected_count
  FROM public.profiles p
  INNER JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'wasit'
  LEFT JOIN public.honors h ON h.referee_id = p.id
  LEFT JOIN public.events e ON e.id = h.event_id
  LEFT JOIN public.kabupaten_kota kk ON kk.id = p.kabupaten_kota_id
  WHERE (v_effective_region IS NULL OR p.kabupaten_kota_id = v_effective_region)
    AND (_start_date IS NULL OR e.date >= _start_date OR h.event_id IS NULL)
    AND (_end_date IS NULL OR e.date <= _end_date OR h.event_id IS NULL)
  GROUP BY p.id, p.full_name, p.kabupaten_kota_id, kk.name
  ORDER BY total_verified_income DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_referee_income_summary(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referee_income_summary(uuid, date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_referee_event_count(
  _kabupaten_kota_id uuid DEFAULT NULL::uuid,
  _start_date date DEFAULT NULL::date,
  _end_date date DEFAULT NULL::date
)
RETURNS TABLE(
  referee_id uuid,
  referee_name text,
  kabupaten_kota_id uuid,
  kabupaten_kota_name text,
  total_events bigint,
  completed_events bigint,
  pending_events bigint,
  cancelled_events bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_effective_region uuid := _kabupaten_kota_id;
  v_caller_region uuid;
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF v_caller IS NULL OR NOT public.is_admin(v_caller) THEN
      RAISE EXCEPTION 'Admin access required';
    END IF;
    IF NOT public.is_admin_provinsi(v_caller) THEN
      v_caller_region := public.get_user_kabupaten_kota(v_caller);
      IF _kabupaten_kota_id IS NOT NULL AND _kabupaten_kota_id <> v_caller_region THEN
        RAISE EXCEPTION 'Forbidden: outside assigned region';
      END IF;
      v_effective_region := v_caller_region;
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    p.id AS referee_id,
    p.full_name AS referee_name,
    p.kabupaten_kota_id,
    kk.name AS kabupaten_kota_name,
    COUNT(DISTINCT ea.event_id) AS total_events,
    COUNT(DISTINCT ea.event_id) FILTER (WHERE ea.status = 'completed') AS completed_events,
    COUNT(DISTINCT ea.event_id) FILTER (WHERE ea.status = 'pending' OR ea.status = 'confirmed') AS pending_events,
    COUNT(DISTINCT ea.event_id) FILTER (WHERE ea.status = 'cancelled') AS cancelled_events
  FROM public.profiles p
  INNER JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'wasit'
  LEFT JOIN public.event_assignments ea ON ea.referee_id = p.id AND ea.deleted_at IS NULL
  LEFT JOIN public.events e ON e.id = ea.event_id
  LEFT JOIN public.kabupaten_kota kk ON kk.id = p.kabupaten_kota_id
  WHERE (v_effective_region IS NULL OR p.kabupaten_kota_id = v_effective_region)
    AND (_start_date IS NULL OR e.date >= _start_date OR ea.event_id IS NULL)
    AND (_end_date IS NULL OR e.date <= _end_date OR ea.event_id IS NULL)
  GROUP BY p.id, p.full_name, p.kabupaten_kota_id, kk.name
  ORDER BY total_events DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_referee_event_count(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referee_event_count(uuid, date, date) TO authenticated, service_role;

-- 12. Restrict event_categories mutations to event organizers (panitia) and admin_provinsi (not admin_kab_kota)
DROP POLICY IF EXISTS "Event managers insert categories" ON public.event_categories;
CREATE POLICY "Event managers insert categories"
  ON public.event_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.events event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (
              event_row.created_by = (SELECT auth.uid())
              OR event_row.organizer_user_id = (SELECT auth.uid())
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS "Event managers update categories" ON public.event_categories;
CREATE POLICY "Event managers update categories"
  ON public.event_categories
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (
              event_row.created_by = (SELECT auth.uid())
              OR event_row.organizer_user_id = (SELECT auth.uid())
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.events event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (
              event_row.created_by = (SELECT auth.uid())
              OR event_row.organizer_user_id = (SELECT auth.uid())
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS "Event managers delete categories" ON public.event_categories;
CREATE POLICY "Event managers delete categories"
  ON public.event_categories
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events event_row
      WHERE event_row.id = event_categories.event_id
        AND (
          public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'panitia'::public.app_role)
            AND (
              event_row.created_by = (SELECT auth.uid())
              OR event_row.organizer_user_id = (SELECT auth.uid())
            )
          )
        )
    )
  );

-- 13. Protect get_audit_logs (admin only)
CREATE OR REPLACE FUNCTION public.get_audit_logs(
  _entity_type text DEFAULT NULL::text,
  _entity_id uuid DEFAULT NULL::uuid,
  _action text DEFAULT NULL::text,
  _actor_id uuid DEFAULT NULL::uuid,
  _start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
  _end_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
  _limit integer DEFAULT 100,
  _offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid,
  action text,
  entity_type text,
  entity_id uuid,
  actor_id uuid,
  actor_name text,
  old_data jsonb,
  new_data jsonb,
  metadata jsonb,
  created_at timestamp with time zone
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN
      RAISE EXCEPTION 'Admin access required';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    al.id,
    al.action,
    al.entity_type,
    al.entity_id,
    al.actor_id,
    p.full_name AS actor_name,
    al.old_data,
    al.new_data,
    al.metadata,
    al.created_at
  FROM public.audit_logs al
  LEFT JOIN public.profiles p ON p.id = al.actor_id
  WHERE (_entity_type IS NULL OR al.entity_type = _entity_type)
    AND (_entity_id IS NULL OR al.entity_id = _entity_id)
    AND (_action IS NULL OR al.action = _action)
    AND (_actor_id IS NULL OR al.actor_id = _actor_id)
    AND (_start_date IS NULL OR al.created_at >= _start_date)
    AND (_end_date IS NULL OR al.created_at <= _end_date)
  ORDER BY al.created_at DESC
  LIMIT _limit
  OFFSET _offset;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_audit_logs(text, uuid, text, uuid, timestamp with time zone, timestamp with time zone, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_audit_logs(text, uuid, text, uuid, timestamp with time zone, timestamp with time zone, integer, integer) TO authenticated, service_role;

-- 14. Remove self-insert policy on referee_cards (referees issue cards via issue_my_referee_card RPC)
DROP POLICY IF EXISTS "Referees can insert own card" ON public.referee_cards;

DROP POLICY IF EXISTS "Admins can manage all cards" ON public.referee_cards;
CREATE POLICY "Admins can manage all cards"
  ON public.referee_cards
  FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can view all cards" ON public.referee_cards;
CREATE POLICY "Admins can view all cards"
  ON public.referee_cards
  FOR SELECT
  TO authenticated
  USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Referees can view their own card" ON public.referee_cards;
CREATE POLICY "Referees can view their own card"
  ON public.referee_cards
  FOR SELECT
  TO authenticated
  USING (auth.uid() = referee_id);

-- 15. Scope get_event_categories_with_stats_rpc to accessible events and mask pending counts for non-managers
CREATE OR REPLACE FUNCTION public.get_event_categories_with_stats_rpc(p_event_id uuid)
RETURNS TABLE(
  id uuid,
  event_id uuid,
  category_type public.tournament_category_type,
  name text,
  gender text,
  min_birth_date date,
  max_birth_date date,
  min_players integer,
  max_players integer,
  max_officials integer,
  max_teams integer,
  registration_deadline timestamp with time zone,
  is_active boolean,
  registration_fee numeric,
  match_duration_minutes integer,
  extra_time_minutes integer,
  break_duration_minutes integer,
  yellow_card_fine numeric,
  red_card_fine numeric,
  description text,
  total_registered_teams bigint,
  approved_teams bigint,
  pending_screening_teams bigint,
  team_records_count bigint,
  slots_remaining bigint,
  is_registration_open boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_can_manage boolean := false;
  v_is_public boolean := false;
BEGIN
  v_is_public := private.is_event_publicly_visible(p_event_id);

  IF v_caller IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = p_event_id
        AND e.deleted_at IS NULL
        AND (
          public.is_admin_provinsi(v_caller)
          OR (
            public.has_role(v_caller, 'admin_kab_kota'::public.app_role)
            AND e.kabupaten_kota_id = public.get_user_kabupaten_kota(v_caller)
          )
          OR e.created_by = v_caller
          OR e.organizer_user_id = v_caller
        )
    ) INTO v_can_manage;
  END IF;

  IF NOT v_is_public AND NOT v_can_manage AND current_setting('role', true) <> 'service_role' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    category.id,
    category.event_id,
    category.category_type,
    category.name::text,
    category.gender::text,
    category.min_birth_date,
    category.max_birth_date,
    category.min_players,
    category.max_players,
    category.max_officials,
    category.max_teams,
    category.registration_deadline,
    category.is_active,
    category.registration_fee,
    category.match_duration_minutes,
    category.extra_time_minutes,
    category.break_duration_minutes,
    category.yellow_card_fine,
    category.red_card_fine,
    category.description,
    team_stats.total_registered_teams,
    team_stats.approved_teams,
    CASE WHEN v_can_manage OR current_setting('role', true) = 'service_role'
      THEN team_stats.pending_screening_teams
      ELSE 0::bigint
    END AS pending_screening_teams,
    team_stats.team_records_count,
    greatest(0::bigint, category.max_teams::bigint - team_stats.total_registered_teams) AS slots_remaining,
    category.is_active
      AND greatest(0::bigint, category.max_teams::bigint - team_stats.total_registered_teams) > 0
      AND (category.registration_deadline IS NULL OR category.registration_deadline >= pg_catalog.now())
      AS is_registration_open
  FROM public.event_categories AS category
  CROSS JOIN LATERAL (
    SELECT
      count(*) FILTER (
        WHERE team_row.status <> 'REJECTED'::public.event_team_status
      ) AS total_registered_teams,
      count(*) FILTER (
        WHERE team_row.status IN (
          'SCREENING_PASSED'::public.event_team_status,
          'OFFICIALLY_APPROVED'::public.event_team_status
        )
      ) AS approved_teams,
      count(*) FILTER (
        WHERE team_row.status IN (
          'SUBMITTED'::public.event_team_status,
          'NEEDS_REVISION'::public.event_team_status
        )
      ) AS pending_screening_teams,
      count(*) AS team_records_count
    FROM public.event_teams AS team_row
    WHERE team_row.event_id = category.event_id
      AND team_row.category_id = category.id
  ) AS team_stats
  WHERE category.event_id = p_event_id
  ORDER BY category.created_at, category.name;
END;
$$;
;
