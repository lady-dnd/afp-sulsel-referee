import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const eventSubmitRoute = readFileSync(`${process.cwd()}/src/routes/events.submit.tsx`, "utf8");
const eventHooks = readFileSync(`${process.cwd()}/src/hooks/useEvents.ts`, "utf8");
const atomicMigration = readFileSync(`${process.cwd()}/database/migrations/0044_event_proposal_document_and_atomic_submission.sql`, "utf8");

describe("atomic event submission and proposal drafts", () => {
  it("forwards document_path from submit to createEvent", () => {
    expect(eventSubmitRoute).toContain("document_path: documentPath || null");
  });

  it("requires a Kabupaten/Kota before allowing event submission", () => {
    expect(eventSubmitRoute).toContain("Boolean(formData.kabupatenKotaId)");
    expect(eventSubmitRoute).toContain("<Label>Kabupaten/Kota *</Label>");
  });

  it("uses per-user draft keys and hydrates before autosave", () => {
    expect(eventSubmitRoute).toContain("const draftStorageKey = user ? `event_draft_${user.id}` : null;");
    expect(eventSubmitRoute).toContain("const [isDraftHydrated, setIsDraftHydrated] = useState(false);");
    expect(eventSubmitRoute).toContain("if (!isDraftHydrated || !draftStorageKey) return;");
    expect(eventSubmitRoute).toContain("setIsDraftHydrated(true);");
  });

  it("persists tournamentScope and allowedRegencyIds in draft payload", () => {
    expect(eventSubmitRoute).toContain("tournamentScope,");
    expect(eventSubmitRoute).toContain("allowedRegencyIds,");
    expect(eventSubmitRoute).toContain("if (parsed.tournamentScope) setTournamentScope(parsed.tournamentScope);");
    expect(eventSubmitRoute).toContain("if (Array.isArray(parsed.allowedRegencyIds)) setAllowedRegencyIds(parsed.allowedRegencyIds);");
  });

  it("calls the atomic RPC and retains document_path in fallback insert", () => {
    expect(eventHooks).toContain('supabase.rpc("submit_event_with_details_rpc"');
    expect(eventHooks).toContain("p_document_path: event.document_path");
    expect(eventHooks).toContain("document_path: event.document_path ?? null");
  });

  it("declares atomic RPC contact and approval inserts", () => {
    expect(atomicMigration).toContain("CREATE OR REPLACE FUNCTION public.submit_event_with_details_rpc");
    expect(atomicMigration).toContain("INSERT INTO public.event_applicant_contacts");
    expect(atomicMigration).toContain("INSERT INTO public.event_approvals");
    expect(atomicMigration).toContain("ALTER TABLE public.events ADD COLUMN IF NOT EXISTS document_path text");
  });

  it("rejects submissions without a booking region", () => {
    expect(atomicMigration).toContain("IF p_kabupaten_kota_id IS NULL THEN");
    expect(atomicMigration).toContain("RAISE EXCEPTION 'Wilayah event wajib dipilih'");
  });
});
