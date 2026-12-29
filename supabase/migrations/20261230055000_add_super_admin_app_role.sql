-- Additive repair for production drift: restore the baseline super_admin app role.
-- This migration must run before 20261230060000_add_quiz_bank_video_test_stage2.sql.

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_admin';
