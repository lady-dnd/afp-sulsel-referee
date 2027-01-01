# Database Import Recovery

The database import endpoint processes records one at a time and is not transactional across records or tables. A database error on one row is collected and processing continues with later rows. At most five record error messages are returned per table.

## Response Contract

- `dry_run: true` validates the payload and reports rows as successful without writing them. These counts are not persisted-row counts.
- `success` is true only when `total_failed` is zero.
- `partial` is true only when at least one row succeeded and at least one row failed. An all-failed import has `success: false` and `partial: false`.
- `results` contains per-table `success`, `failed`, `skipped`, `errors`, and `warnings`. `summary` contains aggregate success, failure, and skipped counts.
- A skipped row is an existing ID under `conflictStrategy: "skip"`; it is not changed. `conflictStrategy: "update"` upserts by `id` and can overwrite existing values.
- The import attempts to write an `audit_logs` record after processing. The record-level changes have already happened by then and are not rolled back if audit logging fails.

## Recovery Steps

1. Stop automatic or repeated retries. Save the complete response, request timestamp, importing administrator, tables, selected conflict strategy, and any available pre-import export.
2. For each table in `results`, reconcile row IDs against the response and current database. Treat `success` and `skipped` counts separately; do not infer exact committed IDs from counts alone.
3. Correct invalid input and prepare a reviewed retry containing only unresolved rows. Use `skip` to avoid replacing existing data; use `update` only after comparing the affected rows with the pre-import state and approving the overwrite.
4. Run a dry-run on the corrected, scoped payload. Then import only the reviewed rows and keep both responses with the recovery record.
5. Verify row counts, key relationships, and affected application views. If a partial import changed dependent records inconsistently, stop and prepare a database-specific reconciliation plan; do not issue a broad delete or restore from a production backup without owner approval.

Dry-run does not validate database constraints, foreign keys, or RLS behavior. Imports must use authorized isolated environments for testing; do not use production credentials or real user exports for routine tests.