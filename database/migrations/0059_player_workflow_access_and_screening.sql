-- Player workflow hardening: association review, event-scoped barcode checks,
-- and a paginated AFP/AFK directory. This migration is not deployed remotely.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
	IF to_regclass('public.players') IS NULL
		OR to_regclass('public.player_academic_history') IS NULL
		OR to_regclass('public.event_team_rosters') IS NULL
		OR to_regclass('public.event_teams') IS NULL
		OR to_regclass('public.events') IS NULL
		OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
		OR to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
		OR to_regprocedure('public.is_same_region(uuid,uuid)') IS NULL THEN
		RAISE EXCEPTION 'Preflight failed: player, roster, event, or authorization dependencies are missing';
	END IF;

	IF NOT EXISTS (
		SELECT 1 FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = 'player_academic_history'
			AND column_name = 'school_id' AND data_type = 'uuid'
	) OR NOT EXISTS (
		SELECT 1 FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = 'players'
			AND column_name = 'created_by' AND data_type = 'uuid'
	) THEN
		RAISE EXCEPTION 'Preflight failed: player ownership or school affiliation columns differ';
	END IF;

	IF (
		SELECT pg_catalog.count(*)
		FROM information_schema.columns
		WHERE table_schema = 'public'
			AND table_name = 'event_teams'
			AND column_name IN (
				'screening_verified_at', 'screening_verified_by', 'screening_notes',
				'roster_locked', 'roster_locked_at', 'roster_locked_by',
				'registration_state', 'manager_user_id', 'withdrawn_by', 'withdrawn_at', 'withdrawal_reason'
			)
	) <> 11 THEN
		RAISE EXCEPTION 'Preflight failed: event team screening or withdrawal fields differ';
	END IF;
END;
$$;

CREATE OR REPLACE FUNCTION player_private.enforce_player_identity_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
	actor_id uuid := (SELECT auth.uid());
	is_province_admin boolean;
	is_region_admin boolean;
	is_uploader boolean;
	identity_changed boolean;
	review_state_changed boolean;
BEGIN
	IF actor_id IS NULL THEN
		RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
	END IF;

	is_province_admin := public.is_admin_provinsi(actor_id);
	is_region_admin := public.has_role(actor_id, 'admin_kab_kota'::public.app_role)
		AND NEW.kabupaten_kota_id = public.get_user_kabupaten_kota(actor_id);
	is_uploader := public.has_role(actor_id, 'panitia'::public.app_role)
		OR (
			public.has_role(actor_id, 'manajer_klub'::public.app_role)
			AND EXISTS (
				SELECT 1
				FROM public.club_managers AS manager_row
				JOIN public.clubs AS club_row ON club_row.id = manager_row.club_id
				WHERE manager_row.user_id = actor_id
					AND manager_row.is_active
					AND club_row.kabupaten_kota_id = NEW.kabupaten_kota_id
			)
		)
		OR (
			public.has_role(actor_id, 'official_sekolah'::public.app_role)
			AND EXISTS (
				SELECT 1
				FROM public.school_managers AS manager_row
				JOIN public.schools AS school_row ON school_row.id = manager_row.school_id
				WHERE manager_row.user_id = actor_id
					AND manager_row.is_active
					AND school_row.kabupaten_kota_id = NEW.kabupaten_kota_id
			)
		);

	IF TG_OP = 'INSERT' THEN
		IF NEW.created_by IS DISTINCT FROM actor_id
			OR NEW.verification_status <> 'pending'
			OR NEW.is_verified
			OR NEW.verified_by IS NOT NULL
			OR NEW.verified_at IS NOT NULL
			OR NEW.identity_locked_at IS NOT NULL THEN
			RAISE EXCEPTION 'Player registration must start as a pending, unverified record owned by the caller' USING ERRCODE = '42501';
		END IF;
		IF NOT (is_province_admin OR is_region_admin OR is_uploader) THEN
			RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
		END IF;
		RETURN NEW;
	END IF;

	IF NEW.created_by IS DISTINCT FROM OLD.created_by
		OR NEW.player_id_number IS DISTINCT FROM OLD.player_id_number
		OR NEW.barcode_value IS DISTINCT FROM OLD.barcode_value THEN
		RAISE EXCEPTION 'Player ownership and registration identifiers are immutable' USING ERRCODE = '42501';
	END IF;

	identity_changed := NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
		OR NEW.nik IS DISTINCT FROM OLD.nik
		OR NEW.full_name IS DISTINCT FROM OLD.full_name;
	IF (OLD.is_verified OR OLD.identity_locked_at IS NOT NULL) AND identity_changed AND NOT is_province_admin THEN
		RAISE EXCEPTION 'ERROR: Identitas pemain yang telah terverifikasi keabsahannya terkunci permanen untuk mencegah manipulasi usia.' USING ERRCODE = '42501';
	END IF;

	review_state_changed := NEW.is_verified IS DISTINCT FROM OLD.is_verified
		OR NEW.verification_status IS DISTINCT FROM OLD.verification_status;

	IF NOT is_province_admin THEN
		IF is_region_admin THEN
			IF NEW.kabupaten_kota_id IS DISTINCT FROM OLD.kabupaten_kota_id
				OR NEW.nik IS DISTINCT FROM OLD.nik
				OR NEW.nisn IS DISTINCT FROM OLD.nisn
				OR NEW.full_name IS DISTINCT FROM OLD.full_name
				OR NEW.nickname IS DISTINCT FROM OLD.nickname
				OR NEW.gender IS DISTINCT FROM OLD.gender
				OR NEW.birth_place IS DISTINCT FROM OLD.birth_place
				OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth
				OR NEW.blood_type IS DISTINCT FROM OLD.blood_type
				OR NEW.height_cm IS DISTINCT FROM OLD.height_cm
				OR NEW.weight_kg IS DISTINCT FROM OLD.weight_kg
				OR NEW.dominant_foot IS DISTINCT FROM OLD.dominant_foot
				OR NEW.primary_position IS DISTINCT FROM OLD.primary_position
				OR NEW.photo_url IS DISTINCT FROM OLD.photo_url THEN
				RAISE EXCEPTION 'Regional administrators may only review player verification status' USING ERRCODE = '42501';
			END IF;
		ELSIF is_uploader AND OLD.created_by = actor_id THEN
			IF review_state_changed
				OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
				OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
				OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at
				OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
				OR OLD.is_verified
				OR OLD.identity_locked_at IS NOT NULL THEN
				RAISE EXCEPTION 'Uploaders cannot change verification state or edit a verified player' USING ERRCODE = '42501';
			END IF;
		ELSE
			RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
		END IF;
	END IF;

	IF review_state_changed THEN
		IF NOT (is_province_admin OR is_region_admin) THEN
			RAISE EXCEPTION 'Only regional or provincial administrators may review players' USING ERRCODE = '42501';
		END IF;

		IF NEW.verification_status = 'verified' THEN
			IF NOT EXISTS (
				SELECT 1 FROM public.player_verification_documents AS document_row
				WHERE document_row.player_id = OLD.id
					AND document_row.document_type = 'akta_kelahiran'::public.player_document_type
					AND document_row.is_valid IS TRUE
			) OR NOT EXISTS (
				SELECT 1 FROM public.player_verification_documents AS document_row
				WHERE document_row.player_id = OLD.id
					AND document_row.document_type = 'kartu_keluarga'::public.player_document_type
					AND document_row.is_valid IS TRUE
			) THEN
				RAISE EXCEPTION 'Birth certificate and family card must be verified before player approval' USING ERRCODE = '23514';
			END IF;
			NEW.is_verified := true;
			NEW.verified_by := actor_id;
			NEW.verified_at := pg_catalog.now();
			NEW.identity_locked_at := coalesce(OLD.identity_locked_at, pg_catalog.now());
			NEW.rejection_reason := NULL;
		ELSE
			NEW.is_verified := false;
			NEW.verified_by := actor_id;
			NEW.verified_at := pg_catalog.now();
			IF NEW.verification_status = 'rejected'
				AND length(pg_catalog.btrim(coalesce(NEW.rejection_reason, ''))) = 0 THEN
				RAISE EXCEPTION 'A rejection reason is required' USING ERRCODE = '23514';
			END IF;
		END IF;
	ELSIF NEW.verified_by IS DISTINCT FROM OLD.verified_by
		OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
		OR NEW.identity_locked_at IS DISTINCT FROM OLD.identity_locked_at THEN
		IF NOT is_province_admin THEN
			RAISE EXCEPTION 'Verification audit fields are managed by the database' USING ERRCODE = '42501';
		END IF;
	END IF;

	NEW.updated_at := pg_catalog.now();
	RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION player_private.enforce_player_identity_rules() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.can_review_tournament_player(p_player_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
	SELECT (SELECT auth.uid()) IS NOT NULL
		AND EXISTS (
			SELECT 1
			FROM public.event_team_rosters AS roster_row
			JOIN public.event_teams AS team_row ON team_row.id = roster_row.team_id
			JOIN public.events AS event_row ON event_row.id = team_row.event_id
			WHERE roster_row.player_id = p_player_id
				AND (
					public.is_admin_provinsi((SELECT auth.uid()))
					OR (
						public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
						AND public.is_same_region(event_row.kabupaten_kota_id, (SELECT auth.uid()))
					)
				)
		);
$$;

REVOKE ALL ON FUNCTION public.can_review_tournament_player(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_review_tournament_player(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_team_screening_details_rpc(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
	v_actor uuid := (SELECT auth.uid());
	v_event public.events%ROWTYPE;
	v_roster jsonb;
BEGIN
	IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
	SELECT event_row.* INTO v_event
	FROM public.events AS event_row
	JOIN public.event_teams AS team_row ON team_row.event_id = event_row.id
	WHERE team_row.id = p_team_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Team not found'; END IF;
	IF NOT (
		public.is_admin_provinsi(v_actor)
		OR (
			public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
			AND public.is_same_region(v_event.kabupaten_kota_id, v_actor)
		)
	) THEN RAISE EXCEPTION 'Only authorized association administrators may inspect player documents'; END IF;

	SELECT coalesce(
		pg_catalog.jsonb_agg(
			pg_catalog.jsonb_build_object(
				'id', roster_row.id,
				'team_id', roster_row.team_id,
				'player_id', roster_row.player_id,
				'jersey_number', roster_row.jersey_number,
				'position', roster_row.position,
				'is_captain', roster_row.is_captain,
				'screening_status', roster_row.screening_status,
				'screening_reason', roster_row.screening_reason,
				'player', pg_catalog.jsonb_build_object(
					'id', player_row.id,
					'full_name', player_row.full_name,
					'date_of_birth', player_row.date_of_birth,
					'age_years', pg_catalog.date_part('year', pg_catalog.age(CURRENT_DATE, player_row.date_of_birth))::integer,
					'photo_url', player_row.photo_url,
					'barcode_value', player_row.barcode_value,
					'nisn', player_row.nisn,
					'primary_position', player_row.primary_position,
					'verification_status', player_row.verification_status
				),
				'documents', coalesce((
					SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
						'id', document_row.id,
						'document_type', document_row.document_type,
						'document_number', document_row.document_number,
						'file_url', document_row.file_url,
						'is_valid', document_row.is_valid,
						'notes', document_row.notes
					) ORDER BY document_row.created_at DESC)
					FROM public.player_verification_documents AS document_row
					WHERE document_row.player_id = player_row.id
				), '[]'::jsonb),
				'academic_history', coalesce((
					SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
						'tier', history_row.tier,
						'institution_name', history_row.institution_name,
						'student_id_number', history_row.student_id_number,
						'is_current', history_row.is_current,
						'status', history_row.status
					) ORDER BY history_row.year_start DESC)
					FROM public.player_academic_history AS history_row
					WHERE history_row.player_id = player_row.id
				), '[]'::jsonb)
			) ORDER BY roster_row.jersey_number
		), '[]'::jsonb
	) INTO v_roster
	FROM public.event_team_rosters AS roster_row
	JOIN public.players AS player_row ON player_row.id = roster_row.player_id
	WHERE roster_row.team_id = p_team_id;

	RETURN pg_catalog.jsonb_build_object('roster', v_roster);
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_event_team_association_screening()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
	v_actor uuid := (SELECT auth.uid());
	v_event_region uuid;
	v_is_association_admin boolean;
	v_is_manager_withdrawal boolean;
	v_screening_changed boolean;
BEGIN
	v_screening_changed := NEW.status IS DISTINCT FROM OLD.status
		OR NEW.screening_notes IS DISTINCT FROM OLD.screening_notes
		OR NEW.screening_verified_at IS DISTINCT FROM OLD.screening_verified_at
		OR NEW.screening_verified_by IS DISTINCT FROM OLD.screening_verified_by
		OR NEW.roster_locked IS DISTINCT FROM OLD.roster_locked
		OR NEW.roster_locked_at IS DISTINCT FROM OLD.roster_locked_at
		OR NEW.roster_locked_by IS DISTINCT FROM OLD.roster_locked_by;
	IF NOT v_screening_changed THEN RETURN NEW; END IF;
	IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

	SELECT event_row.kabupaten_kota_id INTO v_event_region
	FROM public.events AS event_row
	WHERE event_row.id = OLD.event_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;

	v_is_association_admin := public.is_admin_provinsi(v_actor)
		OR (
			public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
			AND public.is_same_region(v_event_region, v_actor)
		);
	v_is_manager_withdrawal := OLD.registration_state = 'CONFIRMED'
		AND NEW.registration_state = 'WITHDRAWN'
		AND NEW.status::text = 'REJECTED'
		AND NEW.manager_user_id = v_actor
		AND NEW.withdrawn_by = v_actor
		AND NEW.withdrawn_at IS NOT NULL
		AND length(pg_catalog.btrim(coalesce(NEW.withdrawal_reason, ''))) > 0;

	IF NOT (v_is_association_admin OR v_is_manager_withdrawal) THEN
		RAISE EXCEPTION 'Only AFP/AFK may decide roster screening and freeze status';
	END IF;

	RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_event_team_association_screening() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_guard_event_team_association_screening ON public.event_teams;
CREATE TRIGGER zz_guard_event_team_association_screening
	BEFORE UPDATE OF status, screening_notes, screening_verified_at, screening_verified_by,
		roster_locked, roster_locked_at, roster_locked_by
	ON public.event_teams
	FOR EACH ROW
	EXECUTE FUNCTION public.guard_event_team_association_screening();

CREATE OR REPLACE FUNCTION public.screen_event_player_barcode_rpc(
	p_event_id uuid,
	p_barcode text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
	v_actor uuid := (SELECT auth.uid());
	v_event public.events%ROWTYPE;
	v_match_count bigint;
	v_player_name text;
	v_team_name text;
	v_jersey_number integer;
	v_barcode text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_barcode, '')));
BEGIN
	IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
	IF v_barcode !~ '^AFP-PL-[0-9]{4}-[0-9]{5}$' THEN
		RETURN pg_catalog.jsonb_build_object(
			'is_valid', false,
			'message', 'Barcode tidak valid untuk roster kompetisi ini.'
		);
	END IF;

	SELECT event_row.* INTO v_event
	FROM public.events AS event_row
	WHERE event_row.id = p_event_id;
	IF NOT FOUND THEN RAISE EXCEPTION 'Competition not found'; END IF;
	IF NOT (
		public.has_role(v_actor, 'panitia'::public.app_role)
		AND (v_event.created_by = v_actor OR v_event.organizer_user_id = v_actor)
	) THEN RAISE EXCEPTION 'Not authorized to screen players for this competition'; END IF;

	SELECT
		pg_catalog.count(*),
		pg_catalog.min(player_row.full_name::text),
		pg_catalog.min(team_row.team_name::text),
		pg_catalog.min(roster_row.jersey_number)
	INTO v_match_count, v_player_name, v_team_name, v_jersey_number
	FROM public.event_teams AS team_row
	JOIN public.event_team_rosters AS roster_row ON roster_row.team_id = team_row.id
	JOIN public.players AS player_row ON player_row.id = roster_row.player_id
	WHERE team_row.event_id = p_event_id
		AND team_row.status::text = 'OFFICIALLY_APPROVED'
		AND team_row.roster_locked
		AND roster_row.screening_status::text = 'ELIGIBLE'
		AND player_row.barcode_value = v_barcode
		AND player_row.is_verified
		AND player_row.verification_status::text = 'verified';

	IF v_match_count <> 1 THEN
		RETURN pg_catalog.jsonb_build_object(
			'is_valid', false,
			'message', 'Barcode tidak valid untuk roster kompetisi ini.'
		);
	END IF;

	RETURN pg_catalog.jsonb_build_object(
		'is_valid', true,
		'message', 'Pemain tervalidasi dan terdaftar pada roster kompetisi.',
		'player_name', v_player_name,
		'team_name', v_team_name,
		'jersey_number', v_jersey_number
	);
END;
$$;

REVOKE ALL ON FUNCTION public.screen_event_player_barcode_rpc(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.screen_event_player_barcode_rpc(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_player_admin_directory_rpc(
	p_status text DEFAULT 'all',
	p_region_id uuid DEFAULT NULL,
	p_tier text DEFAULT NULL,
	p_search text DEFAULT NULL,
	p_limit integer DEFAULT 50,
	p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
	v_actor uuid := (SELECT auth.uid());
	v_region_id uuid;
	v_status text := coalesce(p_status, 'all');
	v_tier text := nullif(pg_catalog.btrim(coalesce(p_tier, '')), '');
	v_search text := nullif(pg_catalog.btrim(coalesce(p_search, '')), '');
	v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
	v_offset integer := greatest(coalesce(p_offset, 0), 0);
	v_total bigint;
	v_items jsonb;
BEGIN
	IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
	IF NOT (
		public.is_admin_provinsi(v_actor)
		OR public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
	) THEN RAISE EXCEPTION 'Only association administrators may access the player directory'; END IF;
	IF v_status NOT IN ('all', 'pending', 'verified', 'rejected', 'suspended') THEN
		RAISE EXCEPTION 'Invalid player verification status';
	END IF;
	IF v_tier IS NOT NULL AND v_tier NOT IN ('SD', 'SMP', 'SMA', 'MAHASISWA') THEN
		RAISE EXCEPTION 'Invalid academic tier';
	END IF;

	IF public.has_role(v_actor, 'admin_kab_kota'::public.app_role)
		AND NOT public.is_admin_provinsi(v_actor) THEN
		v_region_id := public.get_user_kabupaten_kota(v_actor);
		IF v_region_id IS NULL THEN
			RAISE EXCEPTION 'Admin Kab/Kota has no assigned region';
		END IF;
		IF p_region_id IS NOT NULL AND p_region_id <> v_region_id THEN
			RAISE EXCEPTION 'Admin Kab/Kota may only access its own region';
		END IF;
	ELSE
		v_region_id := p_region_id;
	END IF;

	SELECT pg_catalog.count(*) INTO v_total
	FROM public.players AS player_row
	WHERE (v_region_id IS NULL OR player_row.kabupaten_kota_id = v_region_id)
		AND (v_status = 'all' OR player_row.verification_status::text = v_status)
		AND (
			v_tier IS NULL
			OR EXISTS (
				SELECT 1
				FROM public.player_academic_history AS history_row
				WHERE history_row.player_id = player_row.id
					AND history_row.is_current
					AND history_row.tier::text = v_tier
			)
		)
		AND (
			v_search IS NULL
			OR pg_catalog.strpos(pg_catalog.lower(player_row.full_name), pg_catalog.lower(v_search)) > 0
			OR pg_catalog.strpos(pg_catalog.lower(player_row.player_id_number), pg_catalog.lower(v_search)) > 0
			OR player_row.nik LIKE v_search || '%'
		);

	SELECT coalesce(
		pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
			'id', page_row.id,
			'player_id_number', page_row.player_id_number,
			'full_name', page_row.full_name,
			'nik', page_row.nik,
			'kabupaten_kota_id', page_row.kabupaten_kota_id,
			'verification_status', page_row.verification_status,
			'is_verified', page_row.is_verified,
			'date_of_birth', page_row.date_of_birth,
			'photo_url', page_row.photo_url,
			'created_at', page_row.created_at
		) ORDER BY page_row.created_at DESC, page_row.id DESC), '[]'::jsonb
	) INTO v_items
	FROM (
		SELECT
			player_row.id,
			player_row.player_id_number,
			player_row.full_name,
			player_row.nik,
			player_row.kabupaten_kota_id,
			player_row.verification_status::text AS verification_status,
			player_row.is_verified,
			player_row.date_of_birth,
			player_row.photo_url,
			player_row.created_at
		FROM public.players AS player_row
		WHERE (v_region_id IS NULL OR player_row.kabupaten_kota_id = v_region_id)
			AND (v_status = 'all' OR player_row.verification_status::text = v_status)
			AND (
				v_tier IS NULL
				OR EXISTS (
					SELECT 1
					FROM public.player_academic_history AS history_row
					WHERE history_row.player_id = player_row.id
						AND history_row.is_current
						AND history_row.tier::text = v_tier
				)
			)
			AND (
				v_search IS NULL
				OR pg_catalog.strpos(pg_catalog.lower(player_row.full_name), pg_catalog.lower(v_search)) > 0
				OR pg_catalog.strpos(pg_catalog.lower(player_row.player_id_number), pg_catalog.lower(v_search)) > 0
				OR player_row.nik LIKE v_search || '%'
			)
		ORDER BY player_row.created_at DESC, player_row.id DESC
		LIMIT v_limit OFFSET v_offset
	) AS page_row;

	RETURN pg_catalog.jsonb_build_object(
		'items', v_items,
		'total', v_total,
		'limit', v_limit,
		'offset', v_offset
	);
END;
$$;

REVOKE ALL ON FUNCTION public.get_player_admin_directory_rpc(text, uuid, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_player_admin_directory_rpc(text, uuid, text, text, integer, integer) TO authenticated;

COMMIT;
