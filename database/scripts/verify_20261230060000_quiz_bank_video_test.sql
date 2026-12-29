-- Read-only post-apply verification for 20261230060000_add_quiz_bank_video_test_stage2.sql

SELECT
  table_name,
  table_type
FROM information_schema.tables
WHERE table_schema = 'public'
  AND (table_name IN (
    'quiz_categories','quiz_questions','quiz_question_options','quiz_question_media',
    'quiz_question_versions','video_test_assets','quiz_packages','quiz_package_questions',
    'quiz_assignments','quiz_assignment_participants','quiz_attempts','quiz_attempt_answers',
    'quiz_results','quiz_answer_reviews','quiz_audit_logs'
  ))
ORDER BY table_name;

SELECT
  table_name,
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('quiz_questions','quiz_question_options','video_test_assets','quiz_attempts','quiz_attempt_answers','quiz_results')
ORDER BY table_name, ordinal_position;

SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND (tablename LIKE 'quiz_%' OR tablename = 'video_test_assets')
ORDER BY tablename, policyname;

SELECT
  routine_schema,
  routine_name,
  routine_type,
  security_type
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name LIKE 'quiz_%'
ORDER BY routine_name;

SELECT
  tgrelid::regclass AS table_name,
  tgname,
  tgenabled
FROM pg_trigger
WHERE NOT tgisinternal
  AND tgname IN ('quiz_question_audit_trigger','quiz_package_audit_trigger','quiz_attempt_audit_trigger')
ORDER BY table_name;
