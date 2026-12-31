import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  calculatePlayerAge,
  getPlayerAgeCategory,
  isValidPlayerRegistrationCode,
} from "@/lib/playerIdentity";

const root = process.cwd();
const migration = readFileSync(
  `${root}/database/migrations/0022_player_identity_and_academic_journey.sql`,
  "utf8",
);
const publicRoute = readFileSync(`${root}/src/routes/players/verify/$barcode.tsx`, "utf8");
const playerPhotoRoute = readFileSync(
  `${root}/src/routes/api/public/players.$barcode.photo.ts`,
  "utf8",
);
const playerRoute = readFileSync(`${root}/src/routes/players.index.tsx`, "utf8");
const playerIdCardRoute = readFileSync(`${root}/src/routes/players.id-card.tsx`, "utf8");
const desktopSidebar = readFileSync(`${root}/src/components/layout/DesktopSidebar.tsx`, "utf8");
const mobileNav = readFileSync(`${root}/src/components/layout/MobileNav.tsx`, "utf8");

describe("player identity and public verification contract", () => {
  it("calculates age on the birthday boundary without using elapsed-day approximations", () => {
    expect(calculatePlayerAge("2014-04-15", new Date("2026-04-14T12:00:00.000Z"))).toBe(11);
    expect(calculatePlayerAge("2014-04-15", new Date("2026-04-15T12:00:00.000Z"))).toBe(12);
    expect(calculatePlayerAge("2016-02-29", new Date("2026-02-28T12:00:00.000Z"))).toBe(9);
    expect(calculatePlayerAge("2027-01-01", new Date("2026-12-01T12:00:00.000Z"))).toBeNull();
    expect(calculatePlayerAge("2016-02-30", new Date("2026-12-01T12:00:00.000Z"))).toBeNull();
  });

  it("maps current ages to the defined grassroots categories", () => {
    const asOf = new Date("2026-12-01T12:00:00.000Z");
    expect(getPlayerAgeCategory("2016-12-02", asOf)).toBe("U-10 Grassroots");
    expect(getPlayerAgeCategory("2014-12-01", asOf)).toBe("U-12 Grassroots");
    expect(getPlayerAgeCategory("2011-12-01", asOf)).toBe("U-15");
    expect(getPlayerAgeCategory("2008-12-01", asOf)).toBe("U-18");
    expect(getPlayerAgeCategory("2000-12-01", asOf)).toBe("Umum");
  });

  it("accepts only the AFP-PL year and five-digit registration code format", () => {
    expect(isValidPlayerRegistrationCode("AFP-PL-2026-00001")).toBe(true);
    expect(isValidPlayerRegistrationCode("AFP-PL-2026-99999")).toBe(true);
    expect(isValidPlayerRegistrationCode("AFP-PL-26-00001")).toBe(false);
    expect(isValidPlayerRegistrationCode("AFP-PL-2026-000001")).toBe(false);
    expect(isValidPlayerRegistrationCode("AFP-PL-2026-ABCDE")).toBe(false);
  });

  it("keeps verified identity fields locked except for provincial administrators", () => {
    expect(migration).toContain("OLD.is_verified OR OLD.identity_locked_at IS NOT NULL");
    expect(migration).toContain("AND identity_changed AND NOT is_province_admin");
    expect(migration).toContain(
      "ERROR: Identitas pemain yang telah terverifikasi keabsahannya terkunci permanen untuk mencegah manipulasi usia.",
    );
    expect(migration).toContain(
      "NEW.identity_locked_at := coalesce(OLD.identity_locked_at, pg_catalog.now())",
    );
  });

  it("keeps public passport output free of NIK, student IDs, and document fields", () => {
    const returnColumns = migration.match(
      /CREATE OR REPLACE FUNCTION player_private\.get_player_public_passport[\s\S]*?RETURNS TABLE \(([\s\S]*?)\)\r?\nLANGUAGE sql/,
    );
    expect(returnColumns?.[1]).toBeDefined();
    expect(returnColumns?.[1]).not.toMatch(
      /\bnik\b|\bnisn\b|student_id_number|document_number|file_url/i,
    );
    expect(migration).toContain("AND player_row.is_verified");
    expect(migration).toContain("player_row.verification_status = 'verified'");
    expect(publicRoute).toContain("usePublicPlayerPassport(barcode)");
  });

  it("only serves public photos for verified players", () => {
    expect(playerPhotoRoute).toContain("player.is_verified");
    expect(playerPhotoRoute).toContain('player.verification_status !== "verified"');
    expect(playerPhotoRoute).toContain('from("player-verification")');
  });

  it("provides organization managers verified player cards with the existing public QR verifier", () => {
    expect(playerIdCardRoute).toContain('createFileRoute("/players/id-card")');
    expect(playerIdCardRoute).toContain('requireRole={["manajer_klub", "official_sekolah"]}');
    expect(playerIdCardRoute).toContain("useOrganizationSquad(entityType, selectedEntity?.entity_id)");
    expect(playerIdCardRoute).toContain("usePublicPlayerPassport(selectedPlayer?.barcode_value ?? \"\")");
    expect(playerIdCardRoute).toContain("<PlayerCardDigital passport={passport.data} organizationName={selectedEntity?.name} />");
    expect(playerIdCardRoute).toContain("/players/verify/${encodeURIComponent(selectedPlayer.barcode_value)}");
    expect(desktopSidebar).toContain('{ icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" }');
    expect(mobileNav).toContain('{ icon: IdCard, label: "ID Card Pemain", path: "/players/id-card" }');
  });

  it("exposes the player module to admins and organization managers while isolating panitia to tournaments", () => {
    expect(playerRoute).toContain('requireRole={["admin_provinsi", "admin_kab_kota", "manajer_klub", "official_sekolah"]}');
    expect(desktopSidebar).toContain('{ icon: Users, label: "Pemain", path: "/players" }');
    expect(mobileNav).toContain('{ icon: Users, label: "Pemain", path: "/players" }');
    const desktopPanitiaItems = desktopSidebar.match(/: isPanitia\s*\?\s*\[([\s\S]*?)\]\s*\n\s*:/)?.[1];
    const mobilePanitiaItems = mobileNav.match(/panitiaMainNavItems\s*=\s*\[([\s\S]*?)\]/)?.[1];
    expect(desktopPanitiaItems).toBeDefined();
    expect(desktopPanitiaItems).not.toContain('path: "/players"');
    expect(mobilePanitiaItems).toBeDefined();
    expect(mobilePanitiaItems).not.toContain('path: "/players"');
  });
});
