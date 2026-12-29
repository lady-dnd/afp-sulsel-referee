BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = '';

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL OR to_regclass('public.notifications') IS NULL THEN
    RAISE EXCEPTION 'Preflight failed: profiles or notifications table is missing';
  END IF;
  IF EXISTS (
    SELECT required.table_name, required.column_name
    FROM (VALUES
      ('profiles', 'id'), ('profiles', 'full_name'), ('profiles', 'email'),
      ('profiles', 'kabupaten_kota_id'), ('profiles', 'requested_role'),
      ('notifications', 'user_id'), ('notifications', 'type'), ('notifications', 'title'),
      ('notifications', 'message'), ('notifications', 'action'),
      ('notifications', 'entity_type'), ('notifications', 'entity_id')
    ) AS required(table_name, column_name)
    LEFT JOIN information_schema.columns AS actual
      ON actual.table_schema = 'public'
      AND actual.table_name = required.table_name
      AND actual.column_name = required.column_name
    WHERE actual.column_name IS NULL
  ) THEN RAISE EXCEPTION 'Preflight failed: account registration notification columns are missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'auth.users'::regclass
      AND tgname = 'on_auth_user_created'
      AND NOT tgisinternal
      AND tgenabled = 'O'
  ) THEN RAISE EXCEPTION 'Preflight failed: auth user creation trigger is missing or disabled'; END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.account_registration_contacts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^62[0-9]{9,13}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.account_registration_whatsapp_notifications (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  whatsapp_status text NOT NULL DEFAULT 'pending'
    CHECK (whatsapp_status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  whatsapp_provider text CHECK (whatsapp_provider IS NULL OR whatsapp_provider IN ('meta', 'onegate')),
  whatsapp_message_id text,
  whatsapp_error_code text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.account_registration_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_registration_whatsapp_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_registration_contacts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.account_registration_whatsapp_notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.account_registration_contacts TO service_role;
GRANT ALL ON TABLE public.account_registration_whatsapp_notifications TO service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_whatsapp_number text;
BEGIN
  v_whatsapp_number := regexp_replace(
    coalesce(NEW.raw_user_meta_data->>'whatsapp_number', ''), '[^0-9]', '', 'g'
  );
  IF left(v_whatsapp_number, 1) = '0' THEN
    v_whatsapp_number := '62' || substr(v_whatsapp_number, 2);
  ELSIF left(v_whatsapp_number, 1) = '8' THEN
    v_whatsapp_number := '62' || v_whatsapp_number;
  END IF;
  IF v_whatsapp_number !~ '^62[0-9]{9,13}$' THEN
    RAISE EXCEPTION 'Nomor WhatsApp Indonesia yang valid wajib diisi';
  END IF;

  INSERT INTO public.profiles (
    id, full_name, email, kabupaten_kota_id, requested_role,
    registration_status, is_profile_complete, is_active
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''), NEW.email),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'kabupaten_kota_id', '')::uuid,
    NEW.raw_user_meta_data->>'requested_role',
    'pending', false, true
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
      updated_at = now();

  INSERT INTO public.account_registration_contacts (user_id, whatsapp_number)
  VALUES (NEW.id, v_whatsapp_number)
  ON CONFLICT (user_id) DO UPDATE
  SET whatsapp_number = EXCLUDED.whatsapp_number, updated_at = now();

  INSERT INTO public.account_registration_whatsapp_notifications (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.notifications (user_id, type, title, message, action, entity_type, entity_id)
  VALUES (
    NEW.id,
    'registration',
    'Pendaftaran akun diterima',
    'Pendaftaran Anda sedang menunggu verifikasi admin. Kami akan menghubungi Anda melalui WhatsApp jika diperlukan.',
    'open_pending_approval',
    'registration',
    NEW.id
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;

COMMIT;