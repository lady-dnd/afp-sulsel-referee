-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0024 tournament entity and affiliation objects.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.schools') IS NULL
    OR to_regclass('public.clubs') IS NULL
    OR to_regclass('public.school_managers') IS NULL
    OR to_regclass('public.club_managers') IS NULL
    OR to_regclass('public.player_club_affiliations') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.players') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required organization, affiliation, team, or region tables are missing';
  END IF;

  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required AFP authorization helpers are missing';
  END IF;
END;
$$;

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS phone varchar(50),
  ADD COLUMN IF NOT EXISTS email varchar(100),
  ADD COLUMN IF NOT EXISTS verification_notes text;

ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS legal_doc_url text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS phone varchar(50),
  ADD COLUMN IF NOT EXISTS email varchar(100),
  ADD COLUMN IF NOT EXISTS verification_notes text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_player_single_active_club
  ON public.player_club_affiliations (player_id)
  WHERE is_active = true;

CREATE OR REPLACE FUNCTION public.protect_school_verification_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_verified IS DISTINCT FROM NEW.is_verified
      OR OLD.verification_notes IS DISTINCT FROM NEW.verification_notes)
    AND NOT (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(NEW.kabupaten_kota_id, (SELECT auth.uid())))
    )
  THEN
    RAISE EXCEPTION 'Only AFP administrators may change school verification fields';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_school_verification_columns ON public.schools;
CREATE TRIGGER protect_school_verification_columns
BEFORE UPDATE ON public.schools
FOR EACH ROW EXECUTE FUNCTION public.protect_school_verification_columns();

CREATE OR REPLACE FUNCTION public.protect_club_verification_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (OLD.is_verified IS DISTINCT FROM NEW.is_verified
      OR OLD.verification_notes IS DISTINCT FROM NEW.verification_notes)
    AND NOT (
      public.is_admin_provinsi((SELECT auth.uid()))
      OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND public.is_same_region(NEW.kabupaten_kota_id, (SELECT auth.uid())))
    )
  THEN
    RAISE EXCEPTION 'Only AFP administrators may change club verification fields';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_club_verification_columns ON public.clubs;
CREATE TRIGGER protect_club_verification_columns
BEFORE UPDATE ON public.clubs
FOR EACH ROW EXECUTE FUNCTION public.protect_club_verification_columns();

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_managers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_club_affiliations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Verified organizations are public" ON public.schools;
CREATE POLICY "Verified organizations are public"
  ON public.schools FOR SELECT TO anon, authenticated
  USING (is_verified = true);

DROP POLICY IF EXISTS "Organization actors read schools" ON public.schools;
CREATE POLICY "Organization actors read schools"
  ON public.schools FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.school_managers AS manager
      WHERE manager.school_id = schools.id
        AND manager.user_id = (SELECT auth.uid())
        AND manager.is_active = true
    )
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "Authenticated users register unverified schools" ON public.schools;
CREATE POLICY "Authenticated users register unverified schools"
  ON public.schools FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()) AND is_verified = false);

DROP POLICY IF EXISTS "School owners update profiles" ON public.schools;
CREATE POLICY "School owners update profiles"
  ON public.schools FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "School administrators update verification" ON public.schools;
CREATE POLICY "School administrators update verification"
  ON public.schools FOR UPDATE TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid())))
  )
  WITH CHECK (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "Verified organizations are public" ON public.clubs;
CREATE POLICY "Verified organizations are public"
  ON public.clubs FOR SELECT TO anon, authenticated
  USING (is_verified = true);

DROP POLICY IF EXISTS "Organization actors read clubs" ON public.clubs;
CREATE POLICY "Organization actors read clubs"
  ON public.clubs FOR SELECT TO authenticated
  USING (
    owner_user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.club_managers AS manager
      WHERE manager.club_id = clubs.id
        AND manager.user_id = (SELECT auth.uid())
        AND manager.is_active = true
    )
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "Authenticated users register unverified clubs" ON public.clubs;
CREATE POLICY "Authenticated users register unverified clubs"
  ON public.clubs FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = (SELECT auth.uid()) AND is_verified = false);

DROP POLICY IF EXISTS "Club owners update profiles" ON public.clubs;
CREATE POLICY "Club owners update profiles"
  ON public.clubs FOR UPDATE TO authenticated
  USING (owner_user_id = (SELECT auth.uid()))
  WITH CHECK (owner_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Club administrators update verification" ON public.clubs;
CREATE POLICY "Club administrators update verification"
  ON public.clubs FOR UPDATE TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid())))
  )
  WITH CHECK (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND public.is_same_region(kabupaten_kota_id, (SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "Organization managers read school managers" ON public.school_managers;
CREATE POLICY "Organization managers read school managers"
  ON public.school_managers FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.schools AS school
      WHERE school.id = school_managers.school_id
        AND school.owner_user_id = (SELECT auth.uid())
    )
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.schools AS school
      WHERE school.id = school_managers.school_id
        AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND public.is_same_region(school.kabupaten_kota_id, (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "School owners and admins manage managers" ON public.school_managers;
CREATE POLICY "School owners and admins manage managers"
  ON public.school_managers FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.schools AS school WHERE school.id = school_managers.school_id AND school.owner_user_id = (SELECT auth.uid()))
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.schools AS school
      WHERE school.id = school_managers.school_id
        AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND public.is_same_region(school.kabupaten_kota_id, (SELECT auth.uid()))
    )
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.schools AS school WHERE school.id = school_managers.school_id AND school.owner_user_id = (SELECT auth.uid()))
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.schools AS school
      WHERE school.id = school_managers.school_id
        AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND public.is_same_region(school.kabupaten_kota_id, (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Organization managers read club managers" ON public.club_managers;
CREATE POLICY "Organization managers read club managers"
  ON public.club_managers FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      WHERE club.id = club_managers.club_id
        AND club.owner_user_id = (SELECT auth.uid())
    )
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      WHERE club.id = club_managers.club_id
        AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND public.is_same_region(club.kabupaten_kota_id, (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Club owners and admins manage managers" ON public.club_managers;
CREATE POLICY "Club owners and admins manage managers"
  ON public.club_managers FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.clubs AS club WHERE club.id = club_managers.club_id AND club.owner_user_id = (SELECT auth.uid()))
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      WHERE club.id = club_managers.club_id
        AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND public.is_same_region(club.kabupaten_kota_id, (SELECT auth.uid()))
    )
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.clubs AS club WHERE club.id = club_managers.club_id AND club.owner_user_id = (SELECT auth.uid()))
    OR public.is_admin_provinsi((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      WHERE club.id = club_managers.club_id
        AND public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND public.is_same_region(club.kabupaten_kota_id, (SELECT auth.uid()))
    )
  );

DROP POLICY IF EXISTS "Public read active verified affiliations" ON public.player_club_affiliations;
CREATE POLICY "Public read active verified affiliations"
  ON public.player_club_affiliations FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.clubs AS club
      JOIN public.players AS player ON player.id = player_club_affiliations.player_id
      WHERE club.id = player_club_affiliations.club_id
        AND club.is_verified = true
        AND player.is_verified = true
    )
  );

DROP POLICY IF EXISTS "Managers and admins affiliate players" ON public.player_club_affiliations;
CREATE POLICY "Managers and admins affiliate players"
  ON public.player_club_affiliations FOR ALL TO authenticated
  USING (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
        AND EXISTS (
          SELECT 1 FROM public.clubs AS club
          WHERE club.id = player_club_affiliations.club_id
            AND public.is_same_region(club.kabupaten_kota_id, (SELECT auth.uid()))
        ))
    OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      JOIN public.club_managers AS manager ON manager.club_id = club.id
      WHERE club.id = player_club_affiliations.club_id
        AND club.is_verified = true
        AND manager.is_active = true
        AND manager.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    (public.is_admin_provinsi((SELECT auth.uid()))
     OR (public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
         AND EXISTS (
           SELECT 1 FROM public.clubs AS club
           WHERE club.id = player_club_affiliations.club_id
             AND public.is_same_region(club.kabupaten_kota_id, (SELECT auth.uid()))
         ))
    )
    OR EXISTS (
      SELECT 1 FROM public.clubs AS club
      JOIN public.club_managers AS manager ON manager.club_id = club.id
      WHERE club.id = player_club_affiliations.club_id
        AND club.is_verified = true
        AND manager.is_active = true
        AND manager.user_id = (SELECT auth.uid())
    )
  );

GRANT SELECT ON public.schools, public.clubs TO anon, authenticated;
GRANT SELECT ON public.school_managers, public.club_managers TO authenticated;
GRANT SELECT ON public.player_club_affiliations TO anon, authenticated;
GRANT INSERT, UPDATE ON public.schools, public.clubs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_managers, public.club_managers TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.player_club_affiliations TO authenticated;

CREATE OR REPLACE FUNCTION public.register_school_rpc(
  p_name text,
  p_npsn text,
  p_kabupaten_kota_id uuid,
  p_address text,
  p_phone text,
  p_email text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  school_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF btrim(p_name) = '' THEN RAISE EXCEPTION 'School name is required'; END IF;
  IF p_npsn IS NOT NULL AND NOT p_npsn ~ '^\d{8}$' THEN RAISE EXCEPTION 'NPSN must contain exactly 8 digits'; END IF;

  INSERT INTO public.schools (name, npsn, kabupaten_kota_id, owner_user_id, is_verified, address, phone, email)
  VALUES (btrim(p_name), NULLIF(btrim(p_npsn), ''), p_kabupaten_kota_id, (SELECT auth.uid()), false,
          NULLIF(btrim(p_address), ''), NULLIF(btrim(p_phone), ''), NULLIF(btrim(p_email), ''))
  ON CONFLICT DO NOTHING
  RETURNING id INTO school_id;

  IF school_id IS NULL THEN RAISE EXCEPTION 'School name or NPSN is already registered'; END IF;

  INSERT INTO public.school_managers (school_id, user_id, is_active)
  VALUES (school_id, (SELECT auth.uid()), true)
  ON CONFLICT (school_id, user_id) DO UPDATE SET is_active = true;

  RETURN school_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_club_rpc(
  p_name text,
  p_code text,
  p_kabupaten_kota_id uuid,
  p_address text,
  p_phone text,
  p_email text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  club_id uuid;
  normalized_code text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF btrim(p_name) = '' THEN RAISE EXCEPTION 'Club name is required'; END IF;
  normalized_code := upper(regexp_replace(btrim(p_code), '\\s+', '-', 'g'));
  IF normalized_code = '' OR NOT normalized_code ~ '^[A-Z0-9][A-Z0-9-]{2,49}$'
  THEN RAISE EXCEPTION 'Club code must contain 3-50 uppercase alphanumeric characters or hyphen'; END IF;

  INSERT INTO public.clubs (name, code, kabupaten_kota_id, owner_user_id, is_verified, address, phone, email)
  VALUES (btrim(p_name), normalized_code, p_kabupaten_kota_id, (SELECT auth.uid()), false,
          NULLIF(btrim(p_address), ''), NULLIF(btrim(p_phone), ''), NULLIF(btrim(p_email), ''))
  ON CONFLICT DO NOTHING
  RETURNING id INTO club_id;

  IF club_id IS NULL THEN RAISE EXCEPTION 'Club name or code is already registered'; END IF;

  INSERT INTO public.club_managers (club_id, user_id, is_active)
  VALUES (club_id, (SELECT auth.uid()), true)
  ON CONFLICT (club_id, user_id) DO UPDATE SET is_active = true;

  RETURN club_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_entity_rpc(
  p_entity_type text,
  p_entity_id uuid,
  p_is_verified boolean,
  p_notes text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entity_region uuid;
  caller uuid := (SELECT auth.uid());
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  IF p_entity_type = 'school' THEN
    SELECT kabupaten_kota_id INTO entity_region FROM public.schools WHERE id = p_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'School not found'; END IF;
    IF NOT (public.is_admin_provinsi(caller) OR
      (public.has_role(caller, 'admin_kab_kota'::public.app_role)
       AND public.is_same_region(entity_region, caller)))
    THEN RAISE EXCEPTION 'Not authorized to verify this school'; END IF;

    UPDATE public.schools
    SET is_verified = p_is_verified,
        verification_notes = NULLIF(btrim(p_notes), ''),
        updated_at = now()
    WHERE id = p_entity_id;
  ELSIF p_entity_type = 'club' THEN
    SELECT kabupaten_kota_id INTO entity_region FROM public.clubs WHERE id = p_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Club not found'; END IF;
    IF NOT (public.is_admin_provinsi(caller) OR
      (public.has_role(caller, 'admin_kab_kota'::public.app_role)
       AND public.is_same_region(entity_region, caller)))
    THEN RAISE EXCEPTION 'Not authorized to verify this club'; END IF;

    UPDATE public.clubs
    SET is_verified = p_is_verified,
        verification_notes = NULLIF(btrim(p_notes), ''),
        updated_at = now()
    WHERE id = p_entity_id;
  ELSE
    RAISE EXCEPTION 'Invalid entity type';
  END IF;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_managed_entities_rpc()
RETURNS TABLE(entity_type text, entity_id uuid, name text, kabupaten_kota_id uuid, is_verified boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT 'school'::text, school.id, school.name::text, school.kabupaten_kota_id, school.is_verified
  FROM public.schools AS school
  WHERE school.owner_user_id = (SELECT auth.uid())
     OR EXISTS (
       SELECT 1 FROM public.school_managers AS manager
       WHERE manager.school_id = school.id
         AND manager.user_id = (SELECT auth.uid())
         AND manager.is_active = true
     )
  UNION ALL
  SELECT 'club'::text, club.id, club.name::text, club.kabupaten_kota_id, club.is_verified
  FROM public.clubs AS club
  WHERE club.owner_user_id = (SELECT auth.uid())
     OR EXISTS (
       SELECT 1 FROM public.club_managers AS manager
       WHERE manager.club_id = club.id
         AND manager.user_id = (SELECT auth.uid())
         AND manager.is_active = true
     )
  ORDER BY name;
$$;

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
  affiliation_id uuid;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  IF NOT (public.is_admin_provinsi(caller) OR
    (public.has_role(caller, 'admin_kab_kota'::public.app_role)
     AND EXISTS (
       SELECT 1 FROM public.clubs AS club
       WHERE club.id = p_club_id
         AND public.is_same_region(club.kabupaten_kota_id, caller)
     )) OR EXISTS (
    SELECT 1 FROM public.clubs AS club
    JOIN public.club_managers AS manager ON manager.club_id = club.id
    WHERE club.id = p_club_id
      AND club.is_verified = true
      AND manager.is_active = true
      AND manager.user_id = caller
  )) THEN RAISE EXCEPTION 'Only an active verified club manager or administrator may affiliate players'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = p_player_id)
  THEN RAISE EXCEPTION 'Player not found'; END IF;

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
      started_at = COALESCE(EXCLUDED.started_at, player_club_affiliations.started_at),
      ended_at = NULL
  RETURNING id INTO affiliation_id;

  RETURN affiliation_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_school_rpc(text,text,uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_club_rpc(text,text,uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_entity_rpc(text,uuid,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_managed_entities_rpc() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.affiliate_player_to_club_rpc(uuid,uuid,date) TO authenticated;

COMMIT;
