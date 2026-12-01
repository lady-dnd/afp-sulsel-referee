import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Radio, Trophy } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@/lib/navigation";
import { useEvent } from "@/hooks/useEvents";
import { useEventMatches, useMatchSheet } from "@/hooks/useMatchSheet";

function PublicMatchCenterCard({ matchId, teamAName, teamBName }: { matchId: string; teamAName: string; teamBName: string }) {
  const sheet = useMatchSheet(matchId);
  const match = sheet.data;
  const status = match?.status ?? "scheduled";
  const statusLabel = status === "in_progress" ? "LIVE" : status === "completed" ? "SELESAI" : "JADWAL";
  const teamA = match?.incidents.filter((incident) => incident.team === "team_a") ?? [];
  const teamB = match?.incidents.filter((incident) => incident.team === "team_b") ?? [];

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-3">
          <span className={`rounded-sm px-2 py-1 text-xs font-semibold ${status === "in_progress" ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground"}`}>
            {status === "in_progress" && <Radio className="mr-1 inline h-3 w-3" />}{statusLabel}
          </span>
          <span className="text-xs text-muted-foreground">{match?.match_number ? `Laga ${match.match_number}` : "Pertandingan"}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          <p className="font-semibold">{teamAName}</p>
          <p className="font-mono text-3xl font-bold">{match?.score_a ?? 0} : {match?.score_b ?? 0}</p>
          <p className="font-semibold">{teamBName}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {[{ label: teamAName, incidents: teamA }, { label: teamBName, incidents: teamB }].map((team) => (
            <div key={team.label} className="rounded-md border border-border p-3">
              <p className="mb-2 text-sm font-semibold">{team.label}</p>
              <div className="space-y-1">
                {team.incidents.slice(0, 5).map((incident) => (
                  <p key={incident.id} className="text-xs text-muted-foreground">
                    {incident.minute}' · {incident.player_name ?? "Pemain"} · {incident.incident_type_code}
                  </p>
                ))}
                {team.incidents.length === 0 && <p className="text-xs text-muted-foreground">Belum ada timeline insiden.</p>}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PublicMatchCenter() {
  const { id: eventId = "" } = Route.useParams();
  const event = useEvent(eventId);
  const matches = useEventMatches(eventId);

  return (
    <AppLayout title="Match Center">
      <div className="mx-auto max-w-5xl space-y-5 p-4 pb-10 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Button variant="ghost" size="sm" asChild><Link to={`/events/${eventId}`}><ArrowLeft className="mr-2 h-4 w-4" />Kembali</Link></Button>
            <h1 className="mt-3 text-2xl font-semibold">{event.data?.name ?? "Match Center"}</h1>
          </div>
          <Button variant="outline" asChild><Link to={`/events/${eventId}/standings`}><Trophy className="mr-2 h-4 w-4" />Klasemen</Link></Button>
        </div>
        <Tabs defaultValue="all">
          <TabsList><TabsTrigger value="all">Semua Laga</TabsTrigger><TabsTrigger value="live">Live</TabsTrigger></TabsList>
          <TabsContent value="all" className="mt-4 space-y-3">
            {(matches.data ?? []).map((match) => (
              <PublicMatchCenterCard key={match.id} matchId={match.id} teamAName={match.team_a_name} teamBName={match.team_b_name} />
            ))}
            {(matches.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Belum ada jadwal pertandingan.</p>}
          </TabsContent>
          <TabsContent value="live" className="mt-4 space-y-3">
            {(matches.data ?? []).filter((match) => match.status === "in_progress").map((match) => (
              <PublicMatchCenterCard key={match.id} matchId={match.id} teamAName={match.team_a_name} teamBName={match.team_b_name} />
            ))}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/match-center")({
  ssr: false,
  head: () => ({ meta: [{ title: "Match Center — AFP Sulsel" }] }),
  component: PublicMatchCenter,
});
