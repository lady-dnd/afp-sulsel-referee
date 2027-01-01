# Stage 2 Draft Review

Tanggal: 2027-01-01

## Source Review

`hasOperationalHistory()` now checks these table families before physical account deletion: event assignments/approvals/events/teams; club and school managers/owners; players and player identity/audit/mutation records; affiliation requests; legacy evaluations and referee assessments, contacts, licenses, fitness tests; event matches, incidents, check-ins and their audit, lineup changes, match-sheet approvals, card fines; learning materials/progress/quizzes/attempts, courses/participants, CPD records/evidence/audit, certificates; quiz categories/questions/versions/packages/assignments/participants/attempts/results/reviews/audit; honors, global audit logs, WhatsApp audit logs, and tournament officials.

The mapping uses columns read from the local migration definitions. The previously invalid query for `tournament_official_directory.referee_id` now checks `user_id` and `created_by`; quiz audit/reviewer columns also match the definitions. Focused cleanup tests pass 9/9. This is code-level/schema-source review, not PostgreSQL execution.

`src/routes/users.tsx` still requires `super_admin` or `admin_provinsi`. The cleanup draft excludes `super_admin`, `admin_provinsi`, `admin_kab_kota`, and `evaluator`; `supabase/tests/incomplete_account_cleanup_test.sql` contains an evaluator exclusion assertion. `supabase/tests/user_roles_regional_scope_test.sql` covers cross-region reads/writes and the allowed role whitelist.

## Reconciliation Gaps

- If Auth deletion succeeds and private registration-document removal fails, the handler retains a failed audit row with the target user ID, but there is no automated orphan-storage sweeper. Follow-up: a service-role reconciliation job should scan failed `REGISTRATION_DOCUMENT_REMOVE_FAILED` audit records, confirm the Auth/profile identity no longer exists, list only that user's prefix in `account-registration-documents`, remove objects idempotently in bounded batches, and record reconciliation completion separately. Do not blindly delete by bucket-wide age.
- `claim_admin_whatsapp_notification()` can reclaim `failed` rows and `sending` rows stale for 15 minutes while `attempts < 5`. No periodic retry worker was found. Add a scheduled worker for eligible rows and an operator report for exhausted rows; do not reset attempts or replay rows at the five-attempt ceiling without an audited decision.

## Validation Blocker

No Testcontainer/pgTAP run or migration promotion was performed. The prior audit records that the current local Supabase stack reused the main project's Docker volume and became state-uncertain during an interrupted reset. Per repository safeguards, the existing stack must not be reset or used as the disposable migration target until its volume/identity is independently verified. The project-specific container request does not establish that it is disposable.

The draft `database/migrations/0074_match_lineup_submission_deadline.sql` has no matching file under `supabase/migrations/`. Drafts `20270101050000_incomplete_account_cleanup_and_admin_whatsapp.sql` and `20270101060000_scope_admin_user_roles_by_region.sql` are also not runtime-validated. Stop before promotion; do not run a remote migration command.