import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Super Admin and OneGate isolation", () => {
  it("keeps OneGate routes and desktop menu Super Admin-only", () => {
    const sidebar = fs.readFileSync(path.join(root, "src/components/layout/DesktopSidebar.tsx"), "utf8");
    const routeFiles = [
      "src/routes/admin.onegate-whatsapp.tsx",
      "src/routes/admin.onegate-whatsapp.device.tsx",
      "src/routes/admin.onegate-whatsapp.pairing.tsx",
      "src/routes/admin.onegate-whatsapp.health.tsx",
      "src/routes/admin.onegate-whatsapp.messages.tsx",
      "src/routes/admin.onegate-whatsapp.templates.tsx",
      "src/routes/admin.onegate-whatsapp.queue.tsx",
      "src/routes/admin.onegate-whatsapp.logs.tsx",
      "src/routes/admin.onegate-whatsapp.security.tsx",
      "src/routes/admin.onegate-whatsapp.api.tsx",
    ];
    expect(sidebar).toContain("role === \"super_admin\"");
    for (const file of routeFiles) {
      const source = fs.readFileSync(path.join(root, file), "utf8");
      expect(source).toContain('requireRole="super_admin"');
    }
  });

  it("allows Super Admin to provision users and blocks super_admin role for other callers", () => {
    const createUser = fs.readFileSync(path.join(root, "src/server/edge/create-user.ts"), "utf8");
    const bulk = fs.readFileSync(path.join(root, "src/server/edge/create-users-bulk.ts"), "utf8");
    expect(createUser).toContain('"super_admin"');
    expect(createUser).toContain("Only Super Admin can create Super Admin accounts");
    expect(bulk).toContain("Only Super Admin can create Super Admin accounts");
  });

  it("contains mirrored RLS restriction and initial account seed", () => {
    const draft = fs.readFileSync(path.join(root, "database/migrations/20261230180000_restrict_onegate_to_super_admin.sql"), "utf8");
    const mirror = fs.readFileSync(path.join(root, "supabase/migrations/20261230180000_restrict_onegate_to_super_admin.sql"), "utf8");
    const seed = fs.readFileSync(path.join(root, "database/seeds/provision_super_admin.sql"), "utf8");
    expect(mirror).toBe(draft);
    expect(draft).toContain("public.is_super_admin(auth.uid())");
    expect(seed).toContain("superadmin@afpsulsel.org");
    expect(seed).toContain("'super_admin'::public.app_role");
  });
});
