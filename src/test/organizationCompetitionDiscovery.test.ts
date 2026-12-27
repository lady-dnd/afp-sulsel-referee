import { describe, expect, it } from "vitest";
import { evaluateOrganizationCompetition, type OrganizationCompetition } from "@/lib/organizationCompetition";

function competition(overrides: Partial<OrganizationCompetition> = {}): OrganizationCompetition {
  return {
    id: "event-1",
    name: "Test Tournament",
    date: "2026-12-10",
    start_date: "2026-12-10",
    end_date: null,
    location: "Venue",
    category: "Futsal",
    status: "DISETUJUI",
    kabupaten_kota_id: "region-a",
    kabupaten_kota_name: "Kabupaten A",
    tournament_scope: "LOKAL_KABUPATEN",
    allowed_regency_ids: null,
    organization_region_id: "region-a",
    organization_region_name: "Kabupaten A",
    region_eligibility: "ELIGIBLE",
    region_eligibility_reason: "eligible",
    requires_cross_region_letter: false,
    categories: [],
    is_registered: false,
    registered_team_id: null,
    registration_state: null,
    ...overrides,
  };
}

describe("organization competition discovery", () => {
  it("uses the organization region for local eligibility", () => {
    expect(evaluateOrganizationCompetition(competition())).toMatchObject({ eligibility: "ELIGIBLE" });
    expect(evaluateOrganizationCompetition(competition({ organization_region_id: "region-b" }))).toMatchObject({ eligibility: "NOT_ELIGIBLE" });
  });

  it("matches cross-region allowlists and rejects excluded regions", () => {
    const crossRegion = competition({
      tournament_scope: "LINTAS_WILAYAH",
      kabupaten_kota_id: "region-a",
      allowed_regency_ids: ["region-a", "region-c"],
    });
    expect(evaluateOrganizationCompetition(crossRegion)).toMatchObject({ eligibility: "ELIGIBLE" });
    expect(evaluateOrganizationCompetition({ ...crossRegion, organization_region_id: "region-b" })).toMatchObject({ eligibility: "NOT_ELIGIBLE" });
  });

  it("does not turn an unknown region into eligibility", () => {
    expect(evaluateOrganizationCompetition(competition({ organization_region_id: null }))).toMatchObject({ eligibility: "UNKNOWN" });
  });

  it("keeps province and national open scopes visible under regional contracts", () => {
    expect(evaluateOrganizationCompetition(competition({ tournament_scope: "PROVINSI", organization_region_id: "region-b" }))).toMatchObject({ eligibility: "ELIGIBLE" });
    expect(evaluateOrganizationCompetition(competition({ tournament_scope: "NASIONAL_OPEN", organization_region_id: null }))).toMatchObject({ eligibility: "UNKNOWN" });
  });
});
