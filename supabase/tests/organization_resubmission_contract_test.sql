BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(28);

DO $fixture$
DECLARE
	v_province_id uuid := pg_catalog.gen_random_uuid();
	v_region_a uuid := pg_catalog.gen_random_uuid();
	v_region_b uuid := pg_catalog.gen_random_uuid();
	v_school_id uuid := pg_catalog.gen_random_uuid();
	v_club_id uuid := pg_catalog.gen_random_uuid();
	v_actor record;
	v_actor_id uuid;
	v_email text;
	v_npsn text := pg_catalog.lpad(pg_catalog.floor(pg_catalog.random() * 100000000)::bigint::text, 8, '0');
	v_club_code text := 'PGTAP-RS-' || pg_catalog.lpad(pg_catalog.floor(pg_catalog.random() * 1000000)::bigint::text, 6, '0');
BEGIN
	INSERT INTO public.provinsi (id, name, code)
	VALUES (v_province_id, 'PGTAP Resubmission Province', 'RS');
	INSERT INTO public.kabupaten_kota (id, name, provinsi_id)
	VALUES
		(v_region_a, 'PGTAP Resubmission Region A', v_province_id),
		(v_region_b, 'PGTAP Resubmission Region B', v_province_id);

	FOR v_actor IN
		SELECT actor_data.actor_key, actor_data.actor_role, actor_data.actor_region
		FROM (VALUES
			('school_manager', 'official_sekolah'::public.app_role, v_region_a),
			('club_manager', 'manajer_klub'::public.app_role, v_region_a),
			('regional_admin', 'admin_kab_kota'::public.app_role, v_region_a),
			('remote_admin', 'admin_kab_kota'::public.app_role, v_region_b),
			('province_admin', 'admin_provinsi'::public.app_role, v_region_a),
			('stranger', 'wasit'::public.app_role, v_region_a)
		) AS actor_data(actor_key, actor_role, actor_region)
	LOOP
		v_actor_id := pg_catalog.gen_random_uuid();
		v_email := pg_catalog.format('organization-resubmission-%s-%s@example.test', v_actor.actor_key, pg_catalog.left(v_actor_id::text, 8));
		INSERT INTO auth.users (id, email, raw_user_meta_data)
		VALUES (
			v_actor_id,
			v_email,
			pg_catalog.jsonb_build_object(
				'full_name', pg_catalog.format('PGTAP %s', v_actor.actor_key),
				'kabupaten_kota_id', v_actor.actor_region::text,
				'requested_role', v_actor.actor_role::text
			)
		);
		INSERT INTO public.user_roles (user_id, email, role)
		VALUES (v_actor_id, v_email, v_actor.actor_role);
		PERFORM pg_catalog.set_config(
			pg_catalog.format('organization_resubmission_fixture.%s_id', v_actor.actor_key),
			v_actor_id::text,
			true
		);
	END LOOP;

	PERFORM pg_catalog.set_config(
		'request.jwt.claim.sub',
		current_setting('organization_resubmission_fixture.province_admin_id'),
		true
	);
	UPDATE public.profiles
	SET registration_status = 'approved',
			approved_at = pg_catalog.now(),
			approved_by = current_setting('organization_resubmission_fixture.province_admin_id')::uuid,
			is_active = true
	WHERE id IN (
		current_setting('organization_resubmission_fixture.school_manager_id')::uuid,
		current_setting('organization_resubmission_fixture.club_manager_id')::uuid,
		current_setting('organization_resubmission_fixture.regional_admin_id')::uuid,
		current_setting('organization_resubmission_fixture.remote_admin_id')::uuid,
		current_setting('organization_resubmission_fixture.province_admin_id')::uuid,
		current_setting('organization_resubmission_fixture.stranger_id')::uuid
	);

	WHILE EXISTS (SELECT 1 FROM public.schools WHERE npsn = v_npsn) LOOP
		v_npsn := pg_catalog.lpad(pg_catalog.floor(pg_catalog.random() * 100000000)::bigint::text, 8, '0');
	END LOOP;
	WHILE EXISTS (SELECT 1 FROM public.clubs WHERE code = v_club_code) LOOP
		v_club_code := 'PGTAP-RS-' || pg_catalog.lpad(pg_catalog.floor(pg_catalog.random() * 1000000)::bigint::text, 6, '0');
	END LOOP;

	INSERT INTO public.schools (
		id, name, npsn, kabupaten_kota_id, owner_user_id, is_verified,
		verification_status, verification_notes, address, phone, email
	) VALUES (
		v_school_id, 'PGTAP Rejected School', v_npsn, v_region_a,
		current_setting('organization_resubmission_fixture.school_manager_id')::uuid,
		false, 'rejected', 'Update school address', 'Old school address', '081234567890', 'school@example.test'
	);
	INSERT INTO public.school_managers (school_id, user_id, is_active)
	VALUES (v_school_id, current_setting('organization_resubmission_fixture.school_manager_id')::uuid, true);

	INSERT INTO public.clubs (
		id, name, code, kabupaten_kota_id, owner_user_id, is_verified,
		verification_status, verification_notes, address, phone, email
	) VALUES (
		v_club_id, 'PGTAP Rejected Club', v_club_code, v_region_a,
		current_setting('organization_resubmission_fixture.club_manager_id')::uuid,
		false, 'rejected', 'Update club address', 'Old club address', '081234567891', 'club@example.test'
	);
	INSERT INTO public.club_managers (club_id, user_id, is_active)
	VALUES (v_club_id, current_setting('organization_resubmission_fixture.club_manager_id')::uuid, true);

	PERFORM pg_catalog.set_config('organization_resubmission_fixture.school_id', v_school_id::text, true);
	PERFORM pg_catalog.set_config('organization_resubmission_fixture.club_id', v_club_id::text, true);
	PERFORM pg_catalog.set_config('organization_resubmission_fixture.region_a_id', v_region_a::text, true);
	PERFORM pg_catalog.set_config('organization_resubmission_fixture.npsn', v_npsn, true);
	PERFORM pg_catalog.set_config('organization_resubmission_fixture.club_code', v_club_code, true);
END;
$fixture$;

SELECT has_column('public', 'schools', 'verification_document_path', 'Schools can store a private verification document path');
SELECT has_column('public', 'clubs', 'verification_document_path', 'Clubs can store a private verification document path');
SELECT ok(to_regprocedure('public.get_my_organization_summary_v2_rpc(text)') IS NOT NULL, 'Owner summary v2 exists');
SELECT ok(to_regprocedure('public.get_my_organization_verification_history_rpc(text,uuid)') IS NOT NULL, 'Owner-bound verification history RPC exists');
SELECT ok(to_regprocedure('public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)') IS NOT NULL, 'Resubmission RPC exists');
SELECT ok(to_regprocedure('public.set_entity_verification_status(text,uuid,text,text)') IS NOT NULL, 'Verification decision RPC exists');
SELECT ok(has_function_privilege('authenticated', 'public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)', 'EXECUTE'), 'Authenticated callers can request resubmission');
SELECT ok(NOT has_function_privilege('anon', 'public.resubmit_organization_verification(text,uuid,text,text,uuid,text,text,text,text)', 'EXECUTE'), 'Anonymous callers cannot request resubmission');
SELECT ok(has_function_privilege('authenticated', 'public.get_my_organization_verification_history_rpc(text,uuid)', 'EXECUTE'), 'Authenticated callers can request history subject to owner/admin checks');
SELECT ok(NOT has_function_privilege('anon', 'public.get_my_organization_verification_history_rpc(text,uuid)', 'EXECUTE'), 'Anonymous callers cannot request history');
SELECT ok(EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = 'public.schools'::regclass AND tgname = 'schools_log_verification_change' AND NOT tgisinternal), 'School status transitions are audited');
SELECT ok(EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = 'public.clubs'::regclass AND tgname = 'clubs_log_verification_change' AND NOT tgisinternal), 'Club status transitions are audited');
SELECT ok(EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'organization-verification' AND public = false AND file_size_limit = 5242880), 'Organization verification documents use a private size-limited bucket');
SELECT ok(EXISTS (SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid = 'storage.objects'::regclass AND polname = 'Organization managers read own verification documents'), 'Only organization managers and regional reviewers can read verification documents');
SELECT ok(EXISTS (SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid = 'storage.objects'::regclass AND polname = 'Organization managers upload rejected verification documents'), 'Only managers can upload documents for rejected organizations');
SELECT ok(EXISTS (SELECT 1 FROM pg_catalog.pg_policy WHERE polrelid = 'storage.objects'::regclass AND polname = 'Organization uploader removes own verification documents'), 'Upload cleanup is limited to the uploader');

SELECT pg_catalog.set_config(
	'request.jwt.claim.sub',
	current_setting('organization_resubmission_fixture.school_manager_id'),
	true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
	public.resubmit_organization_verification(
		'school', current_setting('organization_resubmission_fixture.school_id')::uuid,
		'PGTAP Corrected School', current_setting('organization_resubmission_fixture.npsn'),
		current_setting('organization_resubmission_fixture.region_a_id')::uuid,
		'Corrected school address', '081234567890', 'school@example.test', NULL
	),
	true,
	'an active school manager can resubmit the rejected school'
);
RESET ROLE;
SELECT extensions.ok(
	EXISTS (
		SELECT 1 FROM public.schools
		WHERE id = current_setting('organization_resubmission_fixture.school_id')::uuid
			AND name = 'PGTAP Corrected School'
			AND verification_status = 'pending'
			AND is_verified = false
			AND verification_notes IS NULL
	),
	'school corrections are saved and return the same entity to pending'
);

SELECT pg_catalog.set_config(
	'request.jwt.claim.sub',
	current_setting('organization_resubmission_fixture.school_manager_id'),
	true
);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(
	EXISTS (
		SELECT 1 FROM public.get_my_organization_verification_history_rpc(
			'school', current_setting('organization_resubmission_fixture.school_id')::uuid
		) AS history
		WHERE history.action = 'organization_verification_resubmitted'
	),
	'the school manager can read the audit event for their resubmission'
);
RESET ROLE;

SELECT pg_catalog.set_config(
	'request.jwt.claim.sub',
	current_setting('organization_resubmission_fixture.stranger_id'),
	true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
	$sql$SELECT public.resubmit_organization_verification(
		'school', current_setting('organization_resubmission_fixture.school_id')::uuid,
		'Unauthorized School', '40312099', current_setting('organization_resubmission_fixture.region_a_id')::uuid,
		'Address', '081234567899', 'stranger@example.test', NULL
	)$sql$,
	'P0001',
	'School not found or caller is not an active manager',
	'an unrelated authenticated user cannot resubmit the school'
);
RESET ROLE;

SELECT pg_catalog.set_config(
	'request.jwt.claim.sub',
	current_setting('organization_resubmission_fixture.remote_admin_id'),
	true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
	$sql$SELECT * FROM public.get_my_organization_verification_history_rpc(
		'school', current_setting('organization_resubmission_fixture.school_id')::uuid
	)$sql$,
	'P0001',
	'Not authorized to read organization verification history',
	'an admin from another region cannot read school history'
);
RESET ROLE;

SELECT pg_catalog.set_config(
	'request.jwt.claim.sub',
	current_setting('organization_resubmission_fixture.regional_admin_id'),
	true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
	$sql$SELECT public.set_entity_verification_status(
		'school', current_setting('organization_resubmission_fixture.school_id')::uuid, 'rejected', ''
	)$sql$,
	'P0001',
	'A rejection reason is required',
	'an admin cannot reject an organization without a reason'
);
SELECT extensions.is(
	public.set_entity_verification_status(
		'school', current_setting('organization_resubmission_fixture.school_id')::uuid,
		'rejected', 'Submit the current school authorization letter'
	),
	true,
	'a same-region admin can reject with an actionable reason'
);
RESET ROLE;
SELECT extensions.ok(
	EXISTS (
		SELECT 1 FROM public.schools
		WHERE id = current_setting('organization_resubmission_fixture.school_id')::uuid
			AND verification_status = 'rejected'
			AND verification_notes = 'Submit the current school authorization letter'
	),
	'the rejection reason is stored on the school for the applicant'
);

SELECT pg_catalog.set_config(
	'request.jwt.claim.sub',
	current_setting('organization_resubmission_fixture.club_manager_id'),
	true
);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
	public.resubmit_organization_verification(
		'club', current_setting('organization_resubmission_fixture.club_id')::uuid,
		'PGTAP Corrected Club', current_setting('organization_resubmission_fixture.club_code')::text,
		current_setting('organization_resubmission_fixture.region_a_id')::uuid,
		'Corrected club address', '081234567891', 'club@example.test', NULL
	),
	true,
	'an active club manager can resubmit the rejected club'
);
RESET ROLE;
SELECT extensions.ok(
	EXISTS (
		SELECT 1 FROM public.clubs
		WHERE id = current_setting('organization_resubmission_fixture.club_id')::uuid
			AND name = 'PGTAP Corrected Club'
			AND verification_status = 'pending'
			AND is_verified = false
			AND verification_notes IS NULL
	),
	'club corrections are saved and return the same entity to pending'
);

SELECT pg_catalog.set_config(
	'request.jwt.claim.sub',
	current_setting('organization_resubmission_fixture.school_manager_id'),
	true
);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
	$sql$UPDATE public.schools
	SET verification_status = 'verified'
	WHERE id = current_setting('organization_resubmission_fixture.school_id')::uuid$sql$,
	'42501',
	NULL::text,
	'organization managers cannot set verification status directly'
);
SELECT extensions.throws_ok(
	$sql$UPDATE public.schools
	SET npsn = '40312099'
	WHERE id = current_setting('organization_resubmission_fixture.school_id')::uuid$sql$,
	'42501',
	NULL::text,
	'organization managers cannot change NPSN directly'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
