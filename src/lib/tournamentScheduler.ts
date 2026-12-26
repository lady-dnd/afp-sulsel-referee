export interface TournamentTeam {
  id: string;
  teamName: string;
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

export interface KnockoutSlot {
  stageType: "QUARTER_FINAL" | "SEMI_FINAL" | "THIRD_PLACE" | "FINAL";
  homePlaceholder: string;
  awayPlaceholder: string;
}

function teamOrigin(team: TournamentTeam): string | null {
  return team.schoolId ?? team.originRegencyId ?? team.afkRegencyId ?? team.clubId;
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
    groups[String.fromCharCode(65 + index)] = [];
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

  for (let index = 0; index < groupNames.length; index += 2) {
    const first = groupNames[index];
    const second = groupNames[index + 1];
    if (!second) break;
    slots.push({
      stageType: "QUARTER_FINAL",
      homePlaceholder: `Juara Grup ${first}`,
      awayPlaceholder: `Runner-up Grup ${second}`,
    });
    slots.push({
      stageType: "QUARTER_FINAL",
      homePlaceholder: `Juara Grup ${second}`,
      awayPlaceholder: `Runner-up Grup ${first}`,
    });
  }

  return slots;
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) throw new Error("Format waktu tidak valid.");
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
