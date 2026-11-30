import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const desktopSidebar = readFileSync(`${root}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${root}/src/components/layout/MobileNav.tsx`, "utf8");
const usersRoute = readFileSync(`${root}/src/routes/users.tsx`, "utf8");

describe("admin kab/kota navigation and route access", () => {
  it("includes user approval, organization, and user management in desktop navigation", () => {
    const regionalBranch = desktopSidebar.slice(desktopSidebar.indexOf('role === "admin_kab_kota"'));

    expect(regionalBranch).toContain('path: "/user-approvals"');
    expect(regionalBranch).toContain('path: "/organization"');
    expect(regionalBranch).toContain('path: "/users"');
  });

  it("includes user approval, organization, and user management in mobile navigation", () => {
    const regionalBranch = mobileNav.slice(mobileNav.indexOf('role === "admin_kab_kota"'));

    expect(regionalBranch).toContain('path: "/user-approvals"');
    expect(regionalBranch).toContain('path: "/organization"');
    expect(regionalBranch).toContain('path: "/users"');
  });

  it("allows admin kab/kota through the users route guard", () => {
    expect(usersRoute).toMatch(
      /<ProtectedRoute\s+requireRole=\{\["admin_provinsi",\s*"admin_kab_kota"\]\}\s+requireProfileComplete>/,
    );
  });
});