import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const desktopSidebar = readFileSync(`${root}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${root}/src/components/layout/MobileNav.tsx`, "utf8");
const adminHonorRoute = readFileSync(`${root}/src/routes/admin.honor.tsx`, "utf8");

describe("admin honor navigation and route access", () => {
  it("includes honor management for admin provinsi in desktop navigation", () => {
    const moreItemsStart = desktopSidebar.indexOf("const moreItems");
    const regionalBranchStart = desktopSidebar.indexOf('role === "admin_kab_kota"', moreItemsStart);
    const provinceBranch = desktopSidebar.slice(moreItemsStart, regionalBranchStart);
    expect(provinceBranch).toContain('path: "/admin/honor"');
    expect(provinceBranch).toContain("badge: pendingHonorCount");
  });

  it("includes honor management for admin kab/kota in desktop navigation", () => {
    const regionalBranchStart = desktopSidebar.indexOf(
      'role === "admin_kab_kota"',
      desktopSidebar.indexOf("const moreItems"),
    );
    const teamManagementStart = desktopSidebar.indexOf(
      "const teamManagementItems",
      regionalBranchStart,
    );
    const regionalBranch = desktopSidebar.slice(regionalBranchStart, teamManagementStart);
    expect(regionalBranch).toContain('path: "/admin/honor"');
    expect(regionalBranch).toContain("badge: pendingHonorCount");
  });

  it("includes honor management for both admin levels in mobile navigation", () => {
    expect(mobileNav).toContain('path: "/admin/honor"');
    expect(mobileNav).toContain("badge: pendingHonorCount");
  });

  it("protects admin honor route with requireAdmin guard", () => {
    expect(adminHonorRoute).toMatch(/<ProtectedRoute\s+requireAdmin\s+requireProfileComplete>/);
  });
});
