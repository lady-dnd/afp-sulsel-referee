BEGIN;

-- This script is intentionally not executed by the application or migration pipeline.
-- Review and obtain explicit approval before applying it to an external database.

UPDATE public.app_banners
SET status = 'archived', updated_at = now()
WHERE title = 'WH APPAREL'
  AND id NOT IN (
    SELECT id
    FROM public.app_banners
    WHERE title = 'WH APPAREL'
    ORDER BY created_at ASC
    LIMIT 1
  );

UPDATE public.app_banners
SET category = 'sponsorship', is_sponsor = true,
    sponsor_label = CASE
      WHEN title = 'WH APPAREL' THEN 'WH APPAREL'
      WHEN title = 'H2 PROJECT' THEN 'H2 PROJECT'
      WHEN title = 'PENGINAPAN TITIS' THEN 'PENGINAPAN TITIS'
      ELSE sponsor_label
    END,
    updated_at = now()
WHERE title IN ('WH APPAREL', 'H2 PROJECT', 'PENGINAPAN TITIS');

UPDATE public.app_banners
SET is_popup = false, updated_at = now()
WHERE category IN ('general', 'flyer_turnamen')
  OR title IN ('WH APPAREL', 'H2 PROJECT', 'PENGINAPAN TITIS');

UPDATE public.app_banners
SET status = 'ended', updated_at = now()
WHERE title = 'Selamat dan Sukses atas Kenaikan Pangkat'
  AND end_at IS NOT NULL
  AND end_at < now();

COMMIT;
