BEGIN;

ALTER TABLE public.learning_progress
  ADD COLUMN IF NOT EXISTS last_position_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_duration_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS watch_percentage numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.learning_progress
  DROP CONSTRAINT IF EXISTS learning_progress_watch_percentage_range;

ALTER TABLE public.learning_progress
  ADD CONSTRAINT learning_progress_watch_percentage_range
  CHECK (watch_percentage >= 0 AND watch_percentage <= 100);

COMMIT;
