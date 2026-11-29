-- DRAFT OFFLINE: rekonsiliasi database eksternal, bukan migrasi Lovable Cloud.
-- Kontrak sumber: drizzle/migrations/0003_apply_post_baseline_source_migrations.sql.
-- Nomor 0011 adalah label lokal, BUKAN bukti migrasi sudah diterapkan.
-- Uji pada staging hasil restore terlebih dahulu. Tidak membuat/mengubah data konfigurasi.
-- Jalankan dengan psql -X --set=ON_ERROR_STOP=1 --file=<file ini>.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Gagal sebelum perubahan bila dependensi atau struktur eksisting tidak cocok.
DO $preflight$
BEGIN
  IF to_regprocedure('public.is_admin_provinsi(uuid)') IS NULL
     OR to_regprocedure('public.set_updated_at()') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'Dependensi role/updated_at/auth belum cocok; hentikan rekonsiliasi.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    RAISE EXCEPTION 'Role database yang diperlukan belum tersedia.';
  END IF;
  IF to_regclass('public.private_whatsapp_settings') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM (VALUES
        ('id', 'uuid', 'NO'),
        ('provider', 'text', 'NO'),
        ('api_base_url', 'text', 'YES'),
        ('api_key_ciphertext', 'text', 'YES'),
        ('sender_number', 'text', 'YES'),
        ('enabled', 'bool', 'NO'),
        ('created_at', 'timestamptz', 'NO'),
        ('updated_at', 'timestamptz', 'NO')
      ) AS expected(column_name, udt_name, is_nullable)
      LEFT JOIN information_schema.columns actual
        ON actual.table_schema = 'public'
       AND actual.table_name = 'private_whatsapp_settings'
       AND actual.column_name = expected.column_name
      WHERE actual.column_name IS NULL
         OR actual.udt_name <> expected.udt_name
         OR actual.is_nullable <> expected.is_nullable
    ) THEN
      RAISE EXCEPTION 'Struktur private_whatsapp_settings berbeda; audit manual diperlukan, tidak diubah otomatis.';
    END IF;
    -- Jangan diam-diam memperluas akses melalui kebijakan tambahan production.
    IF EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'private_whatsapp_settings'
        AND policyname <> 'Admin Provinsi can manage WhatsApp secret'
    ) THEN
      RAISE EXCEPTION 'Ada kebijakan tambahan pada private_whatsapp_settings; review manual diperlukan.';
    END IF;
  END IF;
END;
$preflight$;

CREATE TABLE IF NOT EXISTS public.private_whatsapp_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'meta',
  api_base_url text,
  api_key_ciphertext text,
  sender_number text,
  enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public.private_whatsapp_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.private_whatsapp_settings TO authenticated;
GRANT ALL ON TABLE public.private_whatsapp_settings TO service_role;
ALTER TABLE public.private_whatsapp_settings ENABLE ROW LEVEL SECURITY;

-- Selaras dengan kontrak historis aplikasi; hanya Admin Provinsi.
DROP POLICY IF EXISTS "Admin Provinsi can manage WhatsApp secret" ON public.private_whatsapp_settings;
CREATE POLICY "Admin Provinsi can manage WhatsApp secret"
  ON public.private_whatsapp_settings FOR ALL TO authenticated
  USING (public.is_admin_provinsi(auth.uid()))
  WITH CHECK (public.is_admin_provinsi(auth.uid()));

DROP TRIGGER IF EXISTS private_whatsapp_settings_updated_at ON public.private_whatsapp_settings;
CREATE TRIGGER private_whatsapp_settings_updated_at
  BEFORE UPDATE ON public.private_whatsapp_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- security_invoker memerlukan PostgreSQL 15+; RLS tabel sumber tetap berlaku.
-- api_key_ciphertext tidak masuk proyeksi view.
CREATE OR REPLACE VIEW public.public_whatsapp_settings
WITH (security_invoker = true) AS
SELECT id, provider, api_base_url, sender_number, enabled, created_at, updated_at
FROM public.private_whatsapp_settings;

REVOKE ALL ON public.public_whatsapp_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_whatsapp_settings TO authenticated, service_role;

COMMIT;