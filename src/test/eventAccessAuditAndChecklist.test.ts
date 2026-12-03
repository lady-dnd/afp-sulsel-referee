import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { OperationalChecklistTab } from "@/components/events/OperationalChecklistTab";

const auditHookSource = readFileSync(`${process.cwd()}/src/hooks/useAuditLogs.ts`, "utf8");
const authAuditSource = readFileSync(`${process.cwd()}/src/lib/authAudit.ts`, "utf8");
const registrySource = readFileSync(`${process.cwd()}/src/server/edge/registry.ts`, "utf8");
const checklistSource = readFileSync(`${process.cwd()}/src/components/events/OperationalChecklistTab.tsx`, "utf8");

vi.mock("@/lib/server-tasks", () => ({
  invokeServerTask: vi.fn(async () => ({ data: null, error: null })),
}));

describe("event access audit and operational checklist", () => {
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
