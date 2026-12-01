import { useState } from "react";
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
import { useTournamentCategories } from "@/hooks/useTournamentTeams";
import {
  useTournamentDiscipline,
  useTournamentStandings,
  useTournamentTopScorers,
} from "@/hooks/useTournamentStandings";

function TournamentStandingsPage() {
  const { id: eventId = "" } = Route.useParams();
  const { data: event } = useEvent(eventId);
  const categories = useTournamentCategories(eventId);
  const [categoryId, setCategoryId] = useState("");
  const standings = useTournamentStandings(eventId, categoryId || undefined);
  const topScorers = useTournamentTopScorers(eventId, categoryId || undefined, 25);
  const fairPlay = useTournamentDiscipline(eventId, categoryId || undefined);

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
          <div className="flex gap-2">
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
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger><SelectValue placeholder="Seluruh kategori" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Seluruh kategori</SelectItem>
              {(categories.data ?? []).map((category) => (
                <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Tabs defaultValue="standings">
          <TabsList className="grid h-auto w-full grid-cols-3">
            <TabsTrigger value="standings">Klasemen Grup</TabsTrigger>
            <TabsTrigger value="scorers">Top Scorer</TabsTrigger>
            <TabsTrigger value="fairplay">Fair Play &amp; Disiplin</TabsTrigger>
          </TabsList>

          <TabsContent value="standings" className="mt-4 space-y-4">
            {(standings.data ?? []).length === 0 ? (
              <Card><CardContent className="p-5 text-sm text-muted-foreground">Belum ada data klasemen.</CardContent></Card>
            ) : (
              [...new Set((standings.data ?? []).map((row) => row.groupName))].map((groupName) => (
                <Card key={groupName}>
                  <CardContent className="p-0">
                    <div className="border-b px-4 py-3 font-semibold">Grup {groupName}</div>
                    <div className="overflow-x-auto">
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
                    <div className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold ${scorer.rank === 1 ? "bg-yellow-400 text-black" : scorer.rank === 2 ? "bg-gray-300 text-black" : scorer.rank === 3 ? "bg-amber-700 text-white" : "bg-muted"}`}>
                      {scorer.rank <= 3 ? <Trophy className="h-4 w-4" /> : scorer.rank}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">#{scorer.jerseyNumber ?? "-"} {scorer.fullName}</p>
                      <p className="text-xs text-muted-foreground">{scorer.teamName} · {scorer.penaltyGoals} gol penalti</p>
                    </div>
                    <div className="text-right"><p className="text-xl font-semibold">{scorer.totalGoals}</p><p className="text-xs text-muted-foreground">gol</p></div>
                  </div>
                ))}
                {(topScorers.data ?? []).length === 0 && <p className="p-5 text-sm text-muted-foreground">Belum ada pencetak gol.</p>}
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
  head: () => ({ meta: [{ title: "Klasemen & Top Scorer — AFP Sulsel" }] }),
  component: TournamentStandingsPage,
});
