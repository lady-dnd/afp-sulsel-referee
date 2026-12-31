BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS public.course_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text, name text NOT NULL, category text, level text,
  description text, standard_duration_minutes integer, status text NOT NULL DEFAULT 'draft',
  created_by uuid REFERENCES public.profiles(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_packages_code_unique UNIQUE (code),
  CONSTRAINT course_packages_status_check CHECK (status IN ('draft','active','inactive','archived')),
  CONSTRAINT course_packages_duration_check CHECK (standard_duration_minutes IS NULL OR standard_duration_minutes >= 0)
);
CREATE TABLE IF NOT EXISTS public.course_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), package_id uuid NOT NULL REFERENCES public.course_packages(id) ON DELETE CASCADE,
  title text NOT NULL, description text, duration_minutes integer NOT NULL DEFAULT 0, sequence_number integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_modules_duration_check CHECK (duration_minutes >= 0),
  CONSTRAINT course_modules_sequence_check CHECK (sequence_number >= 1),
  CONSTRAINT course_modules_sequence_unique UNIQUE (package_id, sequence_number)
);
CREATE TABLE IF NOT EXISTS public.course_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), package_id uuid NOT NULL REFERENCES public.course_packages(id),
  session_code text, title text NOT NULL, start_date timestamptz, end_date timestamptz, venue text, instructor_name text,
  organizer text, status text NOT NULL DEFAULT 'planned', created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_sessions_code_unique UNIQUE (session_code),
  CONSTRAINT course_sessions_status_check CHECK (status IN ('planned','ongoing','completed','cancelled','archived')),
  CONSTRAINT course_sessions_dates_check CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);
CREATE TABLE IF NOT EXISTS public.course_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.course_sessions(id) ON DELETE CASCADE,
  referee_id uuid NOT NULL REFERENCES public.profiles(id), attendance_status text NOT NULL DEFAULT 'registered',
  actual_duration_minutes integer, assessment_score numeric(5,2), completion_status text NOT NULL DEFAULT 'registered',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_participants_unique UNIQUE (session_id,referee_id),
  CONSTRAINT course_participants_attendance_check CHECK (attendance_status IN ('registered','present','absent','excused')),
  CONSTRAINT course_participants_completion_check CHECK (completion_status IN ('registered','in_progress','completed','cancelled','failed')),
  CONSTRAINT course_participants_duration_check CHECK (actual_duration_minutes IS NULL OR actual_duration_minutes >= 0),
  CONSTRAINT course_participants_score_check CHECK (assessment_score IS NULL OR (assessment_score >= 0 AND assessment_score <= 100))
);
CREATE TABLE IF NOT EXISTS public.referee_cpd_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), referee_id uuid NOT NULL REFERENCES public.profiles(id),
  participant_id uuid REFERENCES public.course_participants(id), activity_name text NOT NULL, activity_category text NOT NULL,
  activity_date date NOT NULL, venue text, organizer text, instructor_name text, duration_minutes integer NOT NULL,
  learning_description text, reflection_notes text, status text NOT NULL DEFAULT 'draft', submitted_by uuid REFERENCES public.profiles(id),
  verified_by uuid REFERENCES public.profiles(id), verified_at timestamptz, rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referee_cpd_participant_unique UNIQUE (participant_id),
  CONSTRAINT referee_cpd_category_check CHECK (activity_category IN ('LAWS_OF_GAME','TECHNICAL_TRAINING','PHYSICAL_TRAINING','WORKSHOP','SEMINAR','MATCH_ANALYSIS','MENTORING','ASSESSMENT','OTHER')),
  CONSTRAINT referee_cpd_status_check CHECK (status IN ('draft','submitted','under_review','approved','rejected','revision_required')),
  CONSTRAINT referee_cpd_duration_check CHECK (duration_minutes > 0),
  CONSTRAINT referee_cpd_verification_check CHECK ((status='approved' AND verified_by IS NOT NULL AND verified_at IS NOT NULL) OR status!='approved')
);
CREATE TABLE IF NOT EXISTS public.cpd_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cpd_record_id uuid NOT NULL REFERENCES public.referee_cpd_records(id) ON DELETE CASCADE,
  file_name text NOT NULL, storage_path text NOT NULL, file_type text, uploaded_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT cpd_evidence_path_unique UNIQUE (storage_path)
);
CREATE TABLE IF NOT EXISTS public.cpd_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), cpd_record_id uuid NOT NULL REFERENCES public.referee_cpd_records(id) ON DELETE CASCADE,
  action text NOT NULL, old_values jsonb, new_values jsonb, performed_by uuid REFERENCES public.profiles(id),
  performed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_course_sessions_status_date ON public.course_sessions(status,start_date DESC);
CREATE INDEX IF NOT EXISTS idx_course_participants_referee ON public.course_participants(referee_id);
CREATE INDEX IF NOT EXISTS idx_course_participants_session ON public.course_participants(session_id);
CREATE INDEX IF NOT EXISTS idx_referee_cpd_referee_status ON public.referee_cpd_records(referee_id,status);
CREATE INDEX IF NOT EXISTS idx_referee_cpd_activity_date ON public.referee_cpd_records(activity_date DESC);
CREATE INDEX IF NOT EXISTS idx_cpd_evidence_record ON public.cpd_evidence(cpd_record_id);
CREATE INDEX IF NOT EXISTS idx_cpd_audit_record ON public.cpd_audit_logs(cpd_record_id,performed_at DESC);

CREATE OR REPLACE FUNCTION public.cpd_is_administrator(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT p_user_id=auth.uid() AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=p_user_id AND role IN ('super_admin'::public.app_role,'admin_provinsi'::public.app_role,'admin_kab_kota'::public.app_role));
$$;
CREATE OR REPLACE FUNCTION public.cpd_referee_participant_guard(p_participant_id uuid,p_referee_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT p_participant_id IS NULL OR EXISTS (SELECT 1 FROM public.course_participants cp WHERE cp.id=p_participant_id AND cp.referee_id=p_referee_id);
$$;
CREATE OR REPLACE VIEW public.referee_cpd_summary AS
SELECT referee_id,ROUND(COALESCE(SUM(duration_minutes) FILTER (WHERE status='approved'),0)::numeric/60,2) AS total_hours,
COUNT(*) FILTER (WHERE status='approved')::integer AS total_approved_activities
FROM public.referee_cpd_records GROUP BY referee_id;
ALTER VIEW public.referee_cpd_summary SET (security_invoker=true);

ALTER TABLE public.course_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referee_cpd_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cpd_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cpd_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "CPD admins manage packages" ON public.course_packages;
CREATE POLICY "CPD admins manage packages" ON public.course_packages FOR ALL TO authenticated USING(public.cpd_is_administrator(auth.uid())) WITH CHECK(public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD admins manage modules" ON public.course_modules;
CREATE POLICY "CPD admins manage modules" ON public.course_modules FOR ALL TO authenticated USING(public.cpd_is_administrator(auth.uid())) WITH CHECK(public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD admins manage sessions" ON public.course_sessions;
CREATE POLICY "CPD admins manage sessions" ON public.course_sessions FOR ALL TO authenticated USING(public.cpd_is_administrator(auth.uid())) WITH CHECK(public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD course history own or admin" ON public.course_participants;
CREATE POLICY "CPD course history own or admin" ON public.course_participants FOR SELECT TO authenticated USING(referee_id=auth.uid() OR public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD admins manage participants" ON public.course_participants;
CREATE POLICY "CPD admins manage participants" ON public.course_participants FOR ALL TO authenticated USING(public.cpd_is_administrator(auth.uid())) WITH CHECK(public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD own records readable" ON public.referee_cpd_records;
CREATE POLICY "CPD own records readable" ON public.referee_cpd_records FOR SELECT TO authenticated USING(referee_id=auth.uid() OR public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD admins manage records" ON public.referee_cpd_records;
CREATE POLICY "CPD admins manage records" ON public.referee_cpd_records FOR ALL TO authenticated USING(public.cpd_is_administrator(auth.uid())) WITH CHECK(public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD evidence readable by owner or admin" ON public.cpd_evidence;
CREATE POLICY "CPD evidence readable by owner or admin" ON public.cpd_evidence FOR SELECT TO authenticated USING(public.cpd_is_administrator(auth.uid()) OR EXISTS(SELECT 1 FROM public.referee_cpd_records r WHERE r.id=cpd_record_id AND r.referee_id=auth.uid()));
DROP POLICY IF EXISTS "CPD admins manage evidence" ON public.cpd_evidence;
CREATE POLICY "CPD admins manage evidence" ON public.cpd_evidence FOR ALL TO authenticated USING(public.cpd_is_administrator(auth.uid())) WITH CHECK(public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD audit logs readable" ON public.cpd_audit_logs;
CREATE POLICY "CPD audit logs readable" ON public.cpd_audit_logs FOR SELECT TO authenticated USING(public.cpd_is_administrator(auth.uid()) OR EXISTS(SELECT 1 FROM public.referee_cpd_records r WHERE r.id=cpd_record_id AND r.referee_id=auth.uid()));

CREATE OR REPLACE FUNCTION public.cpd_audit_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    INSERT INTO public.cpd_audit_logs(cpd_record_id,action,old_values,new_values,performed_by) VALUES(NEW.id,'CREATE',NULL,to_jsonb(NEW),auth.uid());
  ELSE
    IF OLD.status='approved' AND (NEW.referee_id IS DISTINCT FROM OLD.referee_id OR NEW.participant_id IS DISTINCT FROM OLD.participant_id OR NEW.activity_name IS DISTINCT FROM OLD.activity_name OR NEW.activity_category IS DISTINCT FROM OLD.activity_category OR NEW.activity_date IS DISTINCT FROM OLD.activity_date OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes) THEN
      RAISE EXCEPTION 'Rekaman CPD yang sudah disetujui tidak boleh diubah tanpa koreksi terverifikasi';
    END IF;
    INSERT INTO public.cpd_audit_logs(cpd_record_id,action,old_values,new_values,performed_by) VALUES(NEW.id,'UPDATE',to_jsonb(OLD),to_jsonb(NEW),auth.uid());
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS cpd_record_audit_trigger ON public.referee_cpd_records;
CREATE TRIGGER cpd_record_audit_trigger AFTER INSERT OR UPDATE ON public.referee_cpd_records FOR EACH ROW EXECUTE FUNCTION public.cpd_audit_guard();

REVOKE ALL ON public.course_packages,public.course_modules,public.course_sessions,public.course_participants,public.referee_cpd_records,public.cpd_evidence,public.cpd_audit_logs FROM anon;
GRANT SELECT ON public.course_packages,public.course_modules,public.course_sessions TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.course_participants TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.referee_cpd_records TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.cpd_evidence TO authenticated;
GRANT SELECT ON public.cpd_audit_logs TO authenticated;

CREATE OR REPLACE FUNCTION public.cpd_create_package(p_code text,p_name text,p_category text,p_level text,p_description text,p_duration integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF btrim(coalesce(p_name,''))='' THEN RAISE EXCEPTION 'Nama paket wajib diisi'; END IF;
  INSERT INTO public.course_packages(code,name,category,level,description,standard_duration_minutes,status,created_by)
  VALUES(nullif(btrim(coalesce(p_code,'')),''),btrim(p_name),nullif(btrim(coalesce(p_category,'')),''),nullif(btrim(coalesce(p_level,'')),''),nullif(btrim(coalesce(p_description,'')),''),p_duration,'draft',v_actor) RETURNING id INTO v_id;
  RETURN jsonb_build_object('success',true,'id',v_id);
END; $$;
CREATE OR REPLACE FUNCTION public.cpd_create_session(p_package_id uuid,p_session_code text,p_title text,p_start timestamptz,p_end timestamptz,p_venue text,p_instructor text,p_organizer text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_end IS NOT NULL AND p_start IS NOT NULL AND p_end<p_start THEN RAISE EXCEPTION 'Tanggal selesai tidak boleh sebelum tanggal mulai'; END IF;
  INSERT INTO public.course_sessions(package_id,session_code,title,start_date,end_date,venue,instructor_name,organizer,status,created_by)
  VALUES(p_package_id,nullif(btrim(coalesce(p_session_code,'')),''),btrim(p_title),p_start,p_end,nullif(btrim(coalesce(p_venue,'')),''),nullif(btrim(coalesce(p_instructor,'')),''),nullif(btrim(coalesce(p_organizer,'')),''),'planned',v_actor) RETURNING id INTO v_id;
  RETURN jsonb_build_object('success',true,'id',v_id);
END; $$;
CREATE OR REPLACE FUNCTION public.cpd_upsert_participant(p_session_id uuid,p_referee_id uuid,p_attendance text,p_duration integer,p_score numeric,p_completion text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  INSERT INTO public.course_participants(session_id,referee_id,attendance_status,actual_duration_minutes,assessment_score,completion_status)
  VALUES(p_session_id,p_referee_id,p_attendance,p_duration,p_score,p_completion)
  ON CONFLICT(session_id,referee_id) DO UPDATE SET attendance_status=EXCLUDED.attendance_status,actual_duration_minutes=EXCLUDED.actual_duration_minutes,assessment_score=EXCLUDED.assessment_score,completion_status=EXCLUDED.completion_status RETURNING id INTO v_id;
  RETURN jsonb_build_object('success',true,'id',v_id);
END; $$;
CREATE OR REPLACE FUNCTION public.cpd_create_record(p_referee_id uuid,p_participant_id uuid,p_name text,p_category text,p_date date,p_venue text,p_organizer text,p_instructor text,p_duration integer,p_learning text,p_reflection text,p_status text DEFAULT 'draft')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.cpd_referee_participant_guard(p_participant_id,p_referee_id) THEN RAISE EXCEPTION 'Peserta tidak sesuai wasit'; END IF;
  INSERT INTO public.referee_cpd_records(referee_id,participant_id,activity_name,activity_category,activity_date,venue,organizer,instructor_name,duration_minutes,learning_description,reflection_notes,status,submitted_by)
  VALUES(p_referee_id,p_participant_id,btrim(p_name),p_category,p_date,nullif(btrim(coalesce(p_venue,'')),''),nullif(btrim(coalesce(p_organizer,'')),''),nullif(btrim(coalesce(p_instructor,'')),''),p_duration,nullif(btrim(coalesce(p_learning,'')),''),nullif(btrim(coalesce(p_reflection,'')),''),p_status,v_actor) RETURNING id INTO v_id;
  RETURN jsonb_build_object('success',true,'id',v_id);
END; $$;
CREATE OR REPLACE FUNCTION public.cpd_verify_record(p_record_id uuid,p_action text,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_actor uuid:=auth.uid(); v_status text;
BEGIN
  IF NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_action IN ('approve','approved') THEN v_status:='approved';
  ELSIF p_action IN ('reject','rejected') THEN IF btrim(coalesce(p_reason,''))='' THEN RAISE EXCEPTION 'Alasan penolakan wajib diisi'; END IF; v_status:='rejected';
  ELSIF p_action IN ('revision','revision_required') THEN IF btrim(coalesce(p_reason,''))='' THEN RAISE EXCEPTION 'Catatan revisi wajib diisi'; END IF; v_status:='revision_required';
  ELSE RAISE EXCEPTION 'Aksi verifikasi tidak valid'; END IF;
  UPDATE public.referee_cpd_records SET status=v_status,verified_by=CASE WHEN v_status='approved' THEN v_actor ELSE NULL END,verified_at=CASE WHEN v_status='approved' THEN now() ELSE NULL END,rejection_reason=CASE WHEN v_status='approved' THEN NULL ELSE btrim(p_reason) END,updated_at=now()
  WHERE id=p_record_id AND status NOT IN ('approved','rejected');
  IF NOT FOUND THEN RAISE EXCEPTION 'Rekaman tidak dapat diverifikasi pada status saat ini'; END IF;
  RETURN jsonb_build_object('success',true,'status',v_status);
END; $$;
CREATE OR REPLACE FUNCTION public.cpd_add_evidence(p_record_id uuid,p_file_name text,p_storage_path text,p_file_type text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_actor uuid:=auth.uid();
BEGIN
  IF NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  INSERT INTO public.cpd_evidence(cpd_record_id,file_name,storage_path,file_type,uploaded_by) VALUES(p_record_id,btrim(p_file_name),btrim(p_storage_path),nullif(btrim(coalesce(p_file_type,'')),''),v_actor) RETURNING id INTO v_id;
  RETURN jsonb_build_object('success',true,'id',v_id);
END; $$;
CREATE OR REPLACE FUNCTION public.cpd_dashboard()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_actor uuid:=auth.uid(); v jsonb;
BEGIN
  IF NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT jsonb_build_object('packages',(SELECT count(*) FROM public.course_packages),'active_sessions',(SELECT count(*) FROM public.course_sessions WHERE status IN ('planned','ongoing')),'participants',(SELECT count(*) FROM public.course_participants),'pending_verification',(SELECT count(*) FROM public.referee_cpd_records WHERE status IN ('submitted','under_review')),'approved_activities',(SELECT count(*) FROM public.referee_cpd_records WHERE status='approved'),'approved_hours',(SELECT ROUND(COALESCE(SUM(duration_minutes),0)::numeric/60,2) FROM public.referee_cpd_records WHERE status='approved')) INTO v;
  RETURN v;
END; $$;
CREATE OR REPLACE FUNCTION public.cpd_referee_history(p_referee_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_actor uuid:=auth.uid(); v_referee uuid; v_result jsonb;
BEGIN
  v_referee:=coalesce(p_referee_id,v_actor);
  IF v_referee<>v_actor AND NOT public.cpd_is_administrator(v_actor) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT jsonb_build_object('summary',(SELECT row_to_json(s) FROM public.referee_cpd_summary s WHERE s.referee_id=v_referee),'records',(SELECT coalesce(jsonb_agg(row_to_json(r) ORDER BY r.activity_date DESC,r.created_at DESC),'[]'::jsonb) FROM (SELECT r.*,p.full_name AS referee_name FROM public.referee_cpd_records r JOIN public.profiles p ON p.id=r.referee_id WHERE r.referee_id=v_referee) r),'participants',(SELECT coalesce(jsonb_agg(row_to_json(p) ORDER BY s.start_date DESC),'[]'::jsonb) FROM public.course_participants cp JOIN public.course_sessions s ON s.id=cp.session_id JOIN public.course_packages pkg ON pkg.id=s.package_id JOIN public.profiles pr ON pr.id=cp.referee_id WHERE cp.referee_id=v_referee)) INTO v_result;
  RETURN v_result;
END; $$;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('cpd-evidence','cpd-evidence',false,10485760,ARRAY['application/pdf','image/jpeg','image/png','image/webp']) ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "CPD evidence admins upload" ON storage.objects;
CREATE POLICY "CPD evidence admins upload" ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='cpd-evidence' AND public.cpd_is_administrator(auth.uid()));
DROP POLICY IF EXISTS "CPD evidence read owner or admin" ON storage.objects;
CREATE POLICY "CPD evidence read owner or admin" ON storage.objects FOR SELECT TO authenticated USING(bucket_id='cpd-evidence' AND (public.cpd_is_administrator(auth.uid()) OR EXISTS(SELECT 1 FROM public.cpd_evidence e JOIN public.referee_cpd_records r ON r.id=e.cpd_record_id WHERE e.storage_path=name AND r.referee_id=auth.uid())));
DROP POLICY IF EXISTS "CPD evidence admins delete" ON storage.objects;
CREATE POLICY "CPD evidence admins delete" ON storage.objects FOR DELETE TO authenticated USING(bucket_id='cpd-evidence' AND public.cpd_is_administrator(auth.uid()));

REVOKE ALL ON FUNCTION public.cpd_create_package(text,text,text,text,text,integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_is_administrator(uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_referee_participant_guard(uuid,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.cpd_audit_guard() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.cpd_create_session(uuid,text,text,timestamptz,timestamptz,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_upsert_participant(uuid,uuid,text,integer,numeric,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_create_record(uuid,uuid,text,text,date,text,text,text,integer,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_verify_record(uuid,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_add_evidence(uuid,text,text,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_dashboard() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.cpd_referee_history(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cpd_create_package(text,text,text,text,text,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_is_administrator(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_create_session(uuid,text,text,timestamptz,timestamptz,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_upsert_participant(uuid,uuid,text,integer,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_create_record(uuid,uuid,text,text,date,text,text,text,integer,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_verify_record(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_add_evidence(uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_dashboard() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cpd_referee_history(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;;
