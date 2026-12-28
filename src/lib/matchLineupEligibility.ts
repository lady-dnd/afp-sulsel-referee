export interface LineupPlayer {
  player_id: string;
  jersey_number: number;
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  lineup_role: "STARTER" | "SUBSTITUTE";
  is_captain?: boolean;
}

export interface RosterPlayer {
  id: string;
  player_id: string;
  jersey_number: number;
  is_captain?: boolean;
  full_name?: string;
  position: "GK" | "ANKER" | "FLANK" | "PIVOT" | "ALL_ROUND";
  screening_status: string;
}

export interface PlayerFine {
  player_id: string;
  payment_status: "UNPAID" | "PAID" | "WAIVED";
  fine_amount: number;
}

export interface PlayerSuspension {
  player_id: string;
  code: "RED_CARD_SUSPENSION" | "YELLOW_ACCUMULATION";
  message: string;
}

export interface MatchIncident {
  player_id: string | null;
  incident_type_code: "goal" | "own_goal" | "penalty_goal" | "yellow_card" | "red_card" | "foul" | "timeout" | string;
}

export interface LineupValidationResult {
  is_valid: boolean;
  errors: string[];
}

export interface LineupCaptainPlayer {
  is_captain: boolean;
}

export interface EligibleRosterPlayer extends RosterPlayer {
  is_eligible: boolean;
  status_badge: "READY" | "UNPAID_FINE" | "SUSPENSION";
  status_message: string;
  unpaid_amount: number;
}

export function validateLineupCounts(
  starters: LineupPlayer[],
  subs: LineupPlayer[],
  allPlayers?: LineupCaptainPlayer[],
): LineupValidationResult {
  const errors: string[] = [];

  if (starters.length !== 5) {
    errors.push("Tepat 5 pemain starter diperlukan.");
  }
  if (starters.filter((player) => player.position === "GK").length !== 1) {
    errors.push("Starting lineup wajib memiliki tepat 1 penjaga gawang (GK).");
  }
  if (subs.length > 9) {
    errors.push("Maksimal 9 pemain cadangan diperbolehkan.");
  }
  if (allPlayers) {
    const captainCount = allPlayers.filter((player) => player.is_captain).length;
    if (captainCount !== 1) {
      errors.push("Tepat 1 kapten tim diperlukan.");
    }
  }

  const lineupPlayers = [...starters, ...subs];
  const playerIds = lineupPlayers.map((player) => player.player_id);
  if (new Set(playerIds).size !== playerIds.length) {
    errors.push("Pemain tidak boleh didaftarkan lebih dari satu kali.");
  }

  const jerseyNumbers = lineupPlayers.map((player) => player.jersey_number);
  if (new Set(jerseyNumbers).size !== jerseyNumbers.length) {
    errors.push("Nomor punggung tidak boleh duplikat dalam satu tim.");
  }

  return { is_valid: errors.length === 0, errors };
}

export function filterEligibleRoster(
  roster: RosterPlayer[],
  unpaidFines: PlayerFine[],
  suspensions: PlayerSuspension[],
): EligibleRosterPlayer[] {
  return roster.map((player) => {
    if (player.screening_status !== "ELIGIBLE") {
      return {
        ...player,
        is_eligible: false,
        status_badge: "SUSPENSION" as const,
        status_message: "Tidak lolos screening roster",
        unpaid_amount: 0,
      };
    }

    const unpaid = unpaidFines
      .filter((fine) => fine.player_id === player.player_id && fine.payment_status === "UNPAID")
      .reduce((total, fine) => total + fine.fine_amount, 0);
    if (unpaid > 0) {
      return {
        ...player,
        is_eligible: false,
        status_badge: "UNPAID_FINE" as const,
        status_message: `Denda Rp ${unpaid.toLocaleString("id-ID")} Belum Bayar`,
        unpaid_amount: unpaid,
      };
    }

    const suspension = suspensions.find((item) => item.player_id === player.player_id);
    if (suspension) {
      return {
        ...player,
        is_eligible: false,
        status_badge: "SUSPENSION" as const,
        status_message: suspension.message,
        unpaid_amount: 0,
      };
    }

    return {
      ...player,
      is_eligible: true,
      status_badge: "READY" as const,
      status_message: "Siap Main",
      unpaid_amount: 0,
    };
  });
}

export function calculateAccumulatedCards(
  incidents: MatchIncident[],
  playerId: string,
): { yellow_cards: number; red_cards: number } {
  const playerIncidents = incidents.filter((incident) => incident.player_id === playerId);
  return {
    yellow_cards: playerIncidents.filter((incident) => incident.incident_type_code === "yellow_card").length,
    red_cards: playerIncidents.filter((incident) => incident.incident_type_code === "red_card").length,
  };
}
