import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  buildEventApprovedPendingRefereeWhatsApp,
  filterEligibleRefereesForAttachment,
} from "@/lib/eventRecommendation";

const root = process.cwd();

describe("event two-stage approval", () => {
  it("builds exact stage-one WhatsApp text", () => {
    const message = buildEventApprovedPendingRefereeWhatsApp({
      applicantName: "Panitia",
      eventName: "Liga Futsal",
      eventDates: "Sabtu, 1 Januari 2027",
      venue: "GOR Sudiang",
    });
    expect(message.text).toContain("Menunggu Penugasan Wasit");
    expect(message.text).not.toContain("verify/");
    expect(message.text).toContain("Halo *Panitia*");
  });

  it("filters only confirmed and pending referees without contact fields", () => {
    const eligible = filterEligibleRefereesForAttachment([
      { status: "confirmed", role: "WASIT UTAMA", referee: { full_name: "Budi", license_level: "Nasional", kabupaten_kota: { name: "Makassar" }, whatsapp_number: "6281", email: "budi@test.local", nik: "123" } },
      { status: "pending", role: "ASISTEN", referee: { full_name: "Ani" } },
      { status: "cancelled", role: "CADANGAN", referee: { full_name: "Sari" } },
      { status: "declined", role: "CADANGAN", referee: { full_name: "Tono" } },
      { status: "confirmed", deleted_at: "2026-01-01", referee: { full_name: "Hapus" } },
    ]);
    expect(eligible.map((item) => item.fullName)).toEqual(["Ani", "Budi"]);
    expect(JSON.stringify(eligible)).not.toContain("whatsapp_number");
    expect(JSON.stringify(eligible)).not.toContain("email");
    expect(JSON.stringify(eligible)).not.toContain("nik");
  });

  it("approval hook sends stage-one notification and migration mirrors are present", () => {
    const hooks = readFileSync(`${root}/src/hooks/useEvents.ts`, "utf8");
    const migration = readFileSync(`${root}/supabase/migrations/20261229191000_event_two_stage_approval_and_referee_attachment.sql`, "utf8");
    const mirror = readFileSync(`${root}/database/migrations/20261229191000_event_two_stage_approval_and_referee_attachment.sql`, "utf8");
    expect(hooks).toContain('type: "approval_pending_referees"');
    expect(hooks).not.toContain("await issueEventRecommendation(eventId, userId)");
    const normalizeSql = (sql: string) => sql.replace(/\r\n/g, "\n").replace(/\n\s*\n/g, "\n").trim();
    expect(normalizeSql(migration)).toBe(normalizeSql(mirror));
    expect(migration).toContain("admin_kab_kota");
  });

  it("requires explicit stages for approval notifications and sends issued stage from recommendation callers", () => {
    const notification = readFileSync(`${root}/src/server/edge/send-event-notification.ts`, "utf8");
    const hooks = readFileSync(`${root}/src/hooks/useEvents.ts`, "utf8");
    const finalizer = readFileSync(`${root}/src/server/edge/finalize-event-referee-assignment.ts`, "utf8");

    expect(notification).toContain("notificationStage is required for approval notifications");
    expect(notification).toContain("success: notificationSent");
    expect(hooks.match(/type: "approval", notificationStage: "issued"/g)).toHaveLength(2);
    expect(finalizer).toContain("ONEGATE_REFEREE_ASSIGNMENT_LETTER_TEMPLATE_ID");
    expect(finalizer).toContain('from("assignment_notifications").upsert');
  });
});
