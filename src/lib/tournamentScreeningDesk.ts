export type ScreeningDeskPaymentStatus = "UNPAID" | "PENDING_VERIFICATION" | "PAID" | "WAIVED";
export type ScreeningDeskTeamStatus = "DRAFT" | "SUBMITTED" | "NEEDS_REVISION" | "SCREENING_PASSED" | "OFFICIALLY_APPROVED" | "REJECTED";

export interface ScreeningDeskTeam {
  status: ScreeningDeskTeamStatus;
  payment_status: ScreeningDeskPaymentStatus;
  roster_locked: boolean;
}

export interface ScreeningDeskStats {
  total_teams: number;
  pending_screening: number;
  needs_revision: number;
  approved_teams: number;
  paid_teams: number;
  unpaid_teams: number;
  locked_teams: number;
}

export interface FinalRosterPlayer {
  jersey_number: number;
  position: string;
  is_captain: boolean;
}

export function canFreezeRoster(team: Pick<ScreeningDeskTeam, "status" | "payment_status">): boolean {
  return (team.payment_status === "PAID" || team.payment_status === "WAIVED")
    && (team.status === "OFFICIALLY_APPROVED" || team.status === "SCREENING_PASSED");
}

export function canTransitionPayment(
  current: ScreeningDeskPaymentStatus,
  next: ScreeningDeskPaymentStatus,
  rosterLocked = false,
): boolean {
  if (current === next) return true;
  if (rosterLocked && next !== "PAID" && next !== "WAIVED") return false;
  const transitions: Record<ScreeningDeskPaymentStatus, ScreeningDeskPaymentStatus[]> = {
    UNPAID: ["PENDING_VERIFICATION", "PAID", "WAIVED"],
    PENDING_VERIFICATION: ["UNPAID", "PAID", "WAIVED"],
    PAID: ["UNPAID", "PENDING_VERIFICATION", "WAIVED"],
    WAIVED: ["UNPAID", "PENDING_VERIFICATION", "PAID"],
  };
  return transitions[current].includes(next);
}

export function aggregateScreeningStats(teams: readonly ScreeningDeskTeam[]): ScreeningDeskStats {
  return teams.reduce<ScreeningDeskStats>((stats, team) => ({
    total_teams: stats.total_teams + 1,
    pending_screening: stats.pending_screening + Number(team.status === "SUBMITTED"),
    needs_revision: stats.needs_revision + Number(team.status === "NEEDS_REVISION"),
    approved_teams: stats.approved_teams + Number(team.status === "OFFICIALLY_APPROVED"),
    paid_teams: stats.paid_teams + Number(team.payment_status === "PAID" || team.payment_status === "WAIVED"),
    unpaid_teams: stats.unpaid_teams + Number(team.payment_status === "UNPAID" || team.payment_status === "PENDING_VERIFICATION"),
    locked_teams: stats.locked_teams + Number(team.roster_locked),
  }), {
    total_teams: 0,
    pending_screening: 0,
    needs_revision: 0,
    approved_teams: 0,
    paid_teams: 0,
    unpaid_teams: 0,
    locked_teams: 0,
  });
}

export function calculateAge(birthDate: string, today = new Date()): number | null {
  const parts = birthDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) return null;
  const [birthYear, birthMonth, birthDay] = parts;
  if (!birthYear || !birthMonth || !birthDay) return null;
  let age = today.getFullYear() - birthYear;
  if (today.getMonth() + 1 < birthMonth
    || (today.getMonth() + 1 === birthMonth && today.getDate() < birthDay)) age -= 1;
  return age >= 0 ? age : null;
}

export function validateFinalRoster(roster: readonly FinalRosterPlayer[]): string[] {
  const errors: string[] = [];
  const goalkeepers = roster.filter((player) => player.position === "GK").length;
  const captainCount = roster.filter((player) => player.is_captain).length;
  const jerseyNumbers = roster.map((player) => player.jersey_number);

  if (roster.length < 10 || roster.length > 14) errors.push("Roster final harus berisi 10-14 pemain.");
  if (goalkeepers < 2) errors.push("Roster final wajib memiliki minimal dua kiper.");
  if (captainCount !== 1) errors.push("Roster final wajib memiliki tepat satu kapten.");
  if (jerseyNumbers.some((number) => !Number.isInteger(number) || number < 1 || number > 99)) {
    errors.push("Nomor punggung wajib berada pada rentang 1-99.");
  }
  if (new Set(jerseyNumbers).size !== jerseyNumbers.length) errors.push("Nomor punggung roster final tidak boleh duplikat.");
  return errors;
}