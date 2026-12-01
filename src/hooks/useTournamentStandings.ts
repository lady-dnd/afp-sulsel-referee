import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  calculateGroupStandings,
  calculateTopScorers,
  type FairPlayRow,
  type StandingTeam,
  type StandingMatch,
  type ScorerIncident,
  type ScorerRoster,
  type TeamStanding,
  type TopScorer,
} from "@/lib/tournamentStandings";

interface RpcError {
  message: string;
}

interface QueryResult {
  data: unknown[] | null;
  error: RpcError | null;
}

interface QueryBuilder {
  select(columns: string): QueryBuilder;
  eq(column: string, value: unknown): QueryBuilder;
  in(column: string, values: readonly unknown[]): QueryBuilder;
  then<TResult>(onfulfilled: (value: QueryResult) => TResult): Promise<TResult>;
}

interface RpcClient {
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: RpcError | null }>;
  from(table: string): QueryBuilder;
}

const standingsClient = supabase as unknown as RpcClient;

function fallbackFairPlayRows(
  standings: TeamStanding[],
): FairPlayRow[] {
  return standings.map((standing) => ({
    teamId: standing.teamId,
    teamName: standing.teamName,
    yellowCards: standing.yellowCards,
    redCards: standing.redCards,
    fairPlayPoints: standing.fairPlayPoints,
  }));
}

export function useTournamentStandings(
  eventId: string,
  categoryId?: string,
  groupName?: string,
) {
  return useQuery({
    queryKey: ["tournament-standings", eventId, categoryId ?? null, groupName ?? null],
    enabled: Boolean(eventId),
    queryFn: async (): Promise<TeamStanding[]> => {
      const rpcResult = await standingsClient.rpc("get_tournament_standings_rpc", {
        p_event_id: eventId,
        p_category_id: categoryId ?? null,
        p_group_name: groupName ?? null,
      });
      if (!rpcResult.error && Array.isArray(rpcResult.data)) {
        return rpcResult.data as TeamStanding[];
      }

      const teamsResult = await standingsClient
        .from("event_teams")
        .select("id,team_name,group_name,category_id,status")
        .eq("event_id", eventId);
      const matchesResult = await standingsClient
        .from("event_matches")
        .select("status,status_code,category_id,group_name,team_a_name,team_b_name,home_team_id,away_team_id,score_a,score_b,score_team_a,score_team_b")
        .eq("event_id", eventId);

      const teams = ((teamsResult as unknown as { data: StandingTeam[] | null }).data ?? [])
        .filter((team) => (team as StandingTeam & { status?: string }).status === "OFFICIALLY_APPROVED")
        .filter((team) => !categoryId || ((team as StandingTeam & { category_id?: string }).category_id === categoryId));
      const matches = ((matchesResult as unknown as { data: StandingMatch[] | null }).data ?? [])
        .filter((match) => !categoryId || match.category_id === categoryId);
      return calculateGroupStandings(teams, matches);
    },
  });
}

export function useTournamentTopScorers(
  eventId: string,
  categoryId?: string,
  limit = 25,
) {
  return useQuery({
    queryKey: ["tournament-top-scorers", eventId, categoryId ?? null, limit],
    enabled: Boolean(eventId),
    queryFn: async (): Promise<TopScorer[]> => {
      const rpcResult = await standingsClient.rpc("get_tournament_top_scorers_rpc", {
        p_event_id: eventId,
        p_category_id: categoryId ?? null,
        p_limit: limit,
      });
      if (!rpcResult.error && Array.isArray(rpcResult.data)) {
        return (rpcResult.data as Array<Record<string, unknown>>).map((row) => ({
          playerId: String(row.player_id ?? row.playerId ?? ""),
          fullName: String(row.full_name ?? row.fullName ?? "Pemain"),
          teamId: String(row.team_id ?? row.teamId ?? ""),
          teamName: String(row.team_name ?? row.teamName ?? ""),
          jerseyNumber: typeof (row.jersey_number ?? row.jerseyNumber) === "number"
            ? Number(row.jersey_number ?? row.jerseyNumber)
            : null,
          totalGoals: Number(row.total_goals ?? row.totalGoals ?? 0),
          regularGoals: Number(row.regular_goals ?? row.regularGoals ?? 0),
          penaltyGoals: Number(row.penalty_goals ?? row.penaltyGoals ?? 0),
          rank: Number(row.rank ?? 0),
        }));
      }

      const matchResult = await standingsClient
        .from("event_matches")
        .select("id")
        .eq("event_id", eventId);
      const matchRows = ((matchResult as unknown as { data: Array<{ id: string }> | null }).data ?? []);
      const matchIds = matchRows.map((match) => match.id);

      let incidents: ScorerIncident[] = [];
      if (matchIds.length > 0) {
        const incidentResult = await standingsClient
          .from("match_incidents")
          .select("match_id,player_id,team_id,incident_type_code")
          .in("match_id", matchIds);
        incidents = ((incidentResult as unknown as { data: ScorerIncident[] | null }).data ?? []);
      }

      const teamResult = await standingsClient
        .from("event_teams")
        .select("id,team_name,status")
        .eq("event_id", eventId);
      const teams = ((teamResult as unknown as { data: Array<{ id: string; team_name: string; status: string }> | null }).data ?? [])
        .filter((team) => team.status === "OFFICIALLY_APPROVED");
      const teamIds = teams.map((team) => team.id);

      let rosters: ScorerRoster[] = [];
      if (teamIds.length > 0) {
        const rosterResult = await standingsClient
          .from("event_team_rosters")
          .select("team_id,player_id,jersey_number")
          .in("team_id", teamIds);
        const rosterRows = ((rosterResult as unknown as { data: Array<{ team_id: string; player_id: string; jersey_number: number }> | null }).data ?? []);
        const playerIds = [...new Set(rosterRows.map((row) => row.player_id))];
        let playerNames = new Map<string, string>();
        if (playerIds.length > 0) {
          const playerResult = await standingsClient
            .from("players")
            .select("id,full_name")
            .in("id", playerIds);
          playerNames = new Map(
            ((playerResult as unknown as { data: Array<{ id: string; full_name: string }> | null }).data ?? [])
              .map((player) => [player.id, player.full_name]),
          );
        }
        rosters = rosterRows.map((row) => {
          const team = teams.find((item) => item.id === row.team_id);
          return {
            ...row,
            full_name: playerNames.get(row.player_id) ?? row.player_id,
            team_name: team?.team_name ?? "",
          };
        });
      }

      return calculateTopScorers(incidents, rosters).slice(0, limit);
    },
  });
}

export function useTournamentDiscipline(
  eventId: string,
  categoryId?: string,
) {
  return useQuery({
    queryKey: ["tournament-fairplay", eventId, categoryId ?? null],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const rpcResult = await standingsClient.rpc("get_tournament_fairplay_rpc", {
        p_event_id: eventId,
        p_category_id: categoryId ?? null,
      });
      if (!rpcResult.error && Array.isArray(rpcResult.data)) {
        return (rpcResult.data as Array<Record<string, unknown>>).map((row) => ({
          teamId: String(row.team_id ?? row.teamId ?? ""),
          teamName: String(row.team_name ?? row.teamName ?? ""),
          yellowCards: Number(row.yellow_cards ?? row.yellowCards ?? 0),
          redCards: Number(row.red_cards ?? row.redCards ?? 0),
          fairPlayPoints: Number(row.fair_play_points ?? row.fairPlayPoints ?? 0),
        }));
      }

      return fallbackFairPlayRows([]);
    },
  });
}
