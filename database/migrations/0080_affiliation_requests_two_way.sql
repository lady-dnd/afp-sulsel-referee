BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.schools') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.tournament_official_directory') IS NULL
    OR to_regclass('public.organization_official_affiliations') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL THEN
    RAISE EXCEPTION 'AFFILIATION_PREFLIGHT_FAILED: required profile, organization, player, or coach tables are missing';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.affiliation_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type text NOT NULL CHECK (subject_type IN ('player', 'coach')),
  subject_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  organization_type text NOT NULL CHECK (organization_type IN ('club', 'school')),
  club_id uuid REFERENCES public.clubs(id) ON DELETE CASCADE,
  school_id uuid REFERENCES public.schools(id) ON DELETE CASCADE,
  initiated_by text NOT NULL CHECK (initiated_by IN ('subject', 'organization')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  note text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CONSTRAINT affiliation_request_exact_organization CHECK (
    (organization_type = 'club' AND club_id IS NOT NULL AND school_id IS NULL)
    OR (organization_type = 'school' AND school_id IS NOT NULL AND club_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_affiliation_request_pending
  ON public.affiliation_requests (subject_type, subject_user_id, organization_type, club_id, school_id)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_affiliation_requests_subject
  ON public.affiliation_requests (subject_user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_affiliation_requests_org
  ON public.affiliation_requests (organization_type, club_id, school_id, status, created_at DESC);

ALTER TABLE public.affiliation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.affiliation_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.affiliation_requests TO authenticated;

CREATE OR REPLACE FUNCTION public.list_affiliation_requests_rpc()
RETURNS SETOF public.affiliation_requests
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.*
  FROM public.affiliation_requests r
  WHERE r.subject_user_id = auth.uid()
     OR (r.organization_type = 'club' AND r.club_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.club_managers m WHERE m.club_id = r.club_id AND m.user_id = auth.uid() AND m.is_active
     ))
     OR (r.organization_type = 'school' AND r.school_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.school_managers m WHERE m.school_id = r.school_id AND m.user_id = auth.uid() AND m.is_active
     ))
     OR public.is_admin_provinsi(auth.uid())
  ORDER BY r.created_at DESC;
$$;
REVOKE ALL ON FUNCTION public.list_affiliation_requests_rpc() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_affiliation_requests_rpc() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_affiliation_request_rpc(
  p_subject_type text,
  p_organization_type text,
  p_club_id uuid,
  p_school_id uuid,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_request_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor;
  IF v_profile.registration_status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'AFFILIATION_SUBJECT_NOT_APPROVED'; END IF;
  IF p_subject_type NOT IN ('player', 'coach') THEN RAISE EXCEPTION 'INVALID_AFFILIATION_SUBJECT'; END IF;
  IF p_subject_type = 'player' AND v_profile.requested_role IS DISTINCT FROM 'pemain' THEN RAISE EXCEPTION 'ONLY_PLAYER_ACCOUNT_CAN_REQUEST'; END IF;
  IF p_subject_type = 'coach' AND v_profile.requested_role IS DISTINCT FROM 'pelatih' THEN RAISE EXCEPTION 'ONLY_COACH_ACCOUNT_CAN_REQUEST'; END IF;
  IF p_organization_type NOT IN ('club', 'school') THEN RAISE EXCEPTION 'INVALID_AFFILIATION_ORGANIZATION'; END IF;

  IF p_organization_type = 'club' THEN
    IF p_club_id IS NULL THEN RAISE EXCEPTION 'CLUB_REQUIRED'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.clubs c
      WHERE c.id = p_club_id AND c.verification_status = 'verified'
    ) THEN RAISE EXCEPTION 'CLUB_NOT_VERIFIED'; END IF;
  ELSE
    IF p_school_id IS NULL THEN RAISE EXCEPTION 'SCHOOL_REQUIRED'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.schools s
      WHERE s.id = p_school_id AND s.verification_status = 'verified'
    ) THEN RAISE EXCEPTION 'SCHOOL_NOT_VERIFIED'; END IF;
  END IF;

  INSERT INTO public.affiliation_requests (
    subject_type, subject_user_id, organization_type, club_id, school_id,
    initiated_by, status, note, created_by
  ) VALUES (
    p_subject_type, v_actor, p_organization_type,
    CASE WHEN p_organization_type = 'club' THEN p_club_id ELSE NULL END,
    CASE WHEN p_organization_type = 'school' THEN p_school_id ELSE NULL END,
    'subject', 'pending', NULLIF(btrim(coalesce(p_note, '')), ''), v_actor
  ) RETURNING id INTO v_request_id;
  RETURN v_request_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_affiliation_request_rpc(text,text,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_affiliation_request_rpc(text,text,uuid,uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_affiliation_invitation_rpc(
  p_subject_type text,
  p_subject_user_id uuid,
  p_organization_type text,
  p_club_id uuid,
  p_school_id uuid,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_request_id uuid;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_subject_user_id;
  IF v_profile.registration_status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'AFFILIATION_SUBJECT_NOT_APPROVED'; END IF;
  IF p_subject_type = 'player' AND v_profile.requested_role IS DISTINCT FROM 'pemain' THEN RAISE EXCEPTION 'INVALID_PLAYER_SUBJECT'; END IF;
  IF p_subject_type = 'coach' AND v_profile.requested_role IS DISTINCT FROM 'pelatih' THEN RAISE EXCEPTION 'INVALID_COACH_SUBJECT'; END IF;

  IF p_organization_type = 'club' THEN
    IF p_club_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.club_managers m
      WHERE m.club_id = p_club_id AND m.user_id = v_actor AND m.is_active
    ) THEN RAISE EXCEPTION 'FORBIDDEN_CLUB_INVITATION'; END IF;
  ELSIF p_organization_type = 'school' THEN
    IF p_school_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.school_managers m
      WHERE m.school_id = p_school_id AND m.user_id = v_actor AND m.is_active
    ) THEN RAISE EXCEPTION 'FORBIDDEN_SCHOOL_INVITATION'; END IF;
  ELSE
    RAISE EXCEPTION 'INVALID_AFFILIATION_ORGANIZATION';
  END IF;

  INSERT INTO public.affiliation_requests (
    subject_type, subject_user_id, organization_type, club_id, school_id,
    initiated_by, status, note, created_by
  ) VALUES (
    p_subject_type, p_subject_user_id, p_organization_type,
    CASE WHEN p_organization_type = 'club' THEN p_club_id ELSE NULL END,
    CASE WHEN p_organization_type = 'school' THEN p_school_id ELSE NULL END,
    'organization', 'pending', NULLIF(btrim(coalesce(p_note, '')), ''), v_actor
  ) RETURNING id INTO v_request_id;
  RETURN v_request_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_affiliation_invitation_rpc(text,uuid,text,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_affiliation_invitation_rpc(text,uuid,text,uuid,uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.respond_affiliation_request_rpc(p_request_id uuid, p_decision text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_request public.affiliation_requests%ROWTYPE;
  v_allowed boolean := false;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED_ACTOR'; END IF;
  IF p_decision NOT IN ('accepted', 'rejected', 'cancelled') THEN RAISE EXCEPTION 'INVALID_AFFILIATION_DECISION'; END IF;
  SELECT * INTO v_request FROM public.affiliation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AFFILIATION_REQUEST_NOT_FOUND'; END IF;
  IF v_request.status IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'AFFILIATION_REQUEST_NOT_PENDING'; END IF;

  IF p_decision = 'cancelled' THEN
    v_allowed := v_request.created_by = v_actor;
  ELSE
    IF v_request.initiated_by = 'subject' THEN
      v_allowed := (
        v_request.organization_type = 'club' AND EXISTS (
          SELECT 1 FROM public.club_managers m WHERE m.club_id = v_request.club_id AND m.user_id = v_actor AND m.is_active
        )
      ) OR (
        v_request.organization_type = 'school' AND EXISTS (
          SELECT 1 FROM public.school_managers m WHERE m.school_id = v_request.school_id AND m.user_id = v_actor AND m.is_active
        )
      ) OR public.is_admin_provinsi(v_actor);
    ELSE
      v_allowed := v_request.subject_user_id = v_actor;
    END IF;
  END IF;

  IF NOT v_allowed THEN RAISE EXCEPTION 'FORBIDDEN_AFFILIATION_RESPONSE'; END IF;

  UPDATE public.affiliation_requests
  SET status = p_decision, reviewed_by = v_actor, reviewed_at = now(), updated_at = now()
  WHERE id = p_request_id;

  IF p_decision = 'accepted' THEN
    IF v_request.subject_type = 'coach' THEN
      IF v_request.organization_type = 'club' THEN
        INSERT INTO public.organization_official_affiliations (official_id, club_id, role, is_active)
        SELECT official.id, v_request.club_id, 'HEAD_COACH', true
        FROM public.tournament_official_directory official
        WHERE official.user_id = v_request.subject_user_id
        ON CONFLICT DO NOTHING;
      ELSE
        INSERT INTO public.organization_official_affiliations (official_id, school_id, role, is_active)
        SELECT official.id, v_request.school_id, 'HEAD_COACH', true
        FROM public.tournament_official_directory official
        WHERE official.user_id = v_request.subject_user_id
        ON CONFLICT DO NOTHING;
      END IF;
    ELSE
      IF v_request.organization_type = 'club' THEN
        UPDATE public.player_club_affiliations
        SET is_active = false, ended_at = current_date
        WHERE player_id IN (SELECT id FROM public.players WHERE user_id = v_request.subject_user_id)
          AND is_active = true;
        INSERT INTO public.player_club_affiliations (player_id, club_id, is_active, started_at)
        SELECT player.id, v_request.club_id, true, current_date
        FROM public.players player
        WHERE player.user_id = v_request.subject_user_id
        ON CONFLICT (player_id, club_id) DO UPDATE
        SET is_active = true, started_at = current_date, ended_at = NULL;
      ELSE
        UPDATE public.players
        SET registered_school_id = v_request.school_id, registered_club_id = NULL, updated_at = now()
        WHERE user_id = v_request.subject_user_id;
      END IF;
    END IF;
  END IF;

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.respond_affiliation_request_rpc(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_affiliation_request_rpc(uuid,text) TO authenticated, service_role;

COMMIT;
