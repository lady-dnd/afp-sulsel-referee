-- DRAFT OFFLINE: managed-schema changes must be applied through Lovable.
-- PostgreSQL 15+; additive fields, scoped policies, and a private proof bucket.
-- Preflight the production schema and storage policies on staging before approval.
-- Backup/restore staging, review, role-matrix tests, and rollback plan are required.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
    OR to_regclass('public.honors') IS NULL
    OR to_regclass('public.events') IS NULL
    OR to_regclass('public.user_roles') IS NULL
    OR to_regclass('public.audit_logs') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected AFP profile, honor, event, or role table is missing';
  END IF;

  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
    OR to_regprocedure('public.has_role(uuid,public.app_role)') IS NULL
    OR to_regprocedure('public.get_user_kabupaten_kota(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: expected regional authorization helpers are missing';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'honors'
      AND column_name = 'status' AND data_type <> 'text'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: public.honors.status is not text';
  END IF;

  IF EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'honor-proofs'
      AND (
        public IS TRUE
        OR file_size_limit IS DISTINCT FROM 10485760
        OR allowed_mime_types IS DISTINCT FROM ARRAY['application/pdf', 'image/jpeg', 'image/png']::text[]
      )
  ) THEN
    RAISE EXCEPTION 'Preflight failed: honor-proofs bucket exists with incompatible privacy or upload limits';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name IN ('bank_name', 'bank_account_number', 'bank_account_holder')
      AND data_type <> 'text'
  ) OR EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'honors'
      AND column_name IN ('transfer_reference', 'payment_reference', 'transfer_proof_url', 'disbursement_notes', 'verification_notes')
      AND data_type <> 'text'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: an existing honor/account field has an incompatible type';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles'
      AND column_name IN ('bank_name', 'bank_account_number', 'bank_account_holder')
      AND is_nullable <> 'YES'
  ) OR EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'honors'
      AND (
        (column_name = 'transfer_date' AND data_type <> 'date')
        OR (column_name = 'disbursed_at' AND data_type <> 'timestamp with time zone')
        OR (column_name = 'disbursed_by' AND udt_name <> 'uuid')
      )
  ) THEN
    RAISE EXCEPTION 'Preflight failed: an existing nullable/account or transfer field is incompatible';
  END IF;
END;
$$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_account_number text,
  ADD COLUMN IF NOT EXISTS bank_account_holder text;

ALTER TABLE public.honors
  ADD COLUMN IF NOT EXISTS transfer_reference text,
  ADD COLUMN IF NOT EXISTS payment_reference text,
  ADD COLUMN IF NOT EXISTS transfer_proof_url text,
  ADD COLUMN IF NOT EXISTS transfer_date date,
  ADD COLUMN IF NOT EXISTS disbursement_notes text,
  ADD COLUMN IF NOT EXISTS verification_notes text,
  ADD COLUMN IF NOT EXISTS disbursed_at timestamptz,
  ADD COLUMN IF NOT EXISTS disbursed_by uuid;

COMMENT ON COLUMN public.honors.transfer_proof_url IS
  'Relative object path in the private honor-proofs bucket; not a public URL.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.honors'::regclass AND conname = 'honors_disbursed_by_fkey'
  ) THEN
    ALTER TABLE public.honors
      ADD CONSTRAINT honors_disbursed_by_fkey
      FOREIGN KEY (disbursed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END;
$$;

REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated;
GRANT SELECT (
  id, full_name, birth_date, occupation, kabupaten_kota_id, afk_origin,
  license_level, license_expiry, profile_photo_url, license_photo_url,
  ktp_photo_url, is_active, is_profile_complete, registration_status,
  requested_role, rejected_reason, approved_at, approved_by, deleted_at,
  created_at, updated_at, email
) ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE (bank_name, bank_account_number, bank_account_holder)
  ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.protect_profile_bank_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  normalized_holder text;
  normalized_profile_name text;
BEGIN
  IF NEW.bank_name IS DISTINCT FROM OLD.bank_name
    OR NEW.bank_account_number IS DISTINCT FROM OLD.bank_account_number
    OR NEW.bank_account_holder IS DISTINCT FROM OLD.bank_account_holder THEN
    IF auth.uid() IS DISTINCT FROM OLD.id
      OR NOT public.has_role((SELECT auth.uid()), 'wasit'::public.app_role) THEN
      RAISE EXCEPTION 'Only the referee may update their own bank account details';
    END IF;

    IF NULLIF(pg_catalog.btrim(NEW.bank_name), '') IS NULL
      OR NEW.bank_account_number !~ '^\d{6,20}$'
      OR NULLIF(pg_catalog.btrim(NEW.bank_account_holder), '') IS NULL THEN
      RAISE EXCEPTION 'Bank account details are incomplete or invalid';
    END IF;

    normalized_holder := pg_catalog.lower(
      pg_catalog.regexp_replace(pg_catalog.btrim(NEW.bank_account_holder), '\s+', ' ', 'g')
    );
    normalized_profile_name := pg_catalog.lower(
      pg_catalog.regexp_replace(pg_catalog.btrim(NEW.full_name), '\s+', ' ', 'g')
    );
    IF normalized_holder IS DISTINCT FROM normalized_profile_name THEN
      RAISE EXCEPTION 'Bank account holder must match the referee profile name';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_bank_fields_trigger ON public.profiles;
CREATE TRIGGER protect_profile_bank_fields_trigger
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_bank_fields();
REVOKE ALL ON FUNCTION public.protect_profile_bank_fields() FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.validate_honor_status_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  caller_id uuid := (SELECT auth.uid());
  caller_role text := pg_catalog.current_setting('request.jwt.claim.role', true);
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS NULL OR NEW.status NOT IN ('draft', 'submitted') THEN
      RAISE EXCEPTION 'Invalid initial honor status: %', NEW.status;
    END IF;
  ELSE
    IF OLD.status = 'disbursed'
      AND (NEW.disbursed_at IS DISTINCT FROM OLD.disbursed_at
        OR NEW.disbursed_by IS DISTINCT FROM OLD.disbursed_by
        OR NEW.transfer_proof_url IS DISTINCT FROM OLD.transfer_proof_url
        OR NEW.transfer_reference IS DISTINCT FROM OLD.transfer_reference
        OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
        OR NEW.transfer_date IS DISTINCT FROM OLD.transfer_date
        OR NEW.disbursement_notes IS DISTINCT FROM OLD.disbursement_notes) THEN
      RAISE EXCEPTION 'Disbursement details are immutable';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
      (OLD.status = 'draft' AND NEW.status = 'submitted')
      OR (OLD.status = 'submitted' AND NEW.status IN ('verified', 'rejected'))
      OR (OLD.status = 'verified' AND NEW.status = 'disbursed')
    ) THEN
      RAISE EXCEPTION 'Invalid honor status transition: % -> %', OLD.status, NEW.status;
    END IF;

    IF OLD.status = 'submitted' AND NEW.status IN ('verified', 'rejected') THEN
      IF caller_id IS NOT NULL THEN
        IF NEW.verified_by IS DISTINCT FROM caller_id THEN
          RAISE EXCEPTION 'Verification actor must match the authenticated admin';
        END IF;
        IF NOT (
          public.is_admin_provinsi(caller_id)
          OR (
            public.has_role(caller_id, 'admin_kab_kota'::public.app_role)
            AND EXISTS (
              SELECT 1 FROM public.events event_row
              WHERE event_row.id = NEW.event_id
                AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota(caller_id)
            )
          )
        ) THEN
          RAISE EXCEPTION 'Only an authorized regional admin may verify or reject this honor';
        END IF;
        NEW.verified_at := pg_catalog.now();
      ELSIF caller_role IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Honor verification requires an authenticated admin or trusted server task';
      END IF;
    END IF;

    IF OLD.status = 'verified' AND NEW.status = 'disbursed' THEN
      IF caller_id IS NOT NULL THEN
        IF NEW.disbursed_by IS DISTINCT FROM caller_id THEN
          RAISE EXCEPTION 'Disbursement actor must match the authenticated admin';
        END IF;
        IF NOT (
          public.is_admin_provinsi(caller_id)
          OR (
            public.has_role(caller_id, 'admin_kab_kota'::public.app_role)
            AND EXISTS (
              SELECT 1 FROM public.events event_row
              WHERE event_row.id = NEW.event_id
                AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota(caller_id)
            )
          )
        ) THEN
          RAISE EXCEPTION 'Only an authorized regional admin may disburse this honor';
        END IF;
      ELSIF caller_role IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Honor disbursement requires an authenticated admin or trusted server task';
      END IF;
      NEW.disbursed_at := pg_catalog.now();
      NEW.payment_reference := NEW.transfer_reference;
    END IF;
  END IF;

  IF NEW.status = 'disbursed'
    AND (NEW.disbursed_at IS NULL OR NEW.disbursed_by IS NULL
      OR NEW.transfer_date IS NULL
      OR NULLIF(pg_catalog.btrim(NEW.transfer_reference), '') IS NULL
      OR NULLIF(pg_catalog.btrim(NEW.disbursement_notes), '') IS NULL) THEN
    RAISE EXCEPTION 'Disbursed honors require timestamp, actor, date, reference, and admin notes';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_honor_status_transition_trigger ON public.honors;
CREATE TRIGGER validate_honor_status_transition_trigger
BEFORE INSERT OR UPDATE OF status, disbursed_at, disbursed_by, transfer_proof_url,
  transfer_reference, transfer_date, disbursement_notes
ON public.honors
FOR EACH ROW EXECUTE FUNCTION public.validate_honor_status_transition();
REVOKE ALL ON FUNCTION public.validate_honor_status_transition() FROM PUBLIC, anon;

DROP POLICY IF EXISTS "Admins can view all honors" ON public.honors;
CREATE POLICY "Admins can view honors in authorized regions"
ON public.honors FOR SELECT TO authenticated
USING (
  deleted_at IS NULL
  AND (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.events event_row
        WHERE event_row.id = honors.event_id
          AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
      )
    )
  )
);

DROP POLICY IF EXISTS "Admins can update all honors" ON public.honors;
CREATE POLICY "Admins can update honors in authorized regions"
ON public.honors FOR UPDATE TO authenticated
USING (
  deleted_at IS NULL
  AND (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.events event_row
        WHERE event_row.id = honors.event_id
          AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
      )
    )
  )
)
WITH CHECK (
  deleted_at IS NULL
  AND (
    public.is_admin_provinsi((SELECT auth.uid()))
    OR (
      public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.events event_row
        WHERE event_row.id = honors.event_id
          AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
      )
    )
  )
);

CREATE TABLE public.honor_status_notification_outbox (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  honor_id uuid NOT NULL REFERENCES public.honors(id) ON DELETE CASCADE,
  honor_status text NOT NULL CHECK (honor_status IN ('verified', 'rejected', 'disbursed')),
  channel text NOT NULL CHECK (channel IN ('in_app', 'whatsapp')),
  delivery_status text NOT NULL DEFAULT 'pending'
    CHECK (delivery_status IN ('pending', 'processing', 'sent', 'failed', 'skipped')),
  claim_id uuid,
  claimed_at timestamptz,
  expires_at timestamptz,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  error_code text,
  provider_message_id text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT honor_status_notification_outbox_unique UNIQUE (honor_id, honor_status, channel),
  CONSTRAINT honor_status_notification_outbox_claim_pair CHECK (
    (claim_id IS NULL AND claimed_at IS NULL AND expires_at IS NULL)
    OR (claim_id IS NOT NULL AND claimed_at IS NOT NULL AND expires_at IS NOT NULL)
  )
);

CREATE INDEX honor_status_notification_outbox_ready_idx
  ON public.honor_status_notification_outbox (delivery_status, expires_at, created_at);
ALTER TABLE public.honor_status_notification_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.honor_status_notification_outbox FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.honor_status_notification_outbox TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_honor_status_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('verified', 'rejected', 'disbursed') THEN
    INSERT INTO public.honor_status_notification_outbox (honor_id, honor_status, channel)
    VALUES (NEW.id, NEW.status, 'in_app')
    ON CONFLICT (honor_id, honor_status, channel) DO NOTHING;

    IF NEW.status IN ('verified', 'disbursed') THEN
      INSERT INTO public.honor_status_notification_outbox (honor_id, honor_status, channel)
      VALUES (NEW.id, NEW.status, 'whatsapp')
      ON CONFLICT (honor_id, honor_status, channel) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enqueue_honor_status_notifications_trigger ON public.honors;
CREATE TRIGGER enqueue_honor_status_notifications_trigger
AFTER UPDATE OF status ON public.honors
FOR EACH ROW EXECUTE FUNCTION public.enqueue_honor_status_notifications();
REVOKE ALL ON FUNCTION public.enqueue_honor_status_notifications() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_honor_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status IN ('verified', 'rejected', 'disbursed') THEN
    actor_id := CASE
      WHEN NEW.status = 'disbursed' THEN NEW.disbursed_by
      ELSE NEW.verified_by
    END;
    INSERT INTO public.audit_logs (action, entity_type, entity_id, actor_id, old_data, new_data, metadata)
    VALUES (
      pg_catalog.upper('HONOR_' || NEW.status),
      'honor',
      NEW.id,
      actor_id,
      pg_catalog.jsonb_build_object('status', OLD.status),
      pg_catalog.jsonb_build_object('status', NEW.status),
      pg_catalog.jsonb_build_object('event_id', NEW.event_id)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS log_honor_status_change_trigger ON public.honors;
CREATE TRIGGER log_honor_status_change_trigger
AFTER UPDATE OF status ON public.honors
FOR EACH ROW EXECUTE FUNCTION public.log_honor_status_change();
REVOKE ALL ON FUNCTION public.log_honor_status_change() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('honor-proofs', 'honor-proofs', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
  ON CONFLICT (id) DO NOTHING;
END;
$$;

DROP POLICY IF EXISTS "Honor admins can upload transfer proofs" ON storage.objects;
CREATE POLICY "Honor admins can upload transfer proofs"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'honor-proofs'
  AND EXISTS (
    SELECT 1 FROM public.honors honor_row
    WHERE honor_row.id::text = (storage.foldername(name))[1]
      AND honor_row.status = 'verified'
      AND (
        public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND EXISTS (
            SELECT 1 FROM public.events event_row
            WHERE event_row.id = honor_row.event_id
              AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
      )
  )
);

DROP POLICY IF EXISTS "Honor owners and admins can read transfer proofs" ON storage.objects;
CREATE POLICY "Honor owners and admins can read transfer proofs"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'honor-proofs'
  AND EXISTS (
    SELECT 1 FROM public.honors honor_row
    WHERE honor_row.id::text = (storage.foldername(name))[1]
      AND (
        honor_row.referee_id = (SELECT auth.uid())
        OR public.is_admin_provinsi((SELECT auth.uid()))
        OR (
          public.has_role((SELECT auth.uid()), 'admin_kab_kota'::public.app_role)
          AND EXISTS (
            SELECT 1 FROM public.events event_row
            WHERE event_row.id = honor_row.event_id
              AND event_row.kabupaten_kota_id = public.get_user_kabupaten_kota((SELECT auth.uid()))
          )
        )
      )
  )
);

COMMIT;