SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
SET LOCAL statement_timeout = '60s';
--> statement-breakpoint
SET LOCAL search_path = '';
--> statement-breakpoint
DO $$
BEGIN
  IF pg_catalog.to_regclass('public.events') IS NULL
    OR pg_catalog.to_regclass('public.event_applicant_contacts') IS NULL
    OR pg_catalog.to_regclass('public.event_approvals') IS NULL
    OR pg_catalog.to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_type
      WHERE typnamespace = 'public'::pg_catalog.regnamespace AND typname = 'tournament_scope'
    )
    OR NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_attribute
      WHERE attrelid = 'public.events'::regclass
        AND attname = 'category'
        AND atttypid = 'pg_catalog.text'::pg_catalog.regtype
        AND NOT attisdropped
    ) THEN
    RAISE EXCEPTION 'Preflight failed: event submission and category dependencies are missing';
  END IF;

  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('event_approvals', 'action'),
      ('event_approvals', 'notes'),
      ('event_approvals', 'approved_by'),
      ('event_approvals', 'from_status'),
      ('event_approvals', 'to_status')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: event approval columns are missing';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.submit_event_with_details_rpc(
  p_name text,
  p_start_date date,
  p_end_date date,
  p_location text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_kabupaten_kota_id uuid DEFAULT NULL,
  p_tournament_scope text DEFAULT 'LOKAL_KABUPATEN',
  p_allowed_regency_ids uuid[] DEFAULT NULL,
  p_organizer_user_id uuid DEFAULT NULL,
  p_document_path text DEFAULT NULL,
  p_applicant_name text DEFAULT NULL,
  p_applicant_organization text DEFAULT NULL,
  p_applicant_phone text DEFAULT NULL,
  p_applicant_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_event_id uuid;
  v_initial_status text := 'DIAJUKAN';
  v_effective_organizer uuid;
  v_is_prov_admin boolean;
  v_created_event public.events%ROWTYPE;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_kabupaten_kota_id IS NULL THEN
    RAISE EXCEPTION 'Wilayah event wajib dipilih';
  END IF;

  v_is_prov_admin := public.is_admin_provinsi(v_caller);

  IF v_is_prov_admin THEN
    v_initial_status := 'DISETUJUI';
    v_effective_organizer := p_organizer_user_id;
  ELSE
    v_effective_organizer := coalesce(p_organizer_user_id, v_caller);
  END IF;

  INSERT INTO public.events (
    name, date, start_date, end_date, location, category, description,
    kabupaten_kota_id, tournament_scope, allowed_regency_ids, created_by,
    organizer_user_id, document_path, status, applicant_name, applicant_organization
  ) VALUES (
    p_name, p_start_date, p_start_date, p_end_date, p_location, p_category,
    p_description, p_kabupaten_kota_id, p_tournament_scope::public.tournament_scope,
    p_allowed_regency_ids, v_caller, v_effective_organizer, p_document_path,
    v_initial_status, p_applicant_name, p_applicant_organization
  )
  RETURNING * INTO v_created_event;

  v_event_id := v_created_event.id;

  IF p_applicant_phone IS NOT NULL OR p_applicant_email IS NOT NULL THEN
    INSERT INTO public.event_applicant_contacts (
      event_id, applicant_phone, applicant_email
    ) VALUES (
      v_event_id, p_applicant_phone, p_applicant_email
    )
    ON CONFLICT (event_id) DO UPDATE SET
      applicant_phone = EXCLUDED.applicant_phone,
      applicant_email = EXCLUDED.applicant_email;
  END IF;

  INSERT INTO public.event_approvals (
    event_id, action, from_status, to_status, notes, approved_by
  ) VALUES (
    v_event_id,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN 'APPROVE' ELSE 'SUBMIT' END,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN 'DIAJUKAN' ELSE NULL END,
    v_initial_status,
    CASE WHEN v_initial_status = 'DISETUJUI'
      THEN 'Dibuat langsung oleh Admin Provinsi'
      ELSE 'Pengajuan baru menunggu verifikasi'
    END,
    CASE WHEN v_initial_status = 'DISETUJUI' THEN v_caller ELSE NULL END
  );

  RETURN pg_catalog.to_jsonb(v_created_event);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.submit_event_with_details_rpc(
  text, date, date, text, text, text, uuid, text, uuid[], uuid, text, text, text, text, text
) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.submit_event_with_details_rpc(
  text, date, date, text, text, text, uuid, text, uuid[], uuid, text, text, text, text, text
) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.prevent_event_region_date_overlap()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start date;
  v_end date;
  v_conflict record;
BEGIN
  IF NEW.deleted_at IS NOT NULL
     OR NEW.kabupaten_kota_id IS NULL
     OR NEW.status NOT IN ('DIAJUKAN', 'DISETUJUI') THEN
    RETURN NEW;
  END IF;

  v_start := COALESCE(NEW.start_date, NEW.date);
  v_end := COALESCE(NEW.end_date, NEW.start_date, NEW.date);

  IF v_start IS NULL OR v_end IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_end < v_start THEN
    RAISE EXCEPTION 'INVALID_EVENT_DATE_RANGE: Tanggal selesai tidak boleh lebih awal dari tanggal mulai.'
      USING ERRCODE = '22007';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('event_booking_' || NEW.kabupaten_kota_id::text));

  SELECT
    e.id,
    e.name,
    e.category,
    COALESCE(e.start_date, e.date) AS eff_start,
    COALESCE(e.end_date, e.start_date, e.date) AS eff_end
  INTO v_conflict
  FROM public.events AS e
  WHERE e.deleted_at IS NULL
    AND e.kabupaten_kota_id = NEW.kabupaten_kota_id
    AND e.status IN ('DIAJUKAN', 'DISETUJUI')
    AND e.id IS DISTINCT FROM NEW.id
    AND NULLIF(pg_catalog.lower(pg_catalog.btrim(e.category)), '')
      IS NOT DISTINCT FROM NULLIF(pg_catalog.lower(pg_catalog.btrim(NEW.category)), '')
    AND COALESCE(e.start_date, e.date) <= v_end
    AND COALESCE(e.end_date, e.start_date, e.date) >= v_start
  ORDER BY COALESCE(e.start_date, e.date) ASC
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'EVENT_DATE_CONFLICT: Bentrok dengan event "%" kategori "%" (% s/d %) di wilayah ini.',
      v_conflict.name,
      COALESCE(NULLIF(pg_catalog.btrim(v_conflict.category), ''), 'Tanpa kategori'),
      pg_catalog.to_char(v_conflict.eff_start, 'DD-MM-YYYY'),
      pg_catalog.to_char(v_conflict.eff_end, 'DD-MM-YYYY')
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_prevent_event_region_date_overlap ON public.events;
--> statement-breakpoint
CREATE TRIGGER trg_prevent_event_region_date_overlap
BEFORE INSERT OR UPDATE OF kabupaten_kota_id, date, start_date, end_date, category, status, deleted_at
ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.prevent_event_region_date_overlap();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.prevent_event_region_date_overlap() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.check_event_schedule_conflict_by_category(
  p_kabupaten_kota_id uuid,
  p_start_date date,
  p_end_date date,
  p_category text,
  p_exclude_event_id uuid DEFAULT NULL
)
RETURNS TABLE (
  conflict_event_id uuid,
  conflict_event_name text,
  conflict_start_date date,
  conflict_end_date date,
  conflict_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    e.id AS conflict_event_id,
    e.name AS conflict_event_name,
    COALESCE(e.start_date, e.date) AS conflict_start_date,
    COALESCE(e.end_date, e.start_date, e.date) AS conflict_end_date,
    e.status AS conflict_status
  FROM public.events AS e
  WHERE e.deleted_at IS NULL
    AND e.kabupaten_kota_id = p_kabupaten_kota_id
    AND e.status IN ('DIAJUKAN', 'DISETUJUI')
    AND (p_exclude_event_id IS NULL OR e.id <> p_exclude_event_id)
    AND NULLIF(pg_catalog.lower(pg_catalog.btrim(e.category)), '')
      IS NOT DISTINCT FROM NULLIF(pg_catalog.lower(pg_catalog.btrim(p_category)), '')
    AND COALESCE(e.start_date, e.date) <= p_end_date
    AND COALESCE(e.end_date, e.start_date, e.date) >= p_start_date
  ORDER BY COALESCE(e.start_date, e.date) ASC;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.check_event_schedule_conflict_by_category(uuid, date, date, text, uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.check_event_schedule_conflict_by_category(uuid, date, date, text, uuid) TO authenticated, service_role;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.get_booked_event_dates_by_category(
  p_kabupaten_kota_id uuid,
  p_exclude_event_id uuid DEFAULT NULL
)
RETURNS TABLE (
  event_id uuid,
  event_name text,
  start_date date,
  end_date date,
  status text,
  category text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    e.id AS event_id,
    e.name AS event_name,
    COALESCE(e.start_date, e.date) AS start_date,
    COALESCE(e.end_date, e.start_date, e.date) AS end_date,
    e.status AS status,
    e.category AS category
  FROM public.events AS e
  WHERE e.deleted_at IS NULL
    AND e.kabupaten_kota_id = p_kabupaten_kota_id
    AND e.status IN ('DIAJUKAN', 'DISETUJUI')
    AND (p_exclude_event_id IS NULL OR e.id <> p_exclude_event_id)
  ORDER BY COALESCE(e.start_date, e.date) ASC;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.get_booked_event_dates_by_category(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.get_booked_event_dates_by_category(uuid, uuid) TO anon, authenticated, service_role;
