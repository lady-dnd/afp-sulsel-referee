import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { calculateEffectiveCardFine } from "@/lib/cardFine";
import {
  getAuthorizedApprovalEvents,
  getSelectableApprovalEvents,
  removeSucceededEventSelections,
  summarizeEventApprovalBatch,
  type EventApprovalBatchTarget,
} from "@/lib/eventApprovalBatch";
import {
  getEmailNotificationFeedback,
  getEventNotificationRecipientIds,
} from "@/lib/eventNotification";

const migration = readFileSync(resolve(process.cwd(), "database/migrations/0046_card_fines_category_sync_and_notification_audit.sql"), "utf8");
const approvalsRoute = readFileSync(resolve(process.cwd(), "src/routes/approvals.tsx"), "utf8");
const eventsRoute = readFileSync(resolve(process.cwd(), "src/routes/events.index.tsx"), "utf8");
const dossier = readFileSync(resolve(process.cwd(), "src/components/events/EventApprovalDossier.tsx"), "utf8");
const eventsHook = readFileSync(resolve(process.cwd(), "src/hooks/useEvents.ts"), "utf8");
const categoriesHook = readFileSync(resolve(process.cwd(), "src/hooks/useEventCategories.ts"), "utf8");
const submissionRoute = readFileSync(resolve(process.cwd(), "src/routes/events.submit.tsx"), "utf8");

const batchEvents: EventApprovalBatchTarget[] = [
  { id: "local-gowa", name: "Event Lokal Gowa", status: "DIAJUKAN", kabupaten_kota_id: "gowa", tournament_scope: "LOKAL_KABUPATEN" },
  { id: "local-mks", name: "Event Lokal Makassar", status: "DIAJUKAN", kabupaten_kota_id: "makassar", tournament_scope: "LOKAL_KABUPATEN" },
  { id: "cross-gowa", name: "Event Lintas Gowa", status: "DIAJUKAN", kabupaten_kota_id: "gowa", tournament_scope: "LINTAS_WILAYAH" },
];

describe("event approval batch and category card fines", () => {
  it("prefers category card fines and falls back to event defaults", () => {
    expect(calculateEffectiveCardFine("yellow_card", 12_500, 20_000)).toBe(12_500);
    expect(calculateEffectiveCardFine("yellow_card", null, 20_000)).toBe(20_000);
    expect(calculateEffectiveCardFine("red_card", undefined, null)).toBe(50_000);
    expect(migration).toContain("coalesce(v_category_yellow_fine, v_event_yellow_fine, 25000)");
    expect(migration).toContain("coalesce(v_category_red_fine, v_event_red_fine, 50000)");
    expect(dossier).toContain("calculateEffectiveCardFine(\"yellow_card\"");
    expect(dossier).toContain("Pertandingan mengikuti besaran denda spesifik sesuai kategori masing-masing.");
    expect(categoriesHook).toContain("yellow_card_fine: row.yellow_card_fine == null ? null");
  });

  it("summarizes partial batch outcomes and retains failed selections", async () => {
    const settled = await Promise.allSettled([
      Promise.resolve("approved"),
      Promise.reject(new Error("RPC timeout")),
    ]);
    const result = summarizeEventApprovalBatch(batchEvents.slice(0, 2), settled);
    const remaining = removeSucceededEventSelections(new Set(["local-gowa", "local-mks", "cross-gowa"]), result.succeededIds);

    expect(result.succeededIds).toEqual(["local-gowa"]);
    expect(result.failedItems).toEqual([{ id: "local-mks", name: "Event Lokal Makassar", reason: "RPC timeout" }]);
    expect([...remaining]).toEqual(["local-mks", "cross-gowa"]);
    expect(approvalsRoute).toContain("Promise.allSettled(");
  });

  it("keeps large approval queues searchable, prioritized, and paginated", () => {
    expect(approvalsRoute).toContain("const APPROVAL_PAGE_SIZE = 25;");
    expect(approvalsRoute).toContain("event.applicant_organization");
    expect(eventsHook).toContain('filters.sort === "submission_oldest"');
    expect(approvalsRoute.match(/pageSize=\{APPROVAL_PAGE_SIZE\}/g)).toHaveLength(2);
    expect(approvalsRoute).toContain("Pilih halaman ini");
    expect(approvalsRoute).toContain("filterStatus");
  });

  it("routes Event Review through the unified, role-scoped workspace with server pagination", () => {
    expect(approvalsRoute).toContain('<Navigate to="/events?view=review" replace />');
    expect(eventsRoute).toContain('searchParams.get("view") === "review"');
    expect(eventsRoute).toContain('role === "admin_provinsi" || role === "admin_kab_kota"');
    expect(approvalsRoute).toContain('searchParams.get("queue") === "all"');
    expect(approvalsRoute).toContain('updateSearchParam("status", value === "all" ? null : value)');
    expect(eventsHook).toContain("export function usePagedEvents(filters: PagedEventsFilters)");
    expect(eventsHook).toContain("query.range(from, from + pageSize - 1)");
  });

  it("selects and executes bulk events only within the user's authority", () => {
    expect(getSelectableApprovalEvents(batchEvents, "admin_kab_kota", "gowa").map(({ id }) => id)).toEqual(["local-gowa"]);
    expect(getAuthorizedApprovalEvents(batchEvents, "reject", "admin_kab_kota", "gowa").map(({ id }) => id)).toEqual(["local-gowa"]);
    expect(getSelectableApprovalEvents(batchEvents, "admin_provinsi", null).map(({ id }) => id)).toHaveLength(3);
    expect(approvalsRoute).toContain("getSelectableApprovalEvents(");
    expect(approvalsRoute).toContain("disabled={!canApproveEvent(role, profile?.kabupaten_kota_id, event)}");
  });

  it("does not report submission email success when delivery was skipped", () => {
    expect(getEmailNotificationFeedback({ emailSent: false }, null)).not.toBe("sent");
    expect(getEmailNotificationFeedback({ emailSent: false, warning: "Email not configured" }, null)).toBe("skipped");
    expect(getEmailNotificationFeedback(null, new Error("request failed"))).toBe("failed");
    expect(submissionRoute).toContain("getEmailNotificationFeedback(notifyResult, null) === \"sent\"");
    expect(submissionRoute).toContain("notifyResult?.warning");
  });

  it("notifies both the event creator and official organizer after rejection", () => {
    expect(getEventNotificationRecipientIds({ created_by: "creator", organizer_user_id: "organizer" })).toEqual(["creator", "organizer"]);
    expect(getEventNotificationRecipientIds({ created_by: "same-user", organizer_user_id: "same-user" })).toEqual(["same-user"]);
    expect(eventsHook).toContain("getEventNotificationRecipientIds(event)");
  });

  it("keeps the card-fine trigger enabled and restricted to service role", () => {
    expect(migration).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    expect(migration).toContain("ALTER TABLE public.match_incidents ENABLE TRIGGER trigger_generate_card_fine");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.generate_card_fine_on_incident() TO service_role");
  });
});