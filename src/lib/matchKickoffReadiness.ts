export interface KickoffCheckinRow {
  team_side: "team_a" | "team_b";
  dsp_status: "STARTER" | "SUBSTITUTE" | null;
  checked_in_at: string | null;
  checkin_phase?: "PRE_MATCH" | "LATE" | null;
  position: string;
}

export interface TeamKickoffReadiness {
  checkedIn: number;
  goalkeepersCheckedIn: number;
  isReady: boolean;
}

export function getMatchKickoffReadiness(rows: KickoffCheckinRow[]) {
  const teamReadiness = (teamSide: KickoffCheckinRow["team_side"]): TeamKickoffReadiness => {
    const checkedInRows = rows.filter(
      (row) => row.team_side === teamSide && row.dsp_status !== null
        && row.checked_in_at && row.checkin_phase !== "LATE",
    );
    const goalkeepersCheckedIn = checkedInRows.filter(
      (row) => row.dsp_status === "STARTER" && row.position.toUpperCase() === "GK",
    ).length;

    return {
      checkedIn: checkedInRows.length,
      goalkeepersCheckedIn,
      isReady: checkedInRows.length >= 5 && goalkeepersCheckedIn >= 1,
    };
  };

  const teamA = teamReadiness("team_a");
  const teamB = teamReadiness("team_b");

  return { teamA, teamB, isReady: teamA.isReady && teamB.isReady };
}