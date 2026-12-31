BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'pelatih';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'pemantau';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'pemain';

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.tournament_official_directory
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS players_user_id_unique_idx
  ON public.players (user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tournament_official_directory_user_id_unique_idx
  ON public.tournament_official_directory (user_id) WHERE user_id IS NOT NULL;

COMMIT;