import { describe, expect, it } from "vitest";
import {
  calculateTimeSlots,
  distributeTeamsToGroups,
  getGroupOriginConflicts,
  generateKnockoutBracket,
  generateRoundRobinPairings,
  generateSingleEliminationPairings,
  validateGroupAssignments,
  type TournamentTeam,
} from "@/lib/tournamentScheduler";

const teams: TournamentTeam[] = [
  { id: "a", teamName: "A", schoolId: "school-1", clubId: null, afkRegencyId: null, seedNumber: 1, potNumber: 1 },
  { id: "b", teamName: "B", schoolId: "school-1", clubId: null, afkRegencyId: null, seedNumber: 2, potNumber: 1 },
  { id: "c", teamName: "C", schoolId: "school-3", clubId: null, afkRegencyId: null, seedNumber: 3, potNumber: 2 },
  { id: "d", teamName: "D", schoolId: "school-4", clubId: null, afkRegencyId: null, seedNumber: 4, potNumber: 2 },
];

describe("tournament draw and scheduler", () => {
  it("generates exactly six round-robin matches for four teams", () => {
    const pairings = generateRoundRobinPairings(teams);
    expect(pairings).toHaveLength(6);

    for (const round of new Set(pairings.map((pairing) => pairing.round))) {
      const roundTeams = pairings
        .filter((pairing) => pairing.round === round)
        .flatMap((pairing) => [pairing.home.id, pairing.away.id]);
      expect(new Set(roundTeams).size).toBe(roundTeams.length);
    }

    const appearances = new Map<string, number>();
    for (const pairing of pairings) {
      appearances.set(pairing.home.id, (appearances.get(pairing.home.id) ?? 0) + 1);
      appearances.set(pairing.away.id, (appearances.get(pairing.away.id) ?? 0) + 1);
    }
    expect([...appearances.values()]).toEqual([3, 3, 3, 3]);
  });

  it("pairs single-elimination teams in server order and reports the bye", () => {
    const seededTeams = [
      { ...teams[3], createdAt: "2026-01-04" },
      { ...teams[1], createdAt: "2026-01-02" },
      { ...teams[0], createdAt: "2026-01-01" },
      { ...teams[2], createdAt: "2026-01-03" },
      { ...teams[0], id: "e", teamName: "E", createdAt: "2026-01-05" },
    ];
    const result = generateSingleEliminationPairings(seededTeams);

    expect(result.pairings.map(({ home, away }) => [home.id, away.id])).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(result.byeTeams.map((team) => team.id)).toEqual(["e"]);
  });

  it("places teams from the same school in different groups when possible", () => {
    const groups = distributeTeamsToGroups(teams, 2, true);
    expect(groups.G1.some((team) => team.id === "a")).toBe(true);
    expect(groups.G2.some((team) => team.id === "b")).toBe(true);
    expect(groups.G1.some((team) => team.id === "b")).toBe(false);
    expect(groups.G2.some((team) => team.id === "a")).toBe(false);
  });

  it("does not generate overlapping court slots", () => {
    const slots = calculateTimeSlots({
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "18:00",
      matchDurationMinutes: 40,
      breakMinutes: 10,
      matchesPerDayLimit: 12,
      courts: ["Lapangan 1", "Lapangan 2"],
    });

    for (let index = 0; index < slots.length; index += 1) {
      const slot = slots[index];
      const overlaps = slots.some((other, otherIndex) =>
        otherIndex !== index
        && other.date === slot.date
        && other.court === slot.court
        && other.slotMinutes === slot.slotMinutes,
      );
      expect(overlaps).toBe(false);
    }
  });

  it("creates crossed A1-v-B2 and B1-v-A2 knockout slots", () => {
    const bracket = generateKnockoutBracket(2, ["A", "B", "C", "D"]);
    expect(bracket).toContainEqual({
      stageType: "QUARTER_FINAL",
      homePlaceholder: "Juara Grup A",
      awayPlaceholder: "Runner-up Grup B",
    });
    expect(bracket).toContainEqual({
      stageType: "QUARTER_FINAL",
      homePlaceholder: "Juara Grup B",
      awayPlaceholder: "Runner-up Grup A",
    });
  });

  it("validates complete manual groups and warns about shared origins", () => {
    const groups = { G1: [teams[0], teams[2]], G2: [teams[1], teams[3]] };
    expect(validateGroupAssignments(groups, teams.map((team) => team.id), 2)).toBeNull();
    expect(validateGroupAssignments({ G1: [teams[0], teams[1], teams[2]], G2: [teams[3]] }, teams.map((team) => team.id), 2))
      .toContain("minimal dua tim");
    expect(getGroupOriginConflicts({ G1: [teams[0], teams[1]] })).toEqual(["G1"]);
  });

  it("includes a minimum rest step between consecutive court times", () => {
    const slots = calculateTimeSlots({
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "12:00",
      matchDurationMinutes: 40,
      breakMinutes: 10,
      matchesPerDayLimit: 20,
      courts: ["Lapangan 1"],
    });

    for (let index = 1; index < slots.length; index += 1) {
      expect(slots[index].slotMinutes - slots[index - 1].slotMinutes).toBeGreaterThanOrEqual(50);
    }
  });
});
