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

- The project uses a live external/self-hosted Supabase PostgreSQL database. Agents may prepare SQL migrations offline, but must treat the linked/remote production database as read-only unless the user explicitly approves a specific deployment action.
- Never run `supabase db pull` or `supabase migration repair` against any target, and never run a database reset against a live/linked project. If migration history is missing or drifted, stop before push; do not mark versions reverted/applied or alter `supabase_migrations.schema_migrations`. Report the mismatch and prepare a recovery plan for user review.
- Never edit, rewrite, rename, or delete an existing or previously applied migration to repair database state. Create a new, versioned, additive repair draft under `database/migrations/` and follow `database/COPILOT_INSTRUCTIONS.md`; why: preserves the audit trail and avoids changing production history.
- Before promoting or pushing, apply every SQL draft to a fresh, disposable Docker Testcontainer built from the current migration baseline. Run SQL/schema verification, relevant RLS/role checks, and applicable automated tests against that container; static text tests alone do not satisfy this gate. Use isolated test credentials from `.env.local`, never production credentials. If Docker/Testcontainer validation cannot run or fails, stop and report the blocker; do not promote or push.
- Only after the offline migration and required tests pass, promote the draft by copying the exact same SQL into a new timestamped file under `supabase/migrations/`; retain the offline draft in `database/migrations/` and verify both copies are byte-identical. Do not edit the promoted SQL to make the copies differ.
- Never run `supabase db push` or any remote migration command without explicit user approval for that deployment. Before approval, show the target project/environment, the exact migration file(s), test results, and any history mismatch. A failed migration-history check is a blocker, not permission to repair remote history.
- All migration DDL must be transactional (`BEGIN; ... COMMIT;`), idempotent where practical, additive, and backward-compatible; why: prevents partial schema corruption and protects live production data.
- For a repair, inspect the relevant schema and authorization state read-only or on the isolated test database first, then write a new targeted migration with proper dependency order. Do not edit applied files or update remote migration history directly.
- Never write destructive operations (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`) or in-place breaking type changes in automatic migrations without explicit pre-approval; why: safeguards live production data integrity.
- All RPCs and triggers must enforce `SECURITY DEFINER` with explicit `SET search_path = public`, and adhere to core domain naming (e.g. `kabupaten_kota`, `date_part`); why: prevents search-path hijacking and maintains compatibility with existing application code.
- WhatsApp gateway menggunakan Meta Cloud API ('meta') dan OneGate ('onegate') melalui /v1/messages/send; provider legacy dibersihkan; why: mendukung gateway multi-device lokal Indonesia dengan API key rotasi.
- WhatsApp provider repairs must update both persistence constraints and the channel-finalization whitelist; preserve historical provider labels using unvalidated checks when necessary, which still enforce the active whitelist on new writes; why: prevents delivery success from failing during persistence without rewriting audit history.
- OneGate sends retry once as plain text only when the template request is rejected with a 4xx other than 401/403, and every caller passes a readable `text` fallback; why: placeholder or mistyped template IDs must not silently drop referee notifications, while auth failures and network errors never double-send.
- Event WhatsApp and honor handlers share the browser-safe PostgreSQL UUID format validator; why: seeded IDs are valid database identifiers even without RFC version/variant bits, while authorization remains separate.


## Project rules (AFP Sulsel)

- Staging and local migrations for Docker / Supabase CLI must use drafts under `database/migrations/NNNN_*.sql` and follow `database/COPILOT_INSTRUCTIONS.md`; why: prevents accidental schema breakage or direct changes to managed drizzle migrations while enabling local Docker/staging testing.
- Database test harness on Docker must use isolated credentials from `.env.local` (never production secrets); why: protects live database integrity and avoids sending real WhatsApp/email during local tests.
- Execution order for local Docker migration: create a fresh disposable Testcontainer from the current baseline -> apply preflight audit (`database/scripts/`) -> apply draft migration (`database/migrations/`) -> run schema and data-integrity verification plus applicable role/RLS and `bun test` checks -> record results -> dispose the container. Never use a live database as the Testcontainer or reset target.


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
