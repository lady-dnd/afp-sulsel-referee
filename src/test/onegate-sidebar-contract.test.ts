import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("OneGate sidebar navigation", () => {
  it("renders OneGate as a collapsible management group", () => {
    const source = fs.readFileSync(path.join(root, "src/components/layout/DesktopSidebar.tsx"), "utf8");
    expect(source).toContain("OneGate WhatsApp Management");
    expect(source).toContain("aria-expanded={oneGateOpen}");
    expect(source).toContain("oneGateItems.map(renderNavItem)");
  });

  it("includes the ten approved OWMC destinations", () => {
    const source = fs.readFileSync(path.join(root, "src/components/layout/DesktopSidebar.tsx"), "utf8");
    const destinations = [
      "/admin/onegate-whatsapp",
      "/admin/onegate-whatsapp/device",
      "/admin/onegate-whatsapp/pairing",
      "/admin/onegate-whatsapp/health",
      "/admin/onegate-whatsapp/messages",
      "/admin/onegate-whatsapp/templates",
      "/admin/onegate-whatsapp/queue",
      "/admin/onegate-whatsapp/logs",
      "/admin/onegate-whatsapp/security",
      "/admin/onegate-whatsapp/api",
    ];
    for (const destination of destinations) expect(source).toContain(destination);
  });
});
