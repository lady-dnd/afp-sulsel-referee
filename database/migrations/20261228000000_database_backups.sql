BEGIN;

CREATE TABLE IF NOT EXISTS public.database_backup_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false,
  format text NOT NULL DEFAULT 'json' CHECK (format IN ('json', 'csv')),
  retention_count integer NOT NULL DEFAULT 30 CHECK (retention_count BETWEEN 1 AND 365),
  retention_days integer NOT NULL DEFAULT 90 CHECK (retention_days BETWEEN 1 AND 3650),
  google_drive_enabled boolean NOT NULL DEFAULT false,
  google_drive_folder_id text,
  schedule_reference text,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.database_backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type text NOT NULL CHECK (backup_type IN ('manual', 'automatic')),
  format text NOT NULL CHECK (format IN ('json', 'csv')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'deleted')),
  file_name text,
  storage_path text,
  file_size_bytes bigint CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  table_count integer NOT NULL DEFAULT 0 CHECK (table_count >= 0),
  row_count bigint NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  checksum_sha256 text,
  google_drive_file_id text,
  google_drive_file_url text,
  error_code text,
  error_message text,
  retention_expires_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS database_backup_runs_status_created_idx
  ON public.database_backup_runs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS database_backup_runs_retention_idx
  ON public.database_backup_runs(retention_expires_at)
  WHERE retention_expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS database_backup_runs_actor_idx
  ON public.database_backup_runs(actor_id, created_at DESC);

ALTER TABLE public.database_backup_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.database_backup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.database_backup_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.database_backup_runs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.database_backup_settings FROM anon, authenticated;
REVOKE ALL ON TABLE public.database_backup_runs FROM anon, authenticated;
GRANT ALL ON TABLE public.database_backup_settings TO service_role;
GRANT ALL ON TABLE public.database_backup_runs TO service_role;

DROP POLICY IF EXISTS "Admin province can manage backup settings" ON public.database_backup_settings;
CREATE POLICY "Admin province can manage backup settings"
ON public.database_backup_settings
FOR ALL
TO authenticated
USING (public.is_admin_provinsi(auth.uid()))
WITH CHECK (public.is_admin_provinsi(auth.uid()));

DROP POLICY IF EXISTS "Admin province can manage backup runs" ON public.database_backup_runs;
CREATE POLICY "Admin province can manage backup runs"
ON public.database_backup_runs
FOR ALL
TO authenticated
USING (public.is_admin_provinsi(auth.uid()))
WITH CHECK (public.is_admin_provinsi(auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.database_backup_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.database_backup_runs TO authenticated;

INSERT INTO public.database_backup_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'database-backups',
  'database-backups',
  false,
  104857600,
  ARRAY['application/json', 'text/csv', 'application/gzip']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 104857600,
  allowed_mime_types = ARRAY['application/json', 'text/csv', 'application/gzip'];

DROP POLICY IF EXISTS "Admin province can view backup objects" ON storage.objects;
CREATE POLICY "Admin province can view backup objects"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'database-backups'
  AND public.is_admin_provinsi(auth.uid())
);

DROP POLICY IF EXISTS "Admin province can upload backup objects" ON storage.objects;
CREATE POLICY "Admin province can upload backup objects"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'database-backups'
  AND public.is_admin_provinsi(auth.uid())
);

DROP POLICY IF EXISTS "Admin province can update backup objects" ON storage.objects;
CREATE POLICY "Admin province can update backup objects"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'database-backups'
  AND public.is_admin_provinsi(auth.uid())
)
WITH CHECK (
  bucket_id = 'database-backups'
  AND public.is_admin_provinsi(auth.uid())
);

DROP POLICY IF EXISTS "Admin province can delete backup objects" ON storage.objects;
CREATE POLICY "Admin province can delete backup objects"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'database-backups'
  AND public.is_admin_provinsi(auth.uid())
);

COMMIT;
