<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## Project rules (AFP Sulsel)

- Staging and local migrations for Docker / Supabase CLI must use drafts under `database/migrations/NNNN_*.sql` and follow `database/COPILOT_INSTRUCTIONS.md`; why: prevents accidental schema breakage or direct changes to managed drizzle migrations while enabling local Docker/staging testing.
- Database test harness on Docker must use isolated credentials from `.env.local` (never production secrets); why: protects live database integrity and avoids sending real WhatsApp/email during local tests.
- Execution order for local Docker migration: backup/reset test container -> apply preflight audit (`database/scripts/`) -> apply draft migration (`database/migrations/`) -> run schema verification -> run `bun test` to confirm test suite passes against new contracts.


## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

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
