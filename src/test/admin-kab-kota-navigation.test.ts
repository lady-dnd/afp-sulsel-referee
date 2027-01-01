import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const desktopSidebar = readFileSync(`${root}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${root}/src/components/layout/MobileNav.tsx`, "utf8");
const usersRoute = readFileSync(`${root}/src/routes/users.tsx`, "utf8");

describe("admin kab/kota navigation and route access", () => {
  it("keeps user management out of the regional desktop navigation until scoped RLS is deployed", () => {
    const regionalIndex = desktopSidebar.lastIndexOf('role === "admin_kab_kota"');
    expect(regionalIndex).toBeGreaterThan(-1);
    const regionalBranch = desktopSidebar.slice(regionalIndex);

    expect(regionalBranch).toContain('path: "/organization"');
    expect(regionalBranch).not.toContain('path: "/user-approvals"');
    expect(regionalBranch).not.toContain('path: "/users"');
  });

  it("keeps user management out of the regional mobile navigation until scoped RLS is deployed", () => {
    const regionalIndex = mobileNav.lastIndexOf('role === "admin_kab_kota"');
    expect(regionalIndex).toBeGreaterThan(-1);
    const regionalBranch = mobileNav.slice(regionalIndex);

    expect(regionalBranch).toContain('path: "/organization"');
    expect(regionalBranch).not.toContain('path: "/user-approvals"');
    expect(regionalBranch).not.toContain('path: "/users"');
  });

  it("keeps the users route restricted to provincial and super administrators", () => {
    expect(usersRoute).toMatch(
      /<ProtectedRoute\s+requireRole=\{\["super_admin",\s*"admin_provinsi"\]\}\s+requireProfileComplete>/,
    );
  });
});