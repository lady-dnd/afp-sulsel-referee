import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  calculateAccumulatedCards,
  filterEligibleRoster,
  validateLineupCounts,
  type LineupPlayer,
  type RosterPlayer,
} from "@/lib/matchLineupEligibility";

const starter = (
  playerId: string,
  jerseyNumber: number,
  position: LineupPlayer["position"] = "ANKER",
): LineupPlayer => ({
  player_id: playerId,
  jersey_number: jerseyNumber,
  position,
  lineup_role: "STARTER",
});

describe("match lineup validation", () => {
  it("rejects fewer than five starters and missing GK", () => {
    const result = validateLineupCounts([starter("p1", 1, "ANKER")], []);
    expect(result.is_valid).toBe(false);
    expect(result.errors).toContain("Tepat 5 pemain starter diperlukan.");
    expect(result.errors).toContain("Starting lineup wajib memiliki tepat 1 penjaga gawang (GK).");
  });

  it("rejects duplicate jersey numbers", () => {
    const result = validateLineupCounts([
      starter("p1", 10, "GK"),
      starter("p2", 10, "ANKER"),
      starter("p3", 11),
      starter("p4", 12),
      starter("p5", 13),
    ], []);
    expect(result.is_valid).toBe(false);
    expect(result.errors).toContain("Nomor punggung tidak boleh duplikat dalam satu tim.");
  });

  it("accepts exactly five starters with one GK and up to nine substitutes", () => {
    const result = validateLineupCounts([
      starter("p1", 1, "GK"),
      starter("p2", 2),
      starter("p3", 3),
      starter("p4", 4),
      starter("p5", 5),
    ], Array.from({ length: 9 }, (_, index) => ({
      player_id: `sub-${index + 1}`,
      jersey_number: index + 6,
      position: index === 0 ? "GK" : "ANKER",
      lineup_role: "SUBSTITUTE" as const,
    })));
    expect(result.is_valid).toBe(true);
  });
});

const rosterPlayer: RosterPlayer = {
  id: "roster-1",
  player_id: "player-1",
  jersey_number: 10,
  position: "ANKER",
  screening_status: "ELIGIBLE",
};

describe("card fine eligibility", () => {
  it("blocks a player with an unpaid fine", () => {
    const result = filterEligibleRoster(
      [rosterPlayer],
      [{ player_id: "player-1", payment_status: "UNPAID", fine_amount: 25000 }],
      [],
    );
    expect(result[0].is_eligible).toBe(false);
    expect(result[0].status_badge).toBe("UNPAID_FINE");
  });

  it("opens eligibility after fine settlement", () => {
    const result = filterEligibleRoster(
      [rosterPlayer],
      [{ player_id: "player-1", payment_status: "PAID", fine_amount: 25000 }],
      [],
    );
    expect(result[0].is_eligible).toBe(true);
    expect(result[0].status_badge).toBe("READY");
  });
});

describe("automatic fine trigger and accumulated cards", () => {
  it("defines yellow and red fine trigger values", () => {
    const migration = fs.readFileSync(
      path.join(process.cwd(), "database/migrations/0026_match_roster_and_card_fines.sql"),
      "utf8",
    );
    expect(migration).toContain("NEW.incident_type_code IN ('yellow_card', 'red_card')");
    expect(migration).toContain("COALESCE(v_yellow_fine, 25000)");
    expect(migration).toContain("COALESCE(v_red_fine, 50000)");
    expect(migration).toContain("v_fine_amount, 'UNPAID'");
  });

  it("counts yellow and red cards per player", () => {
    const result = calculateAccumulatedCards([
      { player_id: "player-1", incident_type_code: "yellow_card" },
      { player_id: "player-1", incident_type_code: "yellow_card" },
      { player_id: "player-1", incident_type_code: "red_card" },
      { player_id: "player-2", incident_type_code: "yellow_card" },
    ], "player-1");
    expect(result).toEqual({ yellow_cards: 2, red_cards: 1 });
  });
});
