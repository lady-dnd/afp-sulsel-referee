import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();
const finalizerPath = `${root}/src/server/edge/finalize-event-referee-assignment.ts`;
const hookPath = `${root}/src/hooks/useEventApprovalActions.ts`;
const routePath = `${root}/src/routes/events.$id.assign-referees.tsx`;

describe("finalize event referee assignment", () => {
  it("issues assignment letter before marking the event issued", () => {
    const source = readFileSync(finalizerPath, "utf8");
    expect(source).toContain("Minimal 1 wasit aktif");
    expect(source).toContain("Event cakupan lintas wilayah, provinsi, atau nasional hanya dapat diselesaikan penugasannya oleh Admin Provinsi.");
    expect(source).toContain("request_letter_number: event.request_letter_number ?? null");
    expect(source).toContain("const { error: eventUpdateError } = await supabase.from(\"events\").update");
    expect(source.indexOf('rpc("issue_referee_assignment_letter_rpc"')).toBeLessThan(source.indexOf("eventUpdateError"));
  });

  it("reissues an existing recommendation with the authenticated caller", () => {
    const source = readFileSync(finalizerPath, "utf8");
    expect(source).toContain('await supabaseUser.rpc("reissue_event_recommendation_rpc"');
    expect(source).not.toContain('await supabase.rpc("reissue_event_recommendation_rpc"');
  });

  it("guards missing organizer recipients and keeps notification optional", () => {
    const source = readFileSync(finalizerPath, "utf8");
    expect(source).toContain("const organizerRecipientId = event.organizer_user_id || event.created_by || null");
    expect(source).toContain('if (organizerRecipientId)');
    expect(source).toContain("Organizer in-app notification skipped: recipient missing");
  });

  it("defaults to new_or_failed and skips already sent WhatsApp assignments", () => {
    const source = readFileSync(finalizerPath, "utf8");
    expect(source).toContain('resendMode?: "new_or_failed" | "all"');
    expect(source).toContain('body?.resendMode === "all" ? "all" : "new_or_failed"');
    expect(source).toContain('existingNotif?.whatsapp_status === "sent"');
    expect(source).toContain('reason: "ALREADY_SENT"');
  });

  it("allows explicit resend all and reports already-sent counters", () => {
    const source = readFileSync(finalizerPath, "utf8");
    expect(source).toContain("let whatsappAlreadySent = 0");
    expect(source).toContain("whatsappAlreadySent++");
    expect(source).toContain("whatsapp_already_sent: whatsappAlreadySent");
    expect(source).toContain("whatsappAlreadySent,");
  });

  it("uses the Lovable public origin fallback and passes resend mode through UI", () => {
    const source = readFileSync(finalizerPath, "utf8");
    const hook = readFileSync(hookPath, "utf8");
    const route = readFileSync(routePath, "utf8");
    expect(source).toContain('const DEFAULT_PUBLIC_APP_URL = "https://afp-sulsel-referee.lovable.app"');
    expect(source).not.toContain('return "https://afpsulsel.com"');
    expect(source).toContain("return DEFAULT_PUBLIC_APP_URL");
    expect(hook).toContain('body: { eventId, resendMode }');
    expect(hook).toContain('queryKey: ["event-whatsapp-status", variables.eventId]');
    expect(route).toContain('Kirim ulang WhatsApp ke semua wasit (termasuk yang sudah terkirim)');
  });

  it("separates assignment offer and assignment letter notification kinds", () => {
    const source = readFileSync(finalizerPath, "utf8");
    expect(source).toContain('const notificationKind = assignment.status === "confirmed" ? "assignment_letter" : "assignment_offer"');
    expect(source).toContain('notification_kind: notificationKind');
    expect(source).toContain('onConflict: "assignment_id,notification_kind"');
  });

  it("keeps audit insert non-blocking and the in-app notification table guarded", () => {
    const source = readFileSync(finalizerPath, "utf8");
    expect(source).toContain('const { error: auditError } = await supabase.from("audit_logs").insert');
    expect(source).toContain('console.error("Audit log insert failed:", auditError.message)');
    expect(source).toContain('from("assignment_notifications").upsert');
  });
});
