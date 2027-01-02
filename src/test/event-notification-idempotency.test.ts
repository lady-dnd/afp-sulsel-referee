import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { formatAssignedRefereesList, buildEventAssignmentWhatsApp } from "@/lib/eventRecommendation";

vi.mock("@/server/edge-runtime", () => ({
  Deno: { env: { get: () => undefined } },
  createClient: vi.fn(),
  SMTPClient: vi.fn(),
}));

import { bytesToBase64 } from "@/server/edge/send-event-notification";

function atobChunk(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

describe("event notification idempotency and shared referee team", () => {
  it("base64 chunks a large payload without losing bytes", () => {
    const original = new Uint8Array(220 * 1024);
    for (let index = 0; index < original.length; index++) original[index] = index % 256;

    const encoded = bytesToBase64(original);
    const restored = atobChunk(encoded);

    expect(restored).toEqual(original);
  });

  it("formats empty, normal, and bounded assigned referee lists", () => {
    expect(formatAssignedRefereesList([])).toBe("Belum ada daftar wasit yang ditugaskan.");
    expect(formatAssignedRefereesList([
      { name: "Budi", role: "Wasit 1" },
      { name: "Andi", role: "Wasit 2" },
    ])).toBe("1. Budi (Wasit 1)\n2. Andi (Wasit 2)");

    const many = Array.from({ length: 17 }, (_, index) => ({
      name: `Wasit ${index + 1}`,
      role: index === 0 ? "Wasit 1" : "Wasit 2",
    }));
    expect(formatAssignedRefereesList(many)).toContain("...dan 2 wasit lainnya");
  });

  it("includes assigned_team_list in OneGate variables and fallback text", () => {
    const teamList = "1. Budi (Wasit 1)\n2. Andi (Wasit 2)";
    const message = buildEventAssignmentWhatsApp({
      refereeName: "Budi",
      role: "Wasit 1",
      eventName: "NCFS",
      eventDates: "3 Januari 2027",
      venue: "Makassar",
      documentNumber: "20.400/0001-AFPSulsel/I/2027",
      confirmationStatus: "pending",
      verificationUrl: "https://example.test/verify/token",
      assignedTeamList: teamList,
    });

    expect(message.text).toContain(teamList);
    expect(message.onegateVariables.assigned_team_list).toBe(teamList);
  });

  it("keeps idempotency and three-stage branches in the sender and finalizer", () => {
    const sender = readFileSync(`${process.cwd()}/src/server/edge/send-event-notification.ts`, "utf8");
    const finalizer = readFileSync(`${process.cwd()}/src/server/edge/finalize-event-referee-assignment.ts`, "utf8");

    expect(sender).toContain("claim_event_email_notification");
    expect(sender).toContain("finalize_event_email_notification");
    expect(sender).toContain('emailStatus: "already_sent"');
    expect(sender).toContain("assignment_finalized_association");
    expect(sender).toContain("encoding: \"base64\"");

    expect(finalizer).toContain('body: { eventId, type: "assignment_finalized" }');
    expect(finalizer).toContain("assigned_team_list");
    expect(finalizer).not.toContain('body: { eventId, type: "approval", notificationStage: "issued" }');
  });
});
