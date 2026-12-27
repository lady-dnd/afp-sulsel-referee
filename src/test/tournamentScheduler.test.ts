import { describe, expect, it } from "vitest";
import {
  calculateTimeSlots,
  distributeTeamsToGroups,
  generateMultiFieldSchedule,
  generateCompleteKnockoutBracket,
  generateSequencedMultiFieldSchedule,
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

  it("builds complete knockout paths with group and winner sources", () => {
    const expectedCounts = new Map([[2, 4], [4, 8], [8, 16]]);

    for (const [groupCount, expectedCount] of expectedCounts) {
      const bracket = generateCompleteKnockoutBracket(
        2,
        Array.from({ length: groupCount }, (_, index) => `G${index + 1}`),
      );
      expect(bracket).toHaveLength(expectedCount);
      expect(bracket.at(-1)?.stageType).toBe("FINAL");
      expect(bracket.at(-1)?.homeSource.type).toBe("match_winner");
      expect(bracket.at(-1)?.awaySource.type).toBe("match_winner");
      expect(bracket.some((slot) => slot.stageType === "THIRD_PLACE")).toBe(true);
      expect(bracket.filter((slot) => slot.roundNumber === 1)
        .every((slot) => slot.homeSource.type === "group_rank" && slot.awaySource.type === "group_rank"))
        .toBe(true);
    }

    expect(() => generateCompleteKnockoutBracket(2, ["G1", "G2", "G3"])).toThrow("2, 4, atau 8 grup");
  });

  it("schedules later bracket rounds after the prior round and respects daily limits", () => {
    const schedule = generateSequencedMultiFieldSchedule([
      { key: "group", fixtures: [{ id: "group-1", homeTeamId: "a", awayTeamId: "b" }] },
      { key: "semi", fixtures: [{ id: "semi-1", homeTeamId: "winner-a", awayTeamId: "winner-b" }] },
      { key: "final", fixtures: [{ id: "final-1", homeTeamId: "winner-c", awayTeamId: "winner-d" }] },
    ], {
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "12:00",
      matchDurationMinutes: 60,
      breakMinutes: 30,
      matchesPerDayLimit: 2,
      courts: ["Lapangan 1"],
    }, { minimumRestMinutes: 30 });

    expect(schedule).toHaveLength(3);
    const group = schedule.find((match) => match.matchId === "group-1")!;
    const semi = schedule.find((match) => match.matchId === "semi-1")!;
    const final = schedule.find((match) => match.matchId === "final-1")!;
    expect(Date.parse(`${semi.date}T${semi.kickoffTime}+08:00`))
      .toBeGreaterThanOrEqual(Date.parse(`${group.date}T${group.kickoffTime}+08:00`) + 90 * 60_000);
    expect(Date.parse(`${final.date}T${final.kickoffTime}+08:00`))
      .toBeGreaterThanOrEqual(Date.parse(`${semi.date}T${semi.kickoffTime}+08:00`) + 90 * 60_000);
    expect(new Set(schedule.map((match) => match.date)).size).toBeGreaterThan(1);
  });

  it("moves a bracket phase to tomorrow when the prior phase used its daily capacity", () => {
    const groupFixtures = Array.from({ length: 10 }, (_, index) => ({
      id: `group-${index}`,
      homeTeamId: `home-${index}`,
      awayTeamId: `away-${index}`,
    }));
    const knockoutFixtures = Array.from({ length: 5 }, (_, index) => ({
      id: `knockout-${index}`,
      homeTeamId: `qualifier-home-${index}`,
      awayTeamId: `qualifier-away-${index}`,
    }));
    const schedule = generateSequencedMultiFieldSchedule([
      { key: "groups", fixtures: groupFixtures },
      { key: "quarter-finals", fixtures: knockoutFixtures },
    ], {
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "18:00",
      matchDurationMinutes: 60,
      breakMinutes: 30,
      matchesPerDayLimit: 12,
      courts: ["Lapangan 1", "Lapangan 2"],
    });

    expect(schedule.filter((match) => match.stageKey === "groups")).toHaveLength(10);
    expect(schedule.filter((match) => match.stageKey === "quarter-finals")
      .every((match) => match.date > "2026-12-10"))
      .toBe(true);
    for (const date of new Set(schedule.map((match) => match.date))) {
      expect(schedule.filter((match) => match.date === date).length).toBeLessThanOrEqual(12);
    }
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

  it("schedules matches across courts without team conflicts and honors actual rest intervals", () => {
    const fixtures = generateRoundRobinPairings(teams).map((pairing, index) => ({
      id: `match-${index + 1}`,
      homeTeamId: pairing.home.id,
      awayTeamId: pairing.away.id,
    }));
    const schedule = generateMultiFieldSchedule(fixtures, {
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "12:00",
      matchDurationMinutes: 30,
      breakMinutes: 30,
      matchesPerDayLimit: 20,
      courts: ["Lapangan 1", "Lapangan 2"],
    });

    expect(schedule).toHaveLength(fixtures.length);
    for (let index = 0; index < schedule.length; index += 1) {
      for (const other of schedule.slice(index + 1)) {
        const sameTime = schedule[index].date === other.date
          && schedule[index].kickoffTime === other.kickoffTime;
        if (sameTime) {
          expect(schedule[index].court).not.toBe(other.court);
          expect([other.homeTeamId, other.awayTeamId]).not.toContain(schedule[index].homeTeamId);
          expect([other.homeTeamId, other.awayTeamId]).not.toContain(schedule[index].awayTeamId);
        }
        const sharedTeam = [schedule[index].homeTeamId, schedule[index].awayTeamId]
          .some((teamId) => [other.homeTeamId, other.awayTeamId].includes(teamId));
        if (sharedTeam && schedule[index].date === other.date) {
          const firstStart = Number(schedule[index].kickoffTime.slice(0, 2)) * 60 + Number(schedule[index].kickoffTime.slice(3, 5));
          const otherStart = Number(other.kickoffTime.slice(0, 2)) * 60 + Number(other.kickoffTime.slice(3, 5));
          const earlier = firstStart < otherStart ? schedule[index] : other;
          const laterStart = Math.max(firstStart, otherStart);
          const earlierStart = Math.min(firstStart, otherStart);
          expect(laterStart).toBeGreaterThanOrEqual(earlierStart + earlier.durationMinutes + 30);
        }
      }
    }
  });

  it("reserves occupied courts and computes rest using each fixture's actual duration", () => {
    const fixtures = [
      { id: "long", homeTeamId: "a", awayTeamId: "b", durationMinutes: 60 },
      { id: "next", homeTeamId: "a", awayTeamId: "c", durationMinutes: 30 },
    ];
    const schedule = generateMultiFieldSchedule(fixtures, {
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "12:00",
      matchDurationMinutes: 30,
      breakMinutes: 15,
      matchesPerDayLimit: 20,
      courts: ["Lapangan 1", "Lapangan 2"],
    }, {
      existingMatches: [{
        date: "2026-12-10",
        kickoffTime: "08:00:00",
        court: "Lapangan 1",
        durationMinutes: 30,
        homeTeamId: null,
        awayTeamId: null,
      }],
    });

    expect(schedule.some((match) => match.court === "Lapangan 1" && match.kickoffTime === "08:00:00")).toBe(false);
    const longMatch = schedule.find((match) => match.matchId === "long");
    const nextMatch = schedule.find((match) => match.matchId === "next");
    expect(longMatch).toBeDefined();
    expect(nextMatch).toBeDefined();
    const longStart = Number(longMatch!.kickoffTime.slice(0, 2)) * 60 + Number(longMatch!.kickoffTime.slice(3, 5));
    const nextStart = Number(nextMatch!.kickoffTime.slice(0, 2)) * 60 + Number(nextMatch!.kickoffTime.slice(3, 5));
    const longEnd = longStart + longMatch!.durationMinutes;
    const nextEnd = nextStart + nextMatch!.durationMinutes;
    const earlierEnd = longStart < nextStart ? longEnd : nextEnd;
    const laterStart = Math.max(longStart, nextStart);
    expect(laterStart).toBeGreaterThanOrEqual(earlierEnd + 15);
    const finish = Math.max(longEnd, nextEnd);
    expect(finish).toBeLessThanOrEqual(10 * 60);
  });

  it("respects the daily match limit and refuses to exceed the event end date", () => {
    const fixtures = [
      { id: "one", homeTeamId: "a", awayTeamId: "b" },
      { id: "two", homeTeamId: "c", awayTeamId: "d" },
    ];
    const config = {
      startDate: "2026-12-10",
      dailyStartTime: "08:00",
      endTime: "09:00",
      matchDurationMinutes: 60,
      breakMinutes: 0,
      matchesPerDayLimit: 1,
      courts: ["Lapangan 1"],
    };

    expect(() => generateMultiFieldSchedule(fixtures, config, { endDate: "2026-12-10" }))
      .toThrow("Tidak ada jadwal yang memenuhi");
    const schedule = generateMultiFieldSchedule(fixtures, config, { endDate: "2026-12-11" });
    expect(schedule.map((match) => match.date)).toEqual(["2026-12-10", "2026-12-11"]);
  });
});
