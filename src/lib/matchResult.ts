export type MatchOutcome = "WIN" | "DRAW" | "LOSS";

export function getMatchOutcome(scoreFor: number, scoreAgainst: number): MatchOutcome {
  if (scoreFor > scoreAgainst) return "WIN";
  if (scoreFor < scoreAgainst) return "LOSS";
  return "DRAW";
}

export function formatSideScore(
  side: "home" | "away",
  scoreA: number,
  scoreB: number,
): { scoreFor: number; scoreAgainst: number } {
  return side === "home"
    ? { scoreFor: scoreA, scoreAgainst: scoreB }
    : { scoreFor: scoreB, scoreAgainst: scoreA };
}
