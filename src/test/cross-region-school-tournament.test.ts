import { describe, expect, it } from "vitest";
import {
  isSchoolEligibleForTournament,
  requiresCrossRegionPermit,
  validateCrossRegionPermit,
} from "@/lib/crossRegionTournament";
import { distributeTeamsToGroups, type TournamentTeam } from "@/lib/tournamentScheduler";

const GOWA = "kab-gowa";
const MAKASSAR = "kab-makassar";
const MAROS = "kab-maros";

describe("cross-region school tournaments", () => {
  it("allows Gowa school teams to join Makassar provincial and cross-region events", () => {
    expect(isSchoolEligibleForTournament(GOWA, {
      tournamentScope: "PROVINSI",
      hostRegencyId: MAKASSAR,
    })).toBe(true);

    expect(isSchoolEligibleForTournament(GOWA, {
      tournamentScope: "LINTAS_WILAYAH",
      hostRegencyId: MAKASSAR,
      allowedRegencyIds: [GOWA, MAKASSAR],
    })).toBe(true);
  });

  it("rejects Gowa school teams from a local Maros event", () => {
    expect(isSchoolEligibleForTournament(GOWA, {
      tournamentScope: "LOKAL_KABUPATEN",
      hostRegencyId: MAROS,
    })).toBe(false);
  });

  it("requires and validates a cross-region school permit", () => {
    const event = {
      tournamentScope: "LINTAS_WILAYAH" as const,
      hostRegencyId: MAKASSAR,
    };
    expect(requiresCrossRegionPermit(GOWA, event)).toBe(true);
    expect(validateCrossRegionPermit(null)).toBe(false);
    expect(validateCrossRegionPermit("https://example.test/dispensasi.pdf")).toBe(true);
  });

  it("distributes Gowa and Makassar teams evenly across two anti-same-region groups", () => {
    const teams: TournamentTeam[] = [
      { id: "g1", teamName: "Gowa 1", schoolId: "sg1", clubId: null, afkRegencyId: null, originRegencyId: GOWA, seedNumber: 1, potNumber: 1 },
      { id: "g2", teamName: "Gowa 2", schoolId: "sg2", clubId: null, afkRegencyId: null, originRegencyId: GOWA, seedNumber: 2, potNumber: 1 },
      { id: "m1", teamName: "Makassar 1", schoolId: "sm1", clubId: null, afkRegencyId: null, originRegencyId: MAKASSAR, seedNumber: 3, potNumber: 2 },
      { id: "m2", teamName: "Makassar 2", schoolId: "sm2", clubId: null, afkRegencyId: null, originRegencyId: MAKASSAR, seedNumber: 4, potNumber: 2 },
    ];

    const groups = distributeTeamsToGroups(teams, 2, true);
    expect(groups.G1.filter((team) => team.originRegencyId === GOWA)).toHaveLength(1);
    expect(groups.G1.filter((team) => team.originRegencyId === MAKASSAR)).toHaveLength(1);
    expect(groups.G2.filter((team) => team.originRegencyId === GOWA)).toHaveLength(1);
    expect(groups.G2.filter((team) => team.originRegencyId === MAKASSAR)).toHaveLength(1);
  });
});
