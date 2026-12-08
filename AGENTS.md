<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## External Backend & Database Migrations (AFP Sulsel)

- The project uses an external/self-hosted Supabase PostgreSQL backend; AI Coding agents (GitHub Copilot, Cursor, etc.) are authorized to create, edit, repair, and prepare database migrations.
- Primary migration files must reside in `supabase/migrations/` (timestamped or sequential `NNNN_*.sql`) for Supabase CLI / external push, and mirrored in `database/migrations/` for offline review and audit runbooks; why: ensures CLI compatibility while preserving local staging runbooks.
- All migration DDL must be transactional (`BEGIN; ... COMMIT;`), idempotent (`CREATE OR REPLACE`, `IF NOT EXISTS`, `DROP POLICY IF EXISTS`), and additive; why: prevents partial schema corruption and enables safe re-runs across external staging and production environments.
- When fixing failed or drifted migrations, AI agents must inspect existing table/function state first, write targeted repair scripts with proper dependency order, and update `supabase_migrations.schema_migrations` accordingly; why: keeps version tracking synchronized with actual database structure.
- Never write destructive operations (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`) or in-place breaking type changes in automatic migrations without explicit pre-approval; why: safeguards live production data integrity.
- All RPCs and triggers must enforce `SECURITY DEFINER` with explicit `SET search_path = public`, and adhere to core domain naming (e.g. `kabupaten_kota`, `date_part`); why: prevents search-path hijacking and maintains compatibility with existing application code.
- WhatsApp gateway menggunakan Meta Cloud API ('meta') dan OneGate ('onegate') melalui /v1/messages/send; provider legacy dibersihkan; why: mendukung gateway multi-device lokal Indonesia dengan API key rotasi.
- WhatsApp provider repairs must update both persistence constraints and the channel-finalization whitelist; preserve historical provider labels using unvalidated checks when necessary, which still enforce the active whitelist on new writes; why: prevents delivery success from failing during persistence without rewriting audit history.
- OneGate sends retry once as plain text only when the template request is rejected with a 4xx other than 401/403, and every caller passes a readable `text` fallback; why: placeholder or mistyped template IDs must not silently drop referee notifications, while auth failures and network errors never double-send.
- Event WhatsApp and honor handlers share the browser-safe PostgreSQL UUID format validator; why: seeded IDs are valid database identifiers even without RFC version/variant bits, while authorization remains separate.


## Project rules (AFP Sulsel)

- Staging and local migrations for Docker / Supabase CLI must use drafts under `database/migrations/NNNN_*.sql` and follow `database/COPILOT_INSTRUCTIONS.md`; why: prevents accidental schema breakage or direct changes to managed drizzle migrations while enabling local Docker/staging testing.
- Database test harness on Docker must use isolated credentials from `.env.local` (never production secrets); why: protects live database integrity and avoids sending real WhatsApp/email during local tests.
- Execution order for local Docker migration: backup/reset test container -> apply preflight audit (`database/scripts/`) -> apply draft migration (`database/migrations/`) -> run schema verification -> run `bun test` to confirm test suite passes against new contracts.


## Project rules (AFP Sulsel)

- Pages from the original React Router app import routing helpers from `@/lib/navigation`, a thin shim over TanStack Router; why: keeps ported pages unchanged while routing stays TanStack.
- Former Supabase Edge Functions live in `src/server/edge/*` and are called via `invokeServerTask` (`src/lib/server-tasks.ts`) → `/api/functions/$name`, which requires a signed-in bearer token; why: the app runs on the Worker runtime, not Deno.
- Provider webhooks live under `src/routes/api/public/*` and verify the provider signature/token inside the handler; why: that prefix bypasses site auth.
- The avatars bucket is private; profile photos are stored as `/api/public/avatars/<user-id>/<file>` and served by that route; why: public pages show referee photos without exposing other storage files.
- Many ported files carry `// @ts-nocheck`; remove it file by file when touching them; why: inherited source code was not type-clean.
- Keep external-production SQL drafts and runbooks under `database/`, outside managed migration history; why: offline handover files must never automatically alter the connected database.
- Keep legacy RPC compatibility types narrowly scoped outside generated schema files, and never replace a missing public RPC with unrestricted table reads; why: schema regeneration must not break type safety or expose private event data.
- Public event calendars must use the explicit safe projection in `get_public_events`; direct event reads stay scoped to related authenticated users, and assignment membership uses a caller-bound helper to avoid recursive RLS; why: recommendation tokens and applicant contacts must not become public calendar data.
- Tournament operation guards live in a browser-safe leaf module, imported directly by the event detail route and re-exported for legacy callers; why: keeps lazy route loading independent of the broader event permission module without changing authorization rules.
- Mobile review pages use a bounded dynamic-viewport list/detail stack below the shared header and above navigation, and scrollable tabs opt into the shared TabsList variant; why: prevents nested page scrolling and keeps actions accessible without changing authorization.
- Approval applicant-contact reads live in a dedicated query hook imported directly by the approval route and re-exported for legacy callers; why: keeps lazy route exports independent of event mutation dependencies while preserving private-table access.
- School/club competition discovery uses caller-bound, role-and-ownership checked RPC projections (`get_organization_competitions_rpc`, `get_organization_competition_detail_rpc`) instead of broad `events` table reads; registration remains finally authorized by `submit_tournament_entry_rpc` and the approved-event team insert guard.
