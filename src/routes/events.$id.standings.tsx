import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Printer, Share2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "@/lib/navigation";
import { useEvent } from "@/hooks/useEvents";
import { useEventCategories } from "@/hooks/useEventCategories";
import { supabase } from "@/integrations/supabase/client";
import { useSearchParams } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import { useOrganizationTeams } from "@/hooks/useOrganizationTeams";
import {
  useTournamentDiscipline,
  useTournamentStandings,
  useTournamentTopScorers,
} from "@/hooks/useTournamentStandings";

function TournamentStandingsPage() {
  const { id: eventId = "" } = Route.useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ["standings", "scorers", "fairplay", "schedule", "bracket"].includes(searchParams.get("tab") ?? "")
    ? (searchParams.get("tab") ?? "standings")
    : "standings";
  const [activeTab, setActiveTab] = useState(initialTab);
  useEffect(() => {
    const tab = searchParams.get("tab") ?? "";
    if (["standings", "scorers", "fairplay", "schedule", "bracket"].includes(tab)) setActiveTab(tab);
  }, [searchParams]);
  const { data: event } = useEvent(eventId);
  const categories = useEventCategories(eventId);
  const [categoryId, setCategoryId] = useState("");
  const standings = useTournamentStandings(eventId, categoryId || undefined);
  const topScorers = useTournamentTopScorers(eventId, categoryId || undefined, 25);
  const fairPlay = useTournamentDiscipline(eventId, categoryId || undefined);
  const { user } = useAuth();
  const summary = useMyOrganizationSummary();
  const entityType = summary.data?.entity_type;
  const entityId = summary.data?.entity_id;
  const organizationTeams = useOrganizationTeams(entityType, entityId);
  const schedule = useQuery({
    queryKey: ["participant-event-schedule", user?.id, eventId, categoryId],
    enabled: Boolean(user?.id && eventId),
    queryFn: async () => {
      let query = supabase
        .from("event_matches")
        .select("id,category_id,group_name,stage_round,stage_type,match_number,status,status_code,match_date,kickoff_time,venue_court,team_a_name,team_b_name,home_team_id,away_team_id,score_a,score_b")
        .eq("event_id", eventId)
        .order("match_date", { ascending: true });
      if (categoryId) query = query.eq("category_id", categoryId);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });

  const sharePage = async () => {
    try {
      await navigator.share?.({ title: event?.name ?? "Klasemen Turnamen", url: window.location.href });
    } catch {
      await navigator.clipboard?.writeText(window.location.href);
      toast.success("Tautan klasemen disalin");
    }
  };

  const selectedCategory = categories.data?.find((category) => category.id === categoryId);

  return (
    <AppLayout title="Klasemen & Top Scorer">
      <div className="mx-auto max-w-6xl space-y-5 p-4 pb-10 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Button variant="ghost" size="sm" asChild>
              <Link to={`/events/${eventId}`}>
                <ArrowLeft className="mr-2 h-4 w-4" />Kembali ke Event
              </Link>
            </Button>
            <h1 className="mt-3 text-2xl font-semibold">{event?.name ?? "Turnamen"}</h1>
            <p className="text-sm text-muted-foreground">
              {selectedCategory?.name ?? "Seluruh kategori"}
            </p>
          </div>
          <div className="flex max-w-full flex-wrap gap-2 [&_button]:min-h-11">
            <Button variant="outline" size="sm" onClick={() => void sharePage()}>
              <Share2 className="mr-2 h-4 w-4" />Bagikan
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to={`/events/${eventId}/certificates`}>E-Sertifikat</Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" />Cetak
            </Button>
          </div>
        </div>

        <div className="w-full max-w-sm">
          <Select value={categoryId || "ALL"} onValueChange={(value) => setCategoryId(value === "ALL" ? "" : value)}>
            <SelectTrigger><SelectValue placeholder="Seluruh kategori" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Seluruh kategori</SelectItem>
              {(categories.data ?? []).map((category) => (
                <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {categories.isLoading && <p role="status" className="mt-2 text-sm text-muted-foreground">Memuat kategori...</p>}
          {categories.isError && <p role="alert" className="mt-2 text-sm text-destructive">Kategori gagal dimuat. Coba muat ulang halaman.</p>}
          {!categories.isLoading && !categories.isError && categories.data?.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Event ini belum memiliki kategori.</p>}
        </div>

        <Tabs value={activeTab} onValueChange={(tab) => {
          setActiveTab(tab);
          const next = new URLSearchParams(searchParams);
          if (tab === "standings") next.delete("tab"); else next.set("tab", tab);
          setSearchParams(next, { replace: true });
        }}>
          <TabsList scrollable>
            <TabsTrigger value="standings">Klasemen Grup</TabsTrigger>
            <TabsTrigger value="scorers">Top Scorer</TabsTrigger>
            <TabsTrigger value="fairplay">Fair Play &amp; Disiplin</TabsTrigger>
            <TabsTrigger value="schedule">Jadwal Tim</TabsTrigger>
            <TabsTrigger value="bracket">Bagan / Bracket</TabsTrigger>
          </TabsList>

          <TabsContent value="standings" className="mt-4 space-y-4">
            {(standings.data ?? []).length === 0 ? (
              <Card><CardContent className="p-5 text-sm text-muted-foreground">Belum ada data klasemen.</CardContent></Card>
            ) : (
              [...new Set((standings.data ?? []).map((row) => row.groupName))].map((groupName) => (
                <Card key={groupName}>
                  <CardContent className="p-0">
                    <div className="border-b px-4 py-3 font-semibold">{groupName.startsWith("Grup ") ? groupName : `Grup ${groupName}`}</div>
                    <div className="divide-y sm:hidden">
                      <div className="grid grid-cols-[2rem_minmax(0,1fr)_2rem_2rem_2.5rem] gap-1 px-3 py-2 text-xs text-muted-foreground"><span>Pos</span><span>Tim</span><span>Main</span><span>SG</span><span>Poin</span></div>
                      {(standings.data ?? []).filter((row) => row.groupName === groupName).map((row) => <details key={row.teamId} className="group">
                        <summary className="grid min-h-12 cursor-pointer list-none grid-cols-[2rem_minmax(0,1fr)_2rem_2rem_2.5rem] items-center gap-1 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-ring">
                          <span className={row.rank <= 2 ? "font-semibold text-success" : "text-muted-foreground"}>{row.rank}</span><span className="min-w-0 break-words font-medium">{row.teamName}</span><span>{row.played}</span><span>{row.goalDifference}</span><span className="font-bold text-primary">{row.points}</span>
                        </summary>
                        <dl className="grid grid-cols-3 gap-2 bg-muted/30 px-3 py-3 text-xs">{[["Menang", row.won], ["Seri", row.drawn], ["Kalah", row.lost], ["Gol Masuk", row.goalsFor], ["Gol Kebobolan", row.goalsAgainst], ["Selisih Gol", row.goalDifference]].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>
                      </details>)}
                    </div>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full text-sm">
                        <thead className="border-b text-center text-muted-foreground">
                          <tr>
                            <th className="p-3 text-left">Pos</th><th className="p-3 text-left">Tim</th>
                            <th className="p-3">MN</th><th className="p-3">M</th><th className="p-3">S</th><th className="p-3">K</th>
                            <th className="p-3">GM</th><th className="p-3">GK</th><th className="p-3">SG</th><th className="p-3">Poin</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(standings.data ?? []).filter((row) => row.groupName === groupName).map((row) => (
                            <tr key={row.teamId} className="border-b last:border-0 text-center">
                              <td className="p-3 text-left">
                                {row.rank <= 2 && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-success" />}{row.rank}
                              </td>
                              <td className="p-3 text-left font-medium">{row.teamName}</td>
                              <td className="p-3">{row.played}</td><td className="p-3">{row.won}</td>
                              <td className="p-3">{row.drawn}</td><td className="p-3">{row.lost}</td>
                              <td className="p-3">{row.goalsFor}</td><td className="p-3">{row.goalsAgainst}</td>
                              <td className="p-3">{row.goalDifference}</td><td className="p-3 font-semibold">{row.points}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          <TabsContent value="scorers" className="mt-4">
            <Card>
              <CardContent className="divide-y p-0">
                {(topScorers.data ?? []).map((scorer) => (
                  <div key={scorer.playerId} className="flex items-center gap-3 p-4">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${scorer.rank === 1 ? "bg-warning text-warning-foreground" : scorer.rank === 2 ? "bg-secondary text-secondary-foreground" : scorer.rank === 3 ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                      {scorer.rank <= 3 ? <Trophy className="h-4 w-4" /> : scorer.rank}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-medium">#{scorer.jerseyNumber ?? "-"} {scorer.fullName}</p>
                      <p className="text-xs text-muted-foreground">{scorer.teamName} · {scorer.penaltyGoals} gol penalti</p>
                    </div>
                    <div className="text-right"><p className="text-xl font-semibold">{scorer.totalGoals}</p><p className="text-xs text-muted-foreground">gol</p></div>
                  </div>
                ))}
                {(topScorers.data ?? []).length === 0 && <p className="p-5 text-sm text-muted-foreground">Belum ada pencetak gol.</p>}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="schedule" className="mt-4">
            <Card>
              <CardContent className="p-0">
                {schedule.isLoading ? (
                  <p className="p-5 text-sm text-muted-foreground">Memuat jadwal tim...</p>
                ) : (() => {
                  const teamIds = new Set((organizationTeams.data ?? [])
                    .filter((team) => team.event_id === eventId)
                    .map((team) => team.team_id));
                  const teamNames = new Set((organizationTeams.data ?? [])
                    .filter((team) => team.event_id === eventId)
                    .map((team) => team.team_name));
                  const rows = (schedule.data ?? []).filter((match) =>
                    teamIds.has(match.home_team_id as string) || teamIds.has(match.away_team_id as string)
                    || teamNames.has(match.team_a_name as string) || teamNames.has(match.team_b_name as string)
                  );
                  return rows.length === 0 ? (
                    <p className="p-5 text-sm text-muted-foreground">Belum ada jadwal untuk tim organisasi ini.</p>
                  ) : (
                    <div className="divide-y">
                      {rows.map((match) => (
                        <div key={match.id} className="grid gap-2 p-4 sm:grid-cols-[11rem_1fr_auto]">
                          <div className="text-sm text-muted-foreground">
                            {match.match_date ? `${match.match_date}${match.kickoff_time ? ` · ${match.kickoff_time}` : ""}` : "Waktu belum ditetapkan"}
                            {match.venue_court ? ` · ${match.venue_court}` : ""}
                          </div>
                          <div>
                            <p className="font-medium">{match.team_a_name ?? "Tim A"} vs {match.team_b_name ?? "Tim B"}</p>
                            <p className="text-xs text-muted-foreground">{match.stage_round ?? match.group_name ?? "Pertandingan"} · {match.status ?? match.status_code}{(match.status_code === "completed" || match.status === "completed") ? ` · Skor ${match.score_a ?? 0} : ${match.score_b ?? 0}` : ""}</p>
                          </div>
                          <Button size="sm" variant="outline" asChild>
                            <Link to={`/events/${eventId}/matches/${match.id}/dsp`}>Kelola DSP</Link>
                          </Button>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="bracket" className="mt-4">
            <Card>
              <CardContent className="p-0">
                {(() => {
                  const bracketRows = (schedule.data ?? []).filter((match) =>
                    !match.group_name || /round|semi|final|gugur|knock|quarter/i.test(String(match.stage_round ?? match.stage_type ?? ""))
                  );
                  return bracketRows.length === 0 ? (
                    <p className="p-5 text-sm text-muted-foreground">Belum ada bagan gugur atau hasil posisi final.</p>
                  ) : (
                    <div className="divide-y">
                      {bracketRows.map((match) => (
                        <div key={match.id} className="flex items-center justify-between gap-3 p-4">
                          <div><p className="font-medium">{match.team_a_name ?? "Peserta A"} vs {match.team_b_name ?? "Peserta B"}</p><p className="text-xs text-muted-foreground">{match.stage_round ?? match.stage_type ?? "Babak gugur"}</p></div>
                          <p className="font-semibold">{match.score_a ?? "-"} : {match.score_b ?? "-"}</p>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="fairplay" className="mt-4">
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">Tim</th><th className="p-3">Kartu Kuning</th><th className="p-3">Kartu Merah</th><th className="p-3">Poin Penalti</th></tr></thead>
                    <tbody>
                      {(fairPlay.data ?? []).map((row) => (
                        <tr key={row.teamId} className="border-b last:border-0"><td className="p-3 font-medium">{row.teamName}</td><td className="p-3">{row.yellowCards}</td><td className="p-3">{row.redCards}</td><td className="p-3 font-semibold">{row.fairPlayPoints}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/standings")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Klasemen & Top Scorer — AFP Sulsel" },
    { name: "description", content: "Klasemen grup, pencetak gol, dan disiplin tim turnamen futsal." },
    { property: "og:title", content: "Klasemen & Top Scorer — AFP Sulsel" },
    { property: "og:description", content: "Klasemen grup, pencetak gol, dan disiplin tim turnamen futsal." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: TournamentStandingsPage,
});
