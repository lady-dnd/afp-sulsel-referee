-- DRAFT OFFLINE: approval and review required before staging or production use.
-- Depends on 0016 match-sheet, 0022 player identity, 0024 tournament-entry, 0026 lineup/cards, and 0027 standings drafts.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.players') IS NULL
    OR to_regclass('public.match_lineups') IS NULL
    OR to_regclass('public.match_incidents') IS NULL
    OR to_regclass('public.event_matches') IS NULL
    OR to_regclass('public.event_teams') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.kabupaten_kota') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: required player, matchday, tournament, or region tables are missing';
  END IF;
END;
$$;

DO $$
BEGIN
  CREATE TYPE public.tournament_certificate_type AS ENUM (
    'PARTICIPATION_PLAYER',
    'PARTICIPATION_OFFICIAL',
    'CHAMPION_1',
    'CHAMPION_2',
    'CHAMPION_3',
    'TOP_SCORER',
    'BEST_PLAYER',
    'BEST_GOALKEEPER',
    'FAIR_PLAY'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

CREATE TABLE IF NOT EXISTS public.tournament_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number VARCHAR(100) NOT NULL UNIQUE,
  certificate_type public.tournament_certificate_type NOT NULL,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.event_teams(id) ON DELETE SET NULL,
  player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  recipient_name VARCHAR(150) NOT NULL,
  recipient_role VARCHAR(50) NOT NULL,
  team_name VARCHAR(150),
  achievement_label VARCHAR(150),
  verification_code VARCHAR(64) NOT NULL UNIQUE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_cert_player ON public.tournament_certificates(player_id);
CREATE INDEX IF NOT EXISTS idx_cert_event ON public.tournament_certificates(event_id);
CREATE INDEX IF NOT EXISTS idx_cert_code ON public.tournament_certificates(verification_code);

ALTER TABLE public.tournament_certificates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tournament_certificates FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.tournament_certificates TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.tournament_certificates TO authenticated;

DROP POLICY IF EXISTS "Public certificates readable through verification" ON public.tournament_certificates;
CREATE POLICY "Public certificates readable through verification"
  ON public.tournament_certificates FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Authorized organizers can issue certificates" ON public.tournament_certificates;
CREATE POLICY "Authorized organizers can issue certificates"
  ON public.tournament_certificates FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = tournament_certificates.event_id
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
          )
        )
    )
  );

DROP POLICY IF EXISTS "Authorized organizers can update certificates" ON public.tournament_certificates;
CREATE POLICY "Authorized organizers can update certificates"
  ON public.tournament_certificates FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = tournament_certificates.event_id
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = tournament_certificates.event_id
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region((SELECT auth.uid()), event_row.kabupaten_kota_id)
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.get_player_career_stats_rpc(
  p_barcode TEXT DEFAULT NULL,
  p_player_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_player_id UUID;
  v_stats JSONB;
BEGIN
  IF p_player_id IS NOT NULL THEN
    v_player_id := p_player_id;
  ELSE
    SELECT id INTO v_player_id
    FROM public.players
    WHERE barcode_value = p_barcode
      AND is_verified
      AND verification_status = 'verified';
  END IF;

  IF v_player_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'total_matches', 0,
      'starter_count', 0,
      'substitute_count', 0,
      'estimated_minutes_played', 0,
      'total_goals', 0,
      'penalty_goals', 0,
      'total_assists', 0,
      'yellow_cards', 0,
      'red_cards', 0,
      'clean_sheets', 0,
      'tournaments_count', 0,
      'match_history', '[]'::jsonb,
      'certificates_list', '[]'::jsonb
    );
  END IF;

  WITH lineup_rows AS (
    SELECT lineup.id, lineup.match_id, lineup.team_id, lineup.lineup_role,
      lineup.position, match_row.event_id, match_row.match_date,
      match_row.team_a_name, match_row.team_b_name,
      match_row.home_team_id, match_row.away_team_id,
      match_row.score_a, match_row.score_b,
      match_row.score_team_a, match_row.score_team_b,
      event_row.name AS tournament_name
    FROM public.match_lineups AS lineup
    JOIN public.event_matches AS match_row ON match_row.id = lineup.match_id
    JOIN public.events AS event_row ON event_row.id = match_row.event_id
    WHERE lineup.player_id = v_player_id
      AND (match_row.status = 'completed' OR match_row.status_code = 'completed')
  ), incident_stats AS (
    SELECT
      COUNT(*) FILTER (WHERE incident.incident_type_code = 'goal')::integer AS total_goals,
      COUNT(*) FILTER (WHERE incident.incident_type_code = 'penalty_goal')::integer AS penalty_goals,
      COUNT(*) FILTER (WHERE incident.assist_player_id = v_player_id)::integer AS total_assists,
      COUNT(*) FILTER (WHERE incident.incident_type_code = 'yellow_card')::integer AS yellow_cards,
      COUNT(*) FILTER (WHERE incident.incident_type_code = 'red_card')::integer AS red_cards
    FROM public.match_incidents AS incident
    JOIN public.match_lineups AS lineup
      ON lineup.match_id = incident.match_id
     AND lineup.player_id = v_player_id
  ), clean_sheet_rows AS (
    SELECT COUNT(*)::integer AS clean_sheets
    FROM lineup_rows AS lineup
    WHERE lineup.position = 'GK'
      AND (
        CASE
          WHEN lineup.team_id = lineup.home_team_id THEN COALESCE(lineup.score_b, lineup.score_team_b, 0)
          WHEN lineup.team_id = lineup.away_team_id THEN COALESCE(lineup.score_a, lineup.score_team_a, 0)
          WHEN lineup.team_id IS NOT NULL AND lineup.team_a_name = (
            SELECT team_row.team_name FROM public.event_teams AS team_row WHERE team_row.id = lineup.team_id
          ) THEN COALESCE(lineup.score_b, lineup.score_team_b, 0)
          WHEN lineup.team_id IS NOT NULL AND lineup.team_b_name = (
            SELECT team_row.team_name FROM public.event_teams AS team_row WHERE team_row.id = lineup.team_id
          ) THEN COALESCE(lineup.score_a, lineup.score_team_a, 0)
          ELSE 999
        END
      ) = 0
  ), history_rows AS (
    SELECT COALESCE(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'match_id', lineup.match_id,
        'match_date', lineup.match_date,
        'tournament_name', lineup.tournament_name,
        'team_name', (
          SELECT team_row.team_name FROM public.event_teams AS team_row WHERE team_row.id = lineup.team_id
        ),
        'opponent_name', CASE
          WHEN lineup.team_id = lineup.home_team_id THEN lineup.team_b_name
          WHEN lineup.team_id = lineup.away_team_id THEN lineup.team_a_name
          ELSE CASE
            WHEN lineup.team_a_name = (SELECT team_row.team_name FROM public.event_teams AS team_row WHERE team_row.id = lineup.team_id)
              THEN lineup.team_b_name
            ELSE lineup.team_a_name
          END
        END,
        'team_score', CASE
          WHEN lineup.team_id = lineup.home_team_id THEN COALESCE(lineup.score_a, lineup.score_team_a, 0)
          WHEN lineup.team_id = lineup.away_team_id THEN COALESCE(lineup.score_b, lineup.score_team_b, 0)
          ELSE COALESCE(lineup.score_a, lineup.score_team_a, 0)
        END,
        'opponent_score', CASE
          WHEN lineup.team_id = lineup.home_team_id THEN COALESCE(lineup.score_b, lineup.score_team_b, 0)
          WHEN lineup.team_id = lineup.away_team_id THEN COALESCE(lineup.score_a, lineup.score_team_a, 0)
          ELSE COALESCE(lineup.score_b, lineup.score_team_b, 0)
        END,
        'lineup_role', lineup.lineup_role,
        'incident_marks', (
          SELECT COALESCE(pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'incident_type_code', incident.incident_type_code,
              'minute', incident.minute
            ) ORDER BY incident.minute, incident.created_at
          ), '[]'::jsonb)
          FROM public.match_incidents AS incident
          WHERE incident.match_id = lineup.match_id
            AND (incident.player_id = v_player_id OR incident.assist_player_id = v_player_id)
        )
      ) ORDER BY lineup.match_date DESC
    ), '[]'::jsonb) AS items
    FROM (SELECT * FROM lineup_rows ORDER BY match_date DESC LIMIT 15) AS lineup
  ), certificate_rows AS (
    SELECT COALESCE(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', certificate.id,
        'certificate_number', certificate.certificate_number,
        'certificate_type', certificate.certificate_type,
        'recipient_name', certificate.recipient_name,
        'recipient_role', certificate.recipient_role,
        'team_name', certificate.team_name,
        'achievement_label', certificate.achievement_label,
        'verification_code', certificate.verification_code,
        'issued_at', certificate.issued_at,
        'metadata', certificate.metadata
      ) ORDER BY certificate.issued_at DESC
    ), '[]'::jsonb) AS items
    FROM public.tournament_certificates AS certificate
    WHERE certificate.player_id = v_player_id
  )
  SELECT pg_catalog.jsonb_build_object(
    'total_matches', (SELECT COUNT(*)::integer FROM lineup_rows),
    'starter_count', (SELECT COUNT(*) FILTER (WHERE lineup_role = 'STARTER')::integer FROM lineup_rows),
    'substitute_count', (SELECT COUNT(*) FILTER (WHERE lineup_role = 'SUBSTITUTE')::integer FROM lineup_rows),
    'estimated_minutes_played', (
      (SELECT COUNT(*) FILTER (WHERE lineup_role = 'STARTER')::integer FROM lineup_rows) * 40
      + (SELECT COUNT(*) FILTER (WHERE lineup_role = 'SUBSTITUTE')::integer FROM lineup_rows) * 10
    ),
    'total_goals', (SELECT total_goals FROM incident_stats),
    'penalty_goals', (SELECT penalty_goals FROM incident_stats),
    'total_assists', (SELECT total_assists FROM incident_stats),
    'yellow_cards', (SELECT yellow_cards FROM incident_stats),
    'red_cards', (SELECT red_cards FROM incident_stats),
    'clean_sheets', (SELECT clean_sheets FROM clean_sheet_rows),
    'tournaments_count', (SELECT COUNT(DISTINCT event_id)::integer FROM lineup_rows),
    'match_history', (SELECT items FROM history_rows),
    'certificates_list', (SELECT items FROM certificate_rows)
  ) INTO v_stats
  FROM incident_stats;

  RETURN v_stats;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_tournament_certificate_rpc(
  p_verification_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT pg_catalog.jsonb_build_object(
    'is_verified', true,
    'status', 'DOKUMEN ASLI & TERVERIFIKASI AFP SULSEL',
    'certificate_number', certificate.certificate_number,
    'certificate_type', certificate.certificate_type,
    'recipient_name', certificate.recipient_name,
    'recipient_role', certificate.recipient_role,
    'team_name', certificate.team_name,
    'achievement_label', certificate.achievement_label,
    'event_name', event_row.name,
    'issued_at', certificate.issued_at,
    'verification_code', certificate.verification_code
  )
  INTO v_result
  FROM public.tournament_certificates AS certificate
  JOIN public.events AS event_row ON event_row.id = certificate.event_id
  WHERE certificate.verification_code = p_verification_code;

  IF v_result IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'is_verified', false,
      'status', 'DOKUMEN TIDAK DITEMUKAN',
      'certificate_number', NULL,
      'recipient_name', NULL,
      'event_name', NULL,
      'verification_code', p_verification_code
    );
  END IF;

  RETURN v_result;
END;
$$;

-- 1. Cabut direct SELECT dari publik / anonim
REVOKE SELECT ON TABLE public.tournament_certificates FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tournament_certificates TO authenticated;

-- 2. Bersihkan seluruh policy SELECT lama / draf
DROP POLICY IF EXISTS "Public certificates readable through verification" ON public.tournament_certificates;
DROP POLICY IF EXISTS "Organizers, admins, and recipients can view certificates" ON public.tournament_certificates;
DROP POLICY IF EXISTS "Authorized organizers and managers can view certificates" ON public.tournament_certificates;
DROP POLICY IF EXISTS "Authorized organizers can view certificates" ON public.tournament_certificates;

-- 3. Pasang policy SELECT bersih (hanya berbasis event & role resmi)
CREATE POLICY "Authorized organizers can view certificates"
  ON public.tournament_certificates FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events AS event_row
      WHERE event_row.id = tournament_certificates.event_id
        AND (
          event_row.created_by = (SELECT auth.uid())
          OR public.is_admin_provinsi((SELECT auth.uid()))
          OR (
            public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
            AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
          )
        )
    )
  );


REVOKE ALL ON FUNCTION public.get_player_career_stats_rpc(text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_tournament_certificate_rpc(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_player_career_stats_rpc(text,uuid) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.verify_tournament_certificate_rpc(text) TO authenticated, anon;

COMMIT;
