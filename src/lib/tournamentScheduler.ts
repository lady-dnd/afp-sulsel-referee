export interface TournamentTeam {
  id: string;
  teamName: string;
  createdAt?: string;
  group_name?: string | null;
  schoolId: string | null;
  clubId: string | null;
  afkRegencyId: string | null;
  originRegencyId?: string | null;
  seedNumber: number | null;
  potNumber: number;
}

export interface RoundRobinPairing {
  home: TournamentTeam;
  away: TournamentTeam;
  round: number;
}

export interface SingleEliminationPairings {
  pairings: Array<{ home: TournamentTeam; away: TournamentTeam }>;
  byeTeams: TournamentTeam[];
}

export interface SchedulerConfig {
  startDate: string;
  dailyStartTime: string;
  endTime: string;
  matchDurationMinutes: number;
  breakMinutes: number;
  matchesPerDayLimit: number;
  courts: readonly string[];
}

export interface ScheduleSlot {
  date: string;
  court: string;
  kickoffTime: string;
  slotMinutes: number;
}

export interface SchedulingFixture {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  durationMinutes?: number;
}

export interface ScheduledFixture extends ScheduleSlot {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  durationMinutes: number;
}

export interface ExistingScheduleMatch {
  date: string;
  kickoffTime: string;
  court: string;
  durationMinutes: number;
  homeTeamId: string | null;
  awayTeamId: string | null;
}

export interface MultiFieldSchedulerOptions {
  endDate?: string | null;
  minimumRestMinutes?: number;
  timeStepMinutes?: number;
  maxSearchNodes?: number;
  existingMatches?: readonly ExistingScheduleMatch[];
}

export interface SequencedFixtureStage {
  key: string;
  fixtures: readonly SchedulingFixture[];
}

export interface SequencedScheduledFixture extends ScheduledFixture {
  stageKey: string;
}

export interface KnockoutSlot {
  stageType: "ROUND_OF_32" | "ROUND_OF_16" | "QUARTER_FINAL" | "SEMI_FINAL" | "THIRD_PLACE" | "FINAL";
  homePlaceholder: string;
  awayPlaceholder: string;
}

export type KnockoutSlotSource =
  | { type: "group_rank"; groupName: string; rank: 1 | 2; token: string }
  | { type: "match_winner"; matchKey: string; token: string }
  | { type: "match_loser"; matchKey: string; token: string };

export interface CompleteKnockoutSlot extends KnockoutSlot {
  key: string;
  roundNumber: number;
  stageRound: string;
  homeSource: KnockoutSlotSource;
  awaySource: KnockoutSlotSource;
}

function teamOrigin(team: TournamentTeam): string | null {
  return team.schoolId ?? team.clubId ?? team.afkRegencyId;
}

export function generateRoundRobinPairings(teams: TournamentTeam[]): RoundRobinPairing[] {
  const participants = [...teams];
  if (participants.length % 2 !== 0) {
    participants.push({
      id: "__BYE__",
      teamName: "BYE",
      schoolId: null,
      clubId: null,
      afkRegencyId: null,
      seedNumber: null,
      potNumber: 1,
    });
  }

  const pairings: RoundRobinPairing[] = [];
  const totalRounds = participants.length - 1;
  const half = participants.length / 2;

  for (let round = 0; round < totalRounds; round += 1) {
    for (let index = 0; index < half; index += 1) {
      const home = participants[index];
      const away = participants[participants.length - 1 - index];
      if (home.id !== "__BYE__" && away.id !== "__BYE__") {
        pairings.push({
          home: round % 2 === 0 ? home : away,
          away: round % 2 === 0 ? away : home,
          round: round + 1,
        });
      }
    }

    const fixed = participants[0];
    participants.splice(0, participants.length, fixed, participants[participants.length - 1], ...participants.slice(1, participants.length - 1));
  }

  return pairings;
}

export function generateSingleEliminationPairings(teams: TournamentTeam[]): SingleEliminationPairings {
  const orderedTeams = [...teams].sort((left, right) => {
    const createdAtOrder = (left.createdAt ?? "").localeCompare(right.createdAt ?? "");
    return createdAtOrder || left.id.localeCompare(right.id);
  });
  const pairings: SingleEliminationPairings["pairings"] = [];
  const byeTeams: TournamentTeam[] = [];

  for (let index = 0; index < orderedTeams.length; index += 2) {
    const home = orderedTeams[index];
    const away = orderedTeams[index + 1];
    if (away) pairings.push({ home, away });
    else byeTeams.push(home);
  }

  return { pairings, byeTeams };
}

export function distributeTeamsToGroups(
  teams: TournamentTeam[],
  groupCount: number,
  avoidSameOrigin: boolean,
): Record<string, TournamentTeam[]> {
  if (groupCount < 1) throw new Error("Jumlah grup minimal satu.");

  const sorted = [...teams].sort((left, right) => {
    const seedDifference = (left.seedNumber ?? Number.MAX_SAFE_INTEGER)
      - (right.seedNumber ?? Number.MAX_SAFE_INTEGER);
    return seedDifference || left.potNumber - right.potNumber;
  });

  const groups: Record<string, TournamentTeam[]> = {};
  for (let index = 0; index < groupCount; index += 1) {
    groups[`G${index + 1}`] = [];
  }

  for (const team of sorted) {
    const candidates = Object.entries(groups);
    candidates.sort(([, left], [, right]) => left.length - right.length);

    const origin = teamOrigin(team);
    const selected = candidates.find(([, group]) => {
      if (!avoidSameOrigin || origin === null) return true;
      return !group.some((member) => teamOrigin(member) === origin);
    }) ?? candidates[0];

    selected[1].push(team);
  }

  return groups;
}

export function generateKnockoutBracket(
  advanceCount: number,
  groupNames: readonly string[],
): KnockoutSlot[] {
  if (advanceCount !== 2) {
    throw new Error("Bagan silang saat ini mendukung dua tim lolos dari setiap grup.");
  }

  if (groupNames.length < 2) return [];
  const slots: KnockoutSlot[] = [];
  const qualifierCount = groupNames.length * advanceCount;
  const stageType: KnockoutSlot["stageType"] = qualifierCount >= 32
    ? "ROUND_OF_32"
    : qualifierCount >= 16
      ? "ROUND_OF_16"
      : qualifierCount >= 8
        ? "QUARTER_FINAL"
        : "SEMI_FINAL";

  for (let index = 0; index < groupNames.length; index += 2) {
    const first = groupNames[index];
    const second = groupNames[index + 1];
    if (!second) break;
    slots.push({
      stageType,
      homePlaceholder: `Juara Grup ${first}`,
      awayPlaceholder: `Runner-up Grup ${second}`,
    });
    slots.push({
      stageType,
      homePlaceholder: `Juara Grup ${second}`,
      awayPlaceholder: `Runner-up Grup ${first}`,
    });
  }

  return slots;
}

export function generateCompleteKnockoutBracket(
  advanceCount: number,
  groupNames: readonly string[],
): CompleteKnockoutSlot[] {
  if (advanceCount !== 2) {
    throw new Error("Bagan silang saat ini mendukung dua tim lolos dari setiap grup.");
  }
  if (![2, 4, 8].includes(groupNames.length)) {
    throw new Error("Babak gugur otomatis mendukung 2, 4, atau 8 grup.");
  }

  const orderedGroups = [...groupNames].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
  const stageTypes: CompleteKnockoutSlot["stageType"][] = orderedGroups.length === 2
    ? ["SEMI_FINAL", "FINAL"]
    : orderedGroups.length === 4
      ? ["QUARTER_FINAL", "SEMI_FINAL", "FINAL"]
      : ["ROUND_OF_16", "QUARTER_FINAL", "SEMI_FINAL", "FINAL"];
  const stageLabels: Record<CompleteKnockoutSlot["stageType"], string> = {
    ROUND_OF_32: "Babak 32 Besar",
    ROUND_OF_16: "Babak 16 Besar",
    QUARTER_FINAL: "Perempat Final",
    SEMI_FINAL: "Semi Final",
    THIRD_PLACE: "Perebutan Tempat Ketiga",
    FINAL: "Final",
  };
  const slots: CompleteKnockoutSlot[] = [];
  let priorRoundKeys: string[] = [];

  const addSlot = (
    roundNumber: number,
    stageType: CompleteKnockoutSlot["stageType"],
    homeSource: KnockoutSlotSource,
    awaySource: KnockoutSlotSource,
  ) => {
    const key = `R${roundNumber}M${slots.filter((slot) => slot.roundNumber === roundNumber).length + 1}`;
    const homePlaceholder = homeSource.type === "group_rank"
      ? `${homeSource.rank === 1 ? "Juara" : "Runner-up"} Grup ${homeSource.groupName}`
      : `Pemenang ${homeSource.matchKey}`;
    const awayPlaceholder = awaySource.type === "group_rank"
      ? `${awaySource.rank === 1 ? "Juara" : "Runner-up"} Grup ${awaySource.groupName}`
      : `Pemenang ${awaySource.matchKey}`;
    slots.push({
      key,
      roundNumber,
      stageType,
      stageRound: stageLabels[stageType],
      homePlaceholder,
      awayPlaceholder,
      homeSource,
      awaySource,
    });
    return key;
  };

  for (let index = 0; index < orderedGroups.length; index += 2) {
    const first = orderedGroups[index];
    const second = orderedGroups[index + 1];
    const firstKey = addSlot(1, stageTypes[0],
      { type: "group_rank", groupName: first, rank: 1, token: `group:${first}:1` },
      { type: "group_rank", groupName: second, rank: 2, token: `group:${second}:2` });
    const secondKey = addSlot(1, stageTypes[0],
      { type: "group_rank", groupName: second, rank: 1, token: `group:${second}:1` },
      { type: "group_rank", groupName: first, rank: 2, token: `group:${first}:2` });
    priorRoundKeys.push(firstKey, secondKey);
  }

  for (let roundNumber = 2; priorRoundKeys.length > 1; roundNumber += 1) {
    if (priorRoundKeys.length === 2) {
      addSlot(roundNumber, "THIRD_PLACE",
        { type: "match_loser", matchKey: priorRoundKeys[0], token: `loser:${priorRoundKeys[0]}` },
        { type: "match_loser", matchKey: priorRoundKeys[1], token: `loser:${priorRoundKeys[1]}` });
      addSlot(roundNumber, "FINAL",
        { type: "match_winner", matchKey: priorRoundKeys[0], token: `winner:${priorRoundKeys[0]}` },
        { type: "match_winner", matchKey: priorRoundKeys[1], token: `winner:${priorRoundKeys[1]}` });
      break;
    }

    const stageType = stageTypes[roundNumber - 1];
    const nextRoundKeys: string[] = [];
    const half = priorRoundKeys.length / 2;
    for (let index = 0; index < half; index += 1) {
      const homeKey = priorRoundKeys[index];
      const awayKey = priorRoundKeys[priorRoundKeys.length - index - 1];
      nextRoundKeys.push(addSlot(roundNumber, stageType,
        { type: "match_winner", matchKey: homeKey, token: `winner:${homeKey}` },
        { type: "match_winner", matchKey: awayKey, token: `winner:${awayKey}` }));
    }
    priorRoundKeys = nextRoundKeys;
  }

  return slots;
}

export function getGroupOriginConflicts(groups: Record<string, TournamentTeam[]>): string[] {
  return Object.entries(groups)
    .filter(([, members]) => {
      const origins = members.map(teamOrigin).filter((origin): origin is string => origin !== null);
      return new Set(origins).size !== origins.length;
    })
    .map(([groupName]) => groupName);
}

export function validateGroupAssignments(
  groups: Record<string, TournamentTeam[]>,
  eligibleTeamIds: readonly string[],
  groupCount: number,
): string | null {
  const expectedNames = Array.from({ length: groupCount }, (_, index) => `G${index + 1}`);
  if (Object.keys(groups).length !== groupCount || expectedNames.some((name) => !(name in groups))) {
    return "Pastikan semua grup yang dipilih tersedia.";
  }

  const members = Object.values(groups).flat();
  const memberIds = members.map((team) => team.id);
  if (memberIds.length !== eligibleTeamIds.length
    || new Set(memberIds).size !== memberIds.length
    || eligibleTeamIds.some((teamId) => !memberIds.includes(teamId))) {
    return "Tempatkan setiap tim resmi tepat satu kali.";
  }
  if (Object.values(groups).some((group) => group.length < 2)) {
    return "Setiap grup harus memiliki minimal dua tim.";
  }
  if (getGroupOriginConflicts(groups).length) {
    return "Tim dari sekolah, klub, atau AFK yang sama harus berada di grup berbeda.";
  }
  return null;
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)
    || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new Error("Format waktu tidak valid.");
  }
  return hours * 60 + minutes;
}

function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`;
}

export function calculateTimeSlots(config: SchedulerConfig): ScheduleSlot[] {
  if (!config.courts.length) throw new Error("Minimal satu lapangan diperlukan.");
  if (config.matchDurationMinutes <= 0) throw new Error("Durasi pertandingan harus positif.");

  const startMinutes = timeToMinutes(config.dailyStartTime);
  const endMinutes = timeToMinutes(config.endTime);
  const stepMinutes = config.matchDurationMinutes + config.breakMinutes;
  if (endMinutes <= startMinutes) throw new Error("Jam selesai harus setelah jam mulai.");

  const slots: ScheduleSlot[] = [];
  const maxSlotsPerCourt = Math.floor((endMinutes - startMinutes) / stepMinutes);

  for (let slotIndex = 0; slotIndex < maxSlotsPerCourt; slotIndex += 1) {
    const slotMinutes = startMinutes + slotIndex * stepMinutes;
    for (const court of config.courts) {
      slots.push({
        date: config.startDate,
        court,
        kickoffTime: minutesToTime(slotMinutes),
        slotMinutes,
      });
    }
  }

  const limit = Math.min(config.matchesPerDayLimit, slots.length);
  return slots.slice(0, limit);
}

export function expandTimeSlots(config: SchedulerConfig, matchCount: number): ScheduleSlot[] {
  if (matchCount <= 0) return [];

  const dailySlots = calculateTimeSlots(config);
  if (!dailySlots.length) return [];

  return Array.from({ length: matchCount }, (_, index) => {
    const dayOffset = Math.floor(index / dailySlots.length);
    const slot = dailySlots[index % dailySlots.length];
    const date = new Date(`${slot.date}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + dayOffset);
    return { ...slot, date: date.toISOString().slice(0, 10) };
  });
}

interface SearchSlot {
  date: string;
  court: string;
  kickoffTime: string;
  start: number;
  end: number;
  slotMinutes: number;
  durationMinutes: number;
}

function dateOrdinal(date: string): number {
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(timestamp)) throw new Error("Tanggal jadwal tidak valid.");
  return Math.floor(timestamp / 60_000);
}

function ordinalDate(ordinal: number): string {
  return new Date(Math.floor(ordinal / 1440) * 86_400_000).toISOString().slice(0, 10);
}

function absoluteTime(date: string, time: string): number {
  return dateOrdinal(date) + timeToMinutes(time);
}

function searchSlotConflicts(
  slot: SearchSlot,
  fixture: SchedulingFixture,
  assigned: readonly ScheduledFixture[],
  existing: readonly ExistingScheduleMatch[],
  minimumRestMinutes: number,
): boolean {
  const teams = new Set([fixture.homeTeamId, fixture.awayTeamId]);
  const overlaps = (start: number, end: number) => slot.start < end && slot.end > start;

  if (assigned.some((match) => match.court === slot.court
    && overlaps(absoluteTime(match.date, match.kickoffTime), absoluteTime(match.date, match.kickoffTime) + match.durationMinutes))) {
    return true;
  }
  if (existing.some((match) => match.court === slot.court
    && overlaps(absoluteTime(match.date, match.kickoffTime), absoluteTime(match.date, match.kickoffTime) + match.durationMinutes))) {
    return true;
  }

  const restConflicts = (start: number, end: number, homeTeamId: string | null, awayTeamId: string | null) => {
    if (!teams.has(homeTeamId ?? "") && !teams.has(awayTeamId ?? "")) return false;
    return slot.start < end + minimumRestMinutes && slot.end + minimumRestMinutes > start;
  };

  return assigned.some((match) => restConflicts(
    absoluteTime(match.date, match.kickoffTime),
    absoluteTime(match.date, match.kickoffTime) + match.durationMinutes,
    match.homeTeamId,
    match.awayTeamId,
  )) || existing.some((match) => restConflicts(
    absoluteTime(match.date, match.kickoffTime),
    absoluteTime(match.date, match.kickoffTime) + match.durationMinutes,
    match.homeTeamId,
    match.awayTeamId,
  ));
}

export function validateMultiFieldSchedule(
  fixtures: readonly SchedulingFixture[],
  schedule: readonly ScheduledFixture[],
  minimumRestMinutes: number,
  existingMatches: readonly ExistingScheduleMatch[] = [],
): string[] {
  const errors: string[] = [];
  const fixtureById = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
  const scheduledIds = schedule.map((match) => match.matchId);
  if (schedule.length !== fixtures.length || new Set(scheduledIds).size !== scheduledIds.length
    || fixtures.some((fixture) => !scheduledIds.includes(fixture.id))) {
    errors.push("Setiap pertandingan harus dijadwalkan tepat satu kali.");
  }

  for (const [index, match] of schedule.entries()) {
    const fixture = fixtureById.get(match.matchId);
    if (!fixture || fixture.homeTeamId !== match.homeTeamId || fixture.awayTeamId !== match.awayTeamId
      || match.durationMinutes !== (fixture.durationMinutes ?? match.durationMinutes)) {
      errors.push(`Identitas tim tidak sesuai untuk pertandingan ${match.matchId}.`);
      continue;
    }
    const slot: SearchSlot = {
      date: match.date,
      court: match.court,
      kickoffTime: match.kickoffTime,
      start: absoluteTime(match.date, match.kickoffTime),
      end: absoluteTime(match.date, match.kickoffTime) + match.durationMinutes,
      slotMinutes: match.slotMinutes,
      durationMinutes: match.durationMinutes,
    };
    if (searchSlotConflicts(slot, fixture, schedule.slice(0, index), existingMatches, minimumRestMinutes)) {
      errors.push(`Konflik waktu, lapangan, atau istirahat pada pertandingan ${match.matchId}.`);
    }
  }

  return errors;
}

export function generateMultiFieldSchedule(
  fixtures: readonly SchedulingFixture[],
  config: SchedulerConfig,
  options: MultiFieldSchedulerOptions = {},
): ScheduledFixture[] {
  if (fixtures.length === 0) return [];
  if (!config.startDate || !config.courts.length) throw new Error("Tanggal mulai dan minimal satu lapangan diperlukan.");
  if (!Number.isInteger(config.matchesPerDayLimit) || config.matchesPerDayLimit < 1) {
    throw new Error("Batas pertandingan per hari harus positif.");
  }
  const restMinutes = options.minimumRestMinutes ?? config.breakMinutes;
  if (!Number.isInteger(restMinutes) || restMinutes < 0) throw new Error("Waktu istirahat minimum tidak valid.");

  const fixtureIds = new Set(fixtures.map((fixture) => fixture.id));
  if (fixtureIds.size !== fixtures.length) throw new Error("ID pertandingan harus unik.");
  if (fixtures.some((fixture) => !fixture.id || !fixture.homeTeamId || !fixture.awayTeamId
    || fixture.homeTeamId === fixture.awayTeamId
    || !Number.isInteger(fixture.durationMinutes ?? config.matchDurationMinutes)
    || (fixture.durationMinutes ?? config.matchDurationMinutes) <= 0)) {
    throw new Error("Data pertandingan atau durasi tidak valid.");
  }

  const startMinute = timeToMinutes(config.dailyStartTime);
  const endMinute = timeToMinutes(config.endTime);
  if (endMinute <= startMinute) throw new Error("Jam selesai harus setelah jam mulai.");
  const durations = fixtures.map((fixture) => fixture.durationMinutes ?? config.matchDurationMinutes);
  const step = options.timeStepMinutes ?? Math.min(...durations);
  if (!Number.isInteger(step) || step <= 0) throw new Error("Interval slot harus positif.");
  const startDay = dateOrdinal(config.startDate);
  const dailySlotCount = Math.max(0, Math.floor((endMinute - startMinute - Math.min(...durations)) / step) + 1);
  if (dailySlotCount === 0) throw new Error("Jam operasional tidak cukup untuk satu pertandingan.");
  const estimatedDays = Math.ceil(fixtures.length / (config.courts.length * dailySlotCount)) * 3;
  const endDate = options.endDate ?? ordinalDate(startDay + 1440 * Math.min(90, Math.max(30, estimatedDays)));
  if (endDate < config.startDate) throw new Error("Tanggal selesai jadwal harus pada atau setelah tanggal mulai.");
  const endDay = dateOrdinal(endDate);

  const candidatesByFixture = new Map<string, SearchSlot[]>();
  const allCandidates: SearchSlot[] = [];
  for (let day = startDay; day <= endDay; day += 1440) {
    const date = ordinalDate(day);
    for (let minute = startMinute; minute + Math.min(...durations) <= endMinute; minute += step) {
      for (const court of config.courts) {
        allCandidates.push({
          date,
          court,
          kickoffTime: minutesToTime(minute),
          start: day + minute,
          end: day + minute,
          slotMinutes: minute,
          durationMinutes: 0,
        });
      }
    }
  }

  for (const fixture of fixtures) {
    const duration = fixture.durationMinutes ?? config.matchDurationMinutes;
    candidatesByFixture.set(fixture.id, allCandidates
      .filter((slot) => slot.slotMinutes + duration <= endMinute)
      .map((slot) => ({ ...slot, end: slot.start + duration, durationMinutes: duration })));
  }

  const conflictDegree = (fixture: SchedulingFixture) => fixtures.reduce((count, other) =>
    count + Number(other.id !== fixture.id && (
      other.homeTeamId === fixture.homeTeamId || other.awayTeamId === fixture.homeTeamId
      || other.homeTeamId === fixture.awayTeamId || other.awayTeamId === fixture.awayTeamId
    )), 0);
  const orderedFixtures = [...fixtures].sort((left, right) =>
    conflictDegree(right) - conflictDegree(left) || left.id.localeCompare(right.id));
  const assigned: ScheduledFixture[] = [];
  const matchesPerDay = new Map<string, number>();
  let bestSchedule: ScheduledFixture[] | null = null;
  let bestFinish = Number.POSITIVE_INFINITY;
  let bestTotalStart = Number.POSITIVE_INFINITY;

  const makeAssignment = (fixture: SchedulingFixture, slot: SearchSlot): ScheduledFixture => ({
    matchId: fixture.id,
    homeTeamId: fixture.homeTeamId,
    awayTeamId: fixture.awayTeamId,
    date: slot.date,
    court: slot.court,
    kickoffTime: slot.kickoffTime,
    slotMinutes: slot.slotMinutes,
    durationMinutes: slot.durationMinutes,
  });

  const findFinish = (schedule: readonly ScheduledFixture[]) => Math.max(...schedule.map((match) =>
    absoluteTime(match.date, match.kickoffTime) + match.durationMinutes));
  const placeable = (fixture: SchedulingFixture, slot: SearchSlot) =>
    (matchesPerDay.get(slot.date) ?? 0) < config.matchesPerDayLimit
    && !searchSlotConflicts(slot, fixture, assigned, options.existingMatches ?? [], restMinutes);

  for (const fixture of orderedFixtures) {
    const slot = (candidatesByFixture.get(fixture.id) ?? []).find((candidate) => placeable(fixture, candidate));
    if (!slot) break;
    assigned.push(makeAssignment(fixture, slot));
    matchesPerDay.set(slot.date, (matchesPerDay.get(slot.date) ?? 0) + 1);
  }
  if (assigned.length === fixtures.length) {
    bestSchedule = [...assigned];
    bestFinish = findFinish(bestSchedule);
    bestTotalStart = bestSchedule.reduce((sum, match) => sum + absoluteTime(match.date, match.kickoffTime), 0);
  }

  assigned.length = 0;
  matchesPerDay.clear();
  const searchLimit = options.maxSearchNodes ?? (fixtures.length <= 24 || !bestSchedule ? 20_000 : 0);
  let visitedNodes = 0;
  const search = (index: number, currentFinish: number, totalStart: number) => {
    if (visitedNodes >= searchLimit || currentFinish > bestFinish) return;
    if (index === orderedFixtures.length) {
      if (currentFinish < bestFinish || (currentFinish === bestFinish && totalStart < bestTotalStart)) {
        bestSchedule = [...assigned];
        bestFinish = currentFinish;
        bestTotalStart = totalStart;
      }
      return;
    }

    const fixture = orderedFixtures[index];
    for (const slot of candidatesByFixture.get(fixture.id) ?? []) {
      visitedNodes += 1;
      if (visitedNodes > searchLimit) return;
      if (slot.end > bestFinish || !placeable(fixture, slot)) continue;
      const assignment = makeAssignment(fixture, slot);
      assigned.push(assignment);
      matchesPerDay.set(slot.date, (matchesPerDay.get(slot.date) ?? 0) + 1);
      search(index + 1, Math.max(currentFinish, slot.end), totalStart + slot.start);
      assigned.pop();
      const remaining = (matchesPerDay.get(slot.date) ?? 1) - 1;
      if (remaining === 0) matchesPerDay.delete(slot.date);
      else matchesPerDay.set(slot.date, remaining);
      if (visitedNodes >= searchLimit) return;
    }
  };
  if (searchLimit > 0) search(0, Number.NEGATIVE_INFINITY, 0);

  if (!bestSchedule) throw new Error("Tidak ada jadwal yang memenuhi batas waktu, lapangan, konflik tim, dan waktu istirahat.");
  const result = bestSchedule.sort((left, right) =>
    absoluteTime(left.date, left.kickoffTime) - absoluteTime(right.date, right.kickoffTime)
    || config.courts.indexOf(left.court) - config.courts.indexOf(right.court));
  const validationErrors = validateMultiFieldSchedule(fixtures, result, restMinutes, options.existingMatches);
  if (validationErrors.length) throw new Error(validationErrors.join(" "));
  return result;
}

export function generateSequencedMultiFieldSchedule(
  stages: readonly SequencedFixtureStage[],
  config: SchedulerConfig,
  options: MultiFieldSchedulerOptions = {},
): SequencedScheduledFixture[] {
  const restMinutes = options.minimumRestMinutes ?? config.breakMinutes;
  const scheduled: SequencedScheduledFixture[] = [];
  let stageConfig = config;

  for (const [stageIndex, stage] of stages.entries()) {
    if (!stage.fixtures.length) continue;
    const priorStage = scheduled.filter((match) => match.stageKey !== stage.key);
    const stageExisting = [
      ...(options.existingMatches ?? []),
      ...priorStage.map((match) => ({
        date: match.date,
        kickoffTime: match.kickoffTime,
        court: match.court,
        durationMinutes: match.durationMinutes,
        homeTeamId: null,
        awayTeamId: null,
      })),
    ];
    const stageSchedule = generateMultiFieldSchedule(stage.fixtures, stageConfig, {
      ...options,
      minimumRestMinutes: restMinutes,
      existingMatches: stageExisting,
    });
    scheduled.push(...stageSchedule.map((match) => ({ ...match, stageKey: stage.key })));

    const latestFinish = Math.max(...stageSchedule.map((match) =>
      absoluteTime(match.date, match.kickoffTime) + match.durationMinutes,
    ));
    const nextStart = latestFinish + restMinutes;
    const nextDay = Math.floor(nextStart / 1440) * 1440;
    const nextMinute = nextStart - nextDay;
    const nextStage = stages.slice(stageIndex + 1).find((candidate) => candidate.fixtures.length > 0);
    if (!nextStage) continue;
    const firstDuration = Math.min(...nextStage.fixtures.map((fixture) =>
      fixture.durationMinutes ?? config.matchDurationMinutes,
    ));
    const scheduledOnNextDay = scheduled.filter((match) => ordinalDate(nextDay) === match.date).length;
    const remainingDailyCapacity = config.matchesPerDayLimit - scheduledOnNextDay;
    const nextPhaseFitsDailyCapacity = nextStage.fixtures.length <= remainingDailyCapacity
      || (scheduledOnNextDay === 0 && nextStage.fixtures.length > config.matchesPerDayLimit);
    const canStartSameDay = nextMinute >= timeToMinutes(config.dailyStartTime)
      && nextMinute + firstDuration <= timeToMinutes(config.endTime)
      && nextPhaseFitsDailyCapacity;
    stageConfig = {
      ...config,
      startDate: ordinalDate(nextDay + (canStartSameDay ? 0 : 1440)),
      dailyStartTime: canStartSameDay ? minutesToTime(nextMinute) : config.dailyStartTime,
    };
  }

  const matchCountByDate = new Map<string, number>();
  for (const match of scheduled) {
    const count = (matchCountByDate.get(match.date) ?? 0) + 1;
    if (count > config.matchesPerDayLimit) {
      throw new Error("Batas pertandingan per hari terlampaui antar babak.");
    }
    matchCountByDate.set(match.date, count);
  }

  return scheduled.sort((left, right) =>
    absoluteTime(left.date, left.kickoffTime) - absoluteTime(right.date, right.kickoffTime)
    || config.courts.indexOf(left.court) - config.courts.indexOf(right.court));
}
