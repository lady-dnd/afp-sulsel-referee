import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  aggregateScreeningStats,
  canFreezeRoster,
  canTransitionPayment,
  validateFinalRoster,
  type FinalRosterPlayer,
  type ScreeningDeskTeam,
} from "@/lib/tournamentScreeningDesk";

const migration = readFileSync(
  `${process.cwd()}/database/migrations/0040_screening_desk_payment_and_roster_freeze.sql`,
  "utf8",
);

function eligibleRoster(): FinalRosterPlayer[] {
  return Array.from({ length: 10 }, (_unused, index) => ({
    jersey_number: index + 1,
    position: index < 2 ? "GK" : "FLANK",
    is_captain: index === 2,
  }));
}

describe("tournament screening desk", () => {
  it("blocks roster freeze until payment and screening are both confirmed", () => {
    expect(canFreezeRoster({ payment_status: "UNPAID", status: "OFFICIALLY_APPROVED" })).toBe(false);
    expect(canFreezeRoster({ payment_status: "PAID", status: "SUBMITTED" })).toBe(false);
    expect(canFreezeRoster({ payment_status: "WAIVED", status: "SCREENING_PASSED" })).toBe(true);
    expect(migration).toContain("v_team.payment_status NOT IN ('PAID', 'WAIVED')");
    expect(migration).toContain("v_team.status NOT IN ('OFFICIALLY_APPROVED', 'SCREENING_PASSED')");
  });

  it("supports payment review transitions and blocks unpaid states after freeze", () => {
    expect(canTransitionPayment("UNPAID", "PENDING_VERIFICATION")).toBe(true);
    expect(canTransitionPayment("PENDING_VERIFICATION", "PAID")).toBe(true);
    expect(canTransitionPayment("PENDING_VERIFICATION", "WAIVED")).toBe(true);
    expect(canTransitionPayment("PAID", "UNPAID", true)).toBe(false);
  });

  it("aggregates screening, payment, and ready-for-TM metrics", () => {
    const teams: ScreeningDeskTeam[] = [
      { status: "SUBMITTED", payment_status: "UNPAID", roster_locked: false },
      { status: "NEEDS_REVISION", payment_status: "PENDING_VERIFICATION", roster_locked: false },
      { status: "OFFICIALLY_APPROVED", payment_status: "PAID", roster_locked: true },
      { status: "SCREENING_PASSED", payment_status: "WAIVED", roster_locked: true },
    ];
    expect(aggregateScreeningStats(teams)).toEqual({
      total_teams: 4,
      pending_screening: 1,
      needs_revision: 1,
      approved_teams: 1,
      paid_teams: 2,
      unpaid_teams: 2,
      locked_teams: 2,
    });
  });

  it("validates final jersey numbers, goalkeeper minimum, and roster composition", () => {
    expect(validateFinalRoster(eligibleRoster())).toEqual([]);
    const badRoster = eligibleRoster();
    badRoster[0] = { ...badRoster[0], jersey_number: 100, position: "FLANK" };
    badRoster[1] = { ...badRoster[1], jersey_number: 3 };
    expect(validateFinalRoster(badRoster)).toContain("Roster final wajib memiliki minimal dua kiper.");
    expect(validateFinalRoster(badRoster)).toContain("Nomor punggung wajib berada pada rentang 1-99.");
    expect(validateFinalRoster(badRoster)).toContain("Nomor punggung roster final tidak boleh duplikat.");
  });

  it("declares secure RPCs and restrictive writes for frozen rosters", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.verify_team_payment_rpc");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.verify_team_screening_rpc");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.lock_team_roster_rpc");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.get_event_screening_stats_rpc");
    expect(migration.match(/SECURITY DEFINER/g)).toHaveLength(6);
    expect(migration.match(/SET search_path = ''/g)).toHaveLength(6);
    expect(migration).toContain("pg_catalog.date_part('year'");
    expect(migration).toContain("ON public.event_team_rosters AS RESTRICTIVE FOR UPDATE");
    expect(migration).not.toContain("public.regencies");
    expect(migration).not.toContain("pg_catalog.extract");
  });
});