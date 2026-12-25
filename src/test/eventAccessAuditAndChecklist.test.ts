import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { OperationalChecklistTab } from "@/components/events/OperationalChecklistTab";
import { canGenerateChecklist, parseChecklistInput } from "@/server/edge/_shared/operational-checklist";

const auditHookSource = readFileSync(`${process.cwd()}/src/hooks/useAuditLogs.ts`, "utf8");
const authAuditSource = readFileSync(`${process.cwd()}/src/lib/authAudit.ts`, "utf8");
const registrySource = readFileSync(`${process.cwd()}/src/server/edge/registry.ts`, "utf8");
const checklistSource = readFileSync(`${process.cwd()}/src/components/events/OperationalChecklistTab.tsx`, "utf8");

vi.mock("@/lib/server-tasks", () => ({
  invokeServerTask: vi.fn(async () => ({ data: null, error: null })),
}));

describe("event access audit and operational checklist", () => {
  it("limits checklist generation to authorized event roles and owners", () => {
    const event = {
      created_by: "panitia-1",
      organizer_user_id: "panitia-2",
      kabupaten_kota_id: "region-1",
    };
    const caller = (id: string, roles: string[], region: string | null = null) => ({
      user: { id }, roles, kabupatenKotaId: region,
    });

    expect(canGenerateChecklist(caller("admin-1", ["admin_provinsi"]), event)).toBe(true);
    expect(canGenerateChecklist(caller("afk-1", ["admin_kab_kota"], "region-1"), event)).toBe(true);
    expect(canGenerateChecklist(caller("afk-2", ["admin_kab_kota"], "region-2"), event)).toBe(false);
    expect(canGenerateChecklist(caller("panitia-2", ["panitia"]), event)).toBe(true);
    expect(canGenerateChecklist(caller("panitia-3", ["panitia"]), event)).toBe(false);
    expect(canGenerateChecklist(caller("wasit-1", ["wasit"]), event)).toBe(false);
  });

  it("rejects invalid or oversized checklist inputs", () => {
    const eventId = "96bbb85b-f348-4a4c-8ecf-f5866b7f2a35";
    expect(parseChecklistInput({ eventId, teamCountEstimate: 16 })).toMatchObject({ eventId });
    expect(parseChecklistInput({ eventId: "not-a-uuid" })).toBeNull();
    expect(parseChecklistInput({ eventId, teamCountEstimate: 1000 })).toBeNull();
    expect(parseChecklistInput({ eventId, notes: "x".repeat(2001) })).toBeNull();
  });

  it("supports EVENT_ACCESS_CHANGED and Indonesian action label", () => {
    expect(auditHookSource).toContain("| 'EVENT_ACCESS_CHANGED'");
    expect(auditHookSource).toContain("'EVENT_ACCESS_CHANGED': 'Perubahan Akses Event'");
    expect(auditHookSource).toContain("case 'EVENT_ACCESS_CHANGED':");
  });

  it("logs old and new organizer data for event access changes", () => {
    expect(authAuditSource).toContain("action: \"EVENT_ACCESS_CHANGED\"");
    expect(authAuditSource).toContain("actor_id: params.actorId");
    expect(authAuditSource).toContain("organizer_user_id: params.oldOrganizerId");
    expect(authAuditSource).toContain("organizer_user_id: params.newOrganizerId");
  });

  it("registers the operational checklist server task", () => {
    expect(registrySource).toContain('"generate-operational-checklist": () => import("./generate-operational-checklist")');
  });

  it("renders five operational pillars", () => {
    render(createElement(OperationalChecklistTab, { event: { id: "test-event", name: "Turnamen Futsal", category: "Umum", start_date: "2026-12-10", end_date: "2026-12-12", location: "GOR" } }));
    expect(screen.getByText("Administrasi & Regulasi")).toBeTruthy();
    expect(screen.getByText("Kelayakan Lapangan & Venue")).toBeTruthy();
    expect(screen.getByText("Perangkat Pertandingan & Wasit")).toBeTruthy();
    expect(screen.getByText("Medis & Keselamatan")).toBeTruthy();
    expect(screen.getByText("Keamanan & Logistik")).toBeTruthy();
  });

  it("defines the five-pillar AI structure and local progress persistence", () => {
    expect(checklistSource).toContain("id: \"administrasi\"");
    expect(checklistSource).toContain("id: \"lapangan\"");
    expect(checklistSource).toContain("id: \"perangkat\"");
    expect(checklistSource).toContain("id: \"medis\"");
    expect(checklistSource).toContain("id: \"keamanan_logistik\"");
    expect(checklistSource).toContain("operational-checklist:${event.id}");
  });
});
