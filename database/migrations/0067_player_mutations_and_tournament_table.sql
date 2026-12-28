BEGIN;

ALTER TABLE public.player_club_affiliations
  ADD COLUMN IF NOT EXISTS affiliation_type text NOT NULL DEFAULT 'tetap',
  ADD COLUMN IF NOT EXISTS loan_end_date date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'player_club_affiliations_type_check'
      AND conrelid = 'public.player_club_affiliations'::regclass
  ) THEN
    ALTER TABLE public.player_club_affiliations
      ADD CONSTRAINT player_club_affiliations_type_check
      CHECK (affiliation_type IN ('tetap', 'pinjaman'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.player_mutation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  mutation_type text NOT NULL CHECK (mutation_type IN ('transfer', 'loan', 'school_move', 'graduated')),
  source_club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  target_club_id uuid REFERENCES public.clubs(id) ON DELETE SET NULL,
  source_school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  target_school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  target_school_name text,
  loan_end_date date,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  target_reviewed_by uuid REFERENCES public.profiles(id),
  provincial_reviewed_by uuid REFERENCES public.profiles(id),
  review_notes text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT mutation_target_check CHECK (
    (mutation_type IN ('transfer', 'loan') AND target_club_id IS NOT NULL)
    OR (mutation_type = 'school_move' AND (target_school_id IS NOT NULL OR pg_catalog.btrim(coalesce(target_school_name,'')) <> ''))
    OR (mutation_type = 'graduated')
  ),
  CONSTRAINT mutation_loan_end_check CHECK (
    mutation_type <> 'loan' OR loan_end_date IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS player_mutation_requests_player_pending_idx
  ON public.player_mutation_requests(player_id, status, created_at DESC)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS player_mutation_requests_target_idx
  ON public.player_mutation_requests(target_club_id, target_school_id, status, created_at DESC);

ALTER TABLE public.player_mutation_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Mutation participants read own requests" ON public.player_mutation_requests;
CREATE POLICY "Mutation participants read own requests"
ON public.player_mutation_requests FOR SELECT TO authenticated
USING (
  requested_by = auth.uid()
  OR public.is_admin_provinsi(auth.uid())
  OR (
    source_club_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.club_managers manager
      WHERE manager.club_id = source_club_id AND manager.user_id = auth.uid() AND manager.is_active
    )
  )
  OR (
    target_club_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.club_managers manager
      WHERE manager.club_id = target_club_id AND manager.user_id = auth.uid() AND manager.is_active
    )
  )
  OR (
    source_school_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.school_managers manager
      WHERE manager.school_id = source_school_id AND manager.user_id = auth.uid() AND manager.is_active
    )
  )
  OR (
    target_school_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.school_managers manager
      WHERE manager.school_id = target_school_id AND manager.user_id = auth.uid() AND manager.is_active
    )
  )
);

GRANT SELECT, INSERT, UPDATE ON public.player_mutation_requests TO authenticated;
REVOKE ALL ON public.player_mutation_requests FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.submit_player_mutation_rpc(
  p_player_id uuid,
  p_mutation_type text,
  p_source_club_id uuid DEFAULT NULL,
  p_target_club_id uuid DEFAULT NULL,
  p_source_school_id uuid DEFAULT NULL,
  p_target_school_id uuid DEFAULT NULL,
  p_target_school_name text DEFAULT NULL,
  p_loan_end_date date DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_request_id uuid;
  v_allowed boolean := false;
  v_running_roster boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
  IF p_mutation_type NOT IN ('transfer','loan','school_move','graduated') THEN
    RAISE EXCEPTION 'Invalid mutation type' USING ERRCODE='22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_mutation_requests
    WHERE player_id=p_player_id AND status='pending'
  ) THEN RAISE EXCEPTION 'A pending mutation request already exists' USING ERRCODE='23505'; END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.event_team_rosters roster
    JOIN public.event_teams team ON team.id=roster.team_id
    JOIN public.events event ON event.id=team.event_id
    WHERE roster.player_id=p_player_id
      AND event.status='DISETUJUI'
      AND coalesce(event.start_date,event.date)<=pg_catalog.current_date
      AND coalesce(event.end_date,event.date)>=pg_catalog.current_date
  ) INTO v_running_roster;

  IF v_running_roster THEN
    RAISE EXCEPTION 'Player is still in the roster of an ongoing tournament' USING ERRCODE='P0001';
  END IF;

  IF p_mutation_type IN ('transfer','loan') THEN
    IF p_source_club_id IS NULL OR p_target_club_id IS NULL THEN
      RAISE EXCEPTION 'Source and target clubs are required';
    END IF;
    IF p_mutation_type='loan' AND p_loan_end_date IS NULL THEN
      RAISE EXCEPTION 'Loan end date is required';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.club_managers manager
      WHERE manager.club_id=p_source_club_id AND manager.user_id=v_actor AND manager.is_active
    ) INTO v_allowed;
  ELSIF p_mutation_type='school_move' THEN
    IF p_source_school_id IS NULL OR (p_target_school_id IS NULL AND pg_catalog.btrim(coalesce(p_target_school_name,''))='') THEN
      RAISE EXCEPTION 'Source and target schools are required';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.school_managers manager
      WHERE manager.school_id=p_source_school_id AND manager.user_id=v_actor AND manager.is_active
    ) INTO v_allowed;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.school_managers manager
      WHERE manager.school_id=p_source_school_id AND manager.user_id=v_actor AND manager.is_active
    ) INTO v_allowed;
  END IF;

  IF NOT v_allowed THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;

  INSERT INTO public.player_mutation_requests(
    player_id, mutation_type, source_club_id, target_club_id,
    source_school_id, target_school_id, target_school_name, loan_end_date, reason,
    status, direction, requested_by
  ) VALUES (
    p_player_id,p_mutation_type,p_source_club_id,p_target_club_id,
    p_source_school_id,p_target_school_id,pg_catalog.btrim(coalesce(p_target_school_name,'')),p_loan_end_date,pg_catalog.btrim(coalesce(p_reason,'')),
    'pending','out',v_actor
  ) RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_player_mutation_rpc(uuid,text,uuid,uuid,uuid,uuid,text,date,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_player_mutation_rpc(uuid,text,uuid,uuid,uuid,uuid,text,date,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_player_mutation_rpc(
  p_request_id uuid,
  p_status text,
  p_review_notes text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid:=auth.uid();
  v_request public.player_mutation_requests%ROWTYPE;
  v_target_allowed boolean:=false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
  IF p_status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Invalid review status'; END IF;

  SELECT * INTO v_request FROM public.player_mutation_requests
  WHERE id=p_request_id AND status='pending' FOR UPDATE;
  IF v_request.id IS NULL THEN RAISE EXCEPTION 'Mutation request not found or already reviewed'; END IF;

  IF v_request.mutation_type IN ('transfer','loan') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.club_managers WHERE club_id=v_request.target_club_id
        AND user_id=v_actor AND is_active
    ) INTO v_target_allowed;
  ELSIF v_request.mutation_type='school_move' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.school_managers WHERE school_id=v_request.target_school_id
        AND user_id=v_actor AND is_active
    ) INTO v_target_allowed;
  END IF;

  IF NOT v_target_allowed AND NOT public.is_admin_provinsi(v_actor) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
  END IF;

  IF p_status='approved' THEN
    IF v_request.mutation_type IN ('transfer','loan') THEN
      UPDATE public.player_club_affiliations
      SET is_active=false, ended_at=pg_catalog.current_date
      WHERE player_id=v_request.player_id AND club_id=v_request.source_club_id AND is_active;

      INSERT INTO public.player_club_affiliations(
        player_id,club_id,is_active,started_at,affiliation_type,loan_end_date
      ) VALUES (
        v_request.player_id,v_request.target_club_id,true,pg_catalog.current_date,
        CASE WHEN v_request.mutation_type='loan' THEN 'pinjaman' ELSE 'tetap' END,
        v_request.loan_end_date
      ) ON CONFLICT (player_id,club_id) DO UPDATE
      SET is_active=true,started_at=pg_catalog.current_date,ended_at=NULL,
          affiliation_type=EXCLUDED.affiliation_type,loan_end_date=EXCLUDED.loan_end_date;
    ELSIF v_request.mutation_type='school_move' THEN
      UPDATE public.player_academic_history
      SET is_current=false,status='pindah',year_end=extract(year from pg_catalog.now())::int
      WHERE player_id=v_request.player_id AND school_id=v_request.source_school_id AND is_current;

      INSERT INTO public.player_academic_history(
        player_id,tier,institution_name,school_id,year_start,is_current,status
      )
      SELECT player_id,tier,
        coalesce(v_request.target_school_name, (SELECT name FROM public.schools WHERE id=v_request.target_school_id)),
        v_request.target_school_id,extract(year from pg_catalog.now())::int,true,'aktif'
      FROM public.player_academic_history
      WHERE player_id=v_request.player_id AND school_id=v_request.source_school_id
      LIMIT 1;
    END IF;
  END IF;

  UPDATE public.player_mutation_requests
  SET status=p_status,review_notes=p_review_notes,
      target_reviewed_by=CASE WHEN v_target_allowed THEN v_actor ELSE NULL END,
      provincial_reviewed_by=CASE WHEN public.is_admin_provinsi(v_actor) THEN v_actor ELSE NULL END,
      reviewed_at=pg_catalog.now(),updated_at=pg_catalog.now()
  WHERE id=p_request_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.review_player_mutation_rpc(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_player_mutation_rpc(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_player_graduated_rpc(p_player_id uuid,p_school_id uuid,p_reason text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE v_actor uuid:=auth.uid(); v_allowed boolean:=false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE='42501'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.school_managers
    WHERE school_id=p_school_id AND user_id=v_actor AND is_active
  ) INTO v_allowed;
  IF NOT v_allowed THEN RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501'; END IF;

  IF EXISTS (
    SELECT 1 FROM public.player_mutation_requests
    WHERE player_id=p_player_id AND status='pending'
  ) THEN RAISE EXCEPTION 'A pending mutation request already exists' USING ERRCODE='23505'; END IF;

  UPDATE public.player_academic_history
  SET is_current=false,status='tamat',year_end=extract(year from pg_catalog.now())::int
  WHERE player_id=p_player_id AND school_id=p_school_id AND is_current;

  INSERT INTO public.player_mutation_requests(
    player_id,mutation_type,source_school_id,status,direction,requested_by,reason,
    target_reviewed_by,provincial_reviewed_by,review_notes,reviewed_at
  ) VALUES (
    p_player_id,'graduated',p_school_id,'approved','out',v_actor,p_reason,
    v_actor,v_actor,'Diproses langsung oleh official sekolah',pg_catalog.now()
  );
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_player_graduated_rpc(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_player_graduated_rpc(uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_player_mutations_rpc()
RETURNS SETOF public.player_mutation_requests
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=''
AS $$
  SELECT request.*
  FROM public.player_mutation_requests request
  WHERE request.requested_by=auth.uid()
     OR public.is_admin_provinsi(auth.uid())
     OR EXISTS (
       SELECT 1 FROM public.club_managers manager
       WHERE ((request.target_club_id IS NOT NULL AND manager.club_id=request.target_club_id)
           OR (request.source_club_id IS NOT NULL AND manager.club_id=request.source_club_id))
         AND manager.user_id=auth.uid() AND manager.is_active
     )
     OR EXISTS (
       SELECT 1 FROM public.school_managers manager
       WHERE ((request.target_school_id IS NOT NULL AND manager.school_id=request.target_school_id)
           OR (request.source_school_id IS NOT NULL AND manager.school_id=request.source_school_id))
         AND manager.user_id=auth.uid() AND manager.is_active
     )
  ORDER BY request.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_player_mutations_rpc() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_player_mutations_rpc() TO authenticated;

DROP FUNCTION IF EXISTS public.get_my_tournament_registration_teams_rpc(text, uuid);

CREATE FUNCTION public.get_my_tournament_registration_teams_rpc(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE (
  team_id uuid,
  event_id uuid,
  event_name text,
  event_date date,
  start_date date,
  end_date date,
  event_status text,
  group_name text,
  category_id uuid,
  category_name text,
  team_name text,
  team_status text,
  is_approved boolean,
  screening_notes text,
  registration_state text,
  roster_count bigint,
  deposit_amount_due numeric,
  deposit_due_at timestamptz,
  deposit_status text,
  deposit_proof_path text,
  withdrawal_review_status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_actor uuid:=auth.uid();
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Organization manager authentication is required'; END IF;
  IF afp_tournament_private.resolve_registration_manager_user(p_entity_type,p_entity_id,v_actor) IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Organization not found or caller is not an active manager';
  END IF;

  RETURN QUERY
  SELECT team_row.id,team_row.event_id,event_row.name::text,
    coalesce(event_row.start_date,event_row.date),
    coalesce(event_row.start_date,event_row.date),coalesce(event_row.end_date,event_row.start_date,event_row.date),
    event_row.status::text,team_row.group_name::text,
    team_row.category_id,category_row.name::text,team_row.team_name::text,
    team_row.status::text,team_row.status='OFFICIALLY_APPROVED'::public.event_team_status,
    team_row.screening_notes,team_row.registration_state,
    (SELECT count(*) FROM public.event_team_rosters roster_row WHERE roster_row.team_id=team_row.id),
    team_row.deposit_amount_due,team_row.deposit_due_at,team_row.deposit_status,
    team_row.deposit_proof_path,withdrawal_row.status
  FROM public.event_teams team_row
  JOIN public.events event_row ON event_row.id=team_row.event_id
  JOIN public.event_categories category_row ON category_row.id=team_row.category_id
  LEFT JOIN public.event_team_withdrawal_reviews withdrawal_row ON withdrawal_row.team_id=team_row.id
  WHERE (p_entity_type='club' AND team_row.club_id=p_entity_id)
     OR (p_entity_type='school' AND team_row.school_id=p_entity_id)
  ORDER BY coalesce(event_row.start_date,event_row.date) DESC,team_row.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_tournament_registration_teams_rpc(text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_tournament_registration_teams_rpc(text,uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.get_my_organization_teams_rpc(text, uuid);

CREATE FUNCTION public.get_my_organization_teams_rpc(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS TABLE(
  team_id uuid, team_name text, event_id uuid, event_name text,
  event_status text, start_date date, end_date date, group_name text,
  category_id uuid, category_name text, category_type text,
  team_status text, registration_state text, is_approved boolean,
  screening_notes text, roster_count bigint, created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=''
AS $$
  SELECT team.id,team.team_name::text,team.event_id,event.name::text,
    event.status::text,
    coalesce(event.start_date,event.date),coalesce(event.end_date,event.start_date,event.date),
    team.group_name::text,team.category_id,category.name::text,category.category_type::text,
    team.status::text,team.registration_state::text,(team.status='OFFICIALLY_APPROVED'),
    team.screening_notes,
    (SELECT count(*) FROM public.event_team_rosters roster WHERE roster.team_id=team.id),team.created_at
  FROM public.event_teams team
  JOIN public.events event ON event.id=team.event_id
  JOIN public.event_categories category ON category.id=team.category_id
  WHERE (
    p_entity_type='club' AND team.club_id=p_entity_id
    AND EXISTS (SELECT 1 FROM public.clubs club JOIN public.club_managers manager ON manager.club_id=club.id
      WHERE club.id=p_entity_id AND manager.user_id=auth.uid() AND manager.is_active)
  ) OR (
    p_entity_type='school' AND team.school_id=p_entity_id
    AND EXISTS (SELECT 1 FROM public.schools school JOIN public.school_managers manager ON manager.school_id=school.id
      WHERE school.id=p_entity_id AND manager.user_id=auth.uid() AND manager.is_active)
  )
  ORDER BY coalesce(event.start_date,event.date),team.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_organization_teams_rpc(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_organization_teams_rpc(text,uuid) TO authenticated;

COMMIT;
