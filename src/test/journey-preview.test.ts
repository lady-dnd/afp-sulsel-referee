import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const preview = readFileSync(`${root}/src/routes/journey.tsx`, "utf8");
const desktopNav = readFileSync(`${root}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${root}/src/components/layout/MobileNav.tsx`, "utf8");

describe("journey development preview", () => {
  it("marks player, coach, and referee journeys as in development", () => {
    expect(preview).toContain("Dalam Pengembangan");
    expect(preview).toContain("Journey Pemain");
    expect(preview).toContain("Journey Pelatih");
    expect(preview).toContain("Journey Wasit");
  });

  it("keeps existing operational modules available and links the preview from role menus", () => {
    expect(preview).toContain("tidak mengubah akses atau status fitur tersebut");
    expect(desktopNav).toContain('path: "/journey", statusBadge: "Segera Hadir"');
    expect(mobileNav).toContain('path: "/journey", statusBadge: "Segera Hadir"');
  });
});