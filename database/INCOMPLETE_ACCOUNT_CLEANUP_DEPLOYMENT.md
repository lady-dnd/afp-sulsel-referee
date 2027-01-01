# Incomplete Account Cleanup and Admin WhatsApp Deployment

Status: offline migration draft only. Do not deploy the code that reads the new profile fields until the migration is reviewed, passes disposable database validation, and is applied to the target database through the approved deployment process.

## Required server configuration

- `INCOMPLETE_CLEANUP_CRON_SECRET`: unique high-entropy secret configured only in the server environment and scheduler. Never store it in this repository or print it in logs.
- `ONEGATE_INCOMPLETE_ACCOUNT_WARNING_TEMPLATE_ID`: optional approved OneGate template ID; the message has a text fallback.
- `ONEGATE_ADMIN_ACCOUNT_PENDING_TEMPLATE_ID`: optional approved OneGate admin-registration template ID.
- `ONEGATE_ADMIN_EVENT_PENDING_TEMPLATE_ID`: optional approved OneGate event-submission template ID.

The active WhatsApp provider remains the existing server-side `whatsapp_provider` setting (`meta` or `onegate`). Meta templates must be approved and available under these names:

- `afp_sulsel_incomplete_account_warning`
- `afp_sulsel_admin_account_pending`
- `afp_sulsel_admin_event_pending`

A valid account email and configured `RESEND_API_KEY` provide the warning email fallback when WhatsApp cannot be delivered. `RESEND_FROM_EMAIL` is optional and otherwise uses the existing onboarding sender fallback.

## Scheduler

Run once daily, for example at 18:00 UTC (02:00 WITA):

```http
POST /api/public/incomplete-accounts-cleanup
Authorization: Bearer <INCOMPLETE_CLEANUP_CRON_SECRET>
Content-Type: application/json

{"dryRun":true,"batchSize":50}
```

Start with `dryRun: true`. Review only the returned candidate IDs and counts; do not log personal data. After verifying the candidate counts and the migration/code deployment, switch to `dryRun: false` (or omit the body) to send reminders and process deadlines. `batchSize` defaults to 50 and is capped at 100.

Rejected accounts are excluded from this lifecycle and continue to use their existing `auth_cleanup_after` 24-hour process. Privileged administrator roles are excluded. Accounts with operational history are deactivated and audited instead of deleted.

Warning and cleanup claims expire after 15 minutes and may be reclaimed by a later scheduler run. Evaluator accounts are excluded. Failed administrator WhatsApp deliveries may be retried on a later dispatch, with a five-attempt ceiling; this is not a substitute for monitoring and a scheduled retry worker. Auth deletion happens before private document removal so a failed Auth deletion cannot erase the documents; a storage cleanup failure after Auth deletion is recorded for operator follow-up.

## Validation and release order

1. Build a fresh disposable local database from the current Supabase migration baseline.
2. Run `database/scripts/preflight_20270101050000_incomplete_account_cleanup_and_admin_whatsapp.sql`.
3. Apply `database/migrations/20270101050000_incomplete_account_cleanup_and_admin_whatsapp.sql` only to that disposable database.
4. Run `database/scripts/verify_20270101050000_incomplete_account_cleanup_and_admin_whatsapp.sql` and `supabase/tests/incomplete_account_cleanup_test.sql` with role/RLS checks.
5. Run focused application tests, then `bunx vitest run --maxWorkers=2`.
6. Only after every database and application gate passes, copy the migration byte-for-byte to a new timestamped file under `supabase/migrations/`. Keep the numbered draft. Deployment of the SQL and server code requires separate approval and SQL must be applied before code that consumes the new fields.

Current local implementation has not been tested against live OneGate or Meta recipients. The secretary number setting is optional and is not included; only private admin contact records are used.
