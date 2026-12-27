import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ClipboardCheck, Loader2, Radio, Trophy } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@/lib/navigation";
import { useEvent } from "@/hooks/useEvents";
import { useEventCategories } from "@/hooks/useEventCategories";
import {
  usePublicMatchCenter,
  type MatchCenterIncident,
  type MatchCenterMatch,
} from "@/hooks/useMatchSheet";

function PublicMatchCenterCard({ eventId, match, categoryName, incidents }: {
  eventId: string;
  match: MatchCenterMatch;
  categoryName: string | null;
  incidents: MatchCenterIncident[];
}) {
  const status = match.status;
  const statusLabel = status === "in_progress"
    ? "LIVE"
    : status === "completed"
      ? "SELESAI"
      : status === "postponed"
        ? "DITUNDA"
        : status === "cancelled" || status === "abandoned"
          ? "DIBATALKAN"
          : "JADWAL";
  const teamA = incidents.filter((incident) => incident.team === "team_a");
  const teamB = incidents.filter((incident) => incident.team === "team_b");

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-3">
          <span className={`rounded-sm px-2 py-1 text-xs font-semibold ${status === "in_progress" ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground"}`}>
            {status === "in_progress" && <Radio className="mr-1 inline h-3 w-3" />}{statusLabel}
          </span>
          <span className="text-xs text-muted-foreground">Laga {match.match_number}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          <p className="font-semibold">{match.team_a_name}</p>
          <p className="font-mono text-3xl font-bold">{match.score_a} : {match.score_b}</p>
          <p className="font-semibold">{match.team_b_name}</p>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          {new Date(`${match.match_date}T00:00:00`).toLocaleDateString("id-ID", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })} · {match.kickoff_time.slice(0, 5)} · {categoryName ?? "Kategori"}
        </p>
        <Button size="sm" variant="outline" asChild>
          <Link to={`/events/${eventId}/matches/${match.id}`}>
            <ClipboardCheck className="mr-2 h-4 w-4" />Check-in &amp; Match Sheet
          </Link>
        </Button>
        <div className="grid gap-3 sm:grid-cols-2">
          {[{ label: match.team_a_name, incidents: teamA }, { label: match.team_b_name, incidents: teamB }].map((team) => (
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
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const event = useEvent(eventId);
  const matches = usePublicMatchCenter(eventId);
  const categories = useEventCategories(eventId);
  const categoryNameById = new Map((categories.data ?? []).map((category) => [category.id, category.name]));
  const incidentsByMatch = new Map<string, MatchCenterIncident[]>();
  for (const incident of matches.data?.incidents ?? []) {
    const matchIncidents = incidentsByMatch.get(incident.match_id) ?? [];
    matchIncidents.push(incident);
    incidentsByMatch.set(incident.match_id, matchIncidents);
  }
  const filteredMatches = (matches.data?.matches ?? []).filter((match) => {
    const matchesStatus = statusFilter === "all"
      || (statusFilter === "live" && match.status === "in_progress")
      || (statusFilter === "scheduled" && ["scheduled", "postponed"].includes(match.status))
      || (statusFilter === "completed" && match.status === "completed");
    return matchesStatus
      && (categoryFilter === "all" || match.category_id === categoryFilter)
      && (!dateFilter || match.match_date === dateFilter);
  });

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
        <Tabs value={statusFilter} onValueChange={setStatusFilter}>
          <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-3">
            <TabsList className="grid h-auto grid-cols-2 sm:grid-cols-4">
              <TabsTrigger value="all">Semua</TabsTrigger>
              <TabsTrigger value="live">Live</TabsTrigger>
              <TabsTrigger value="scheduled">Jadwal</TabsTrigger>
              <TabsTrigger value="completed">Selesai</TabsTrigger>
            </TabsList>
            <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-[minmax(180px,1fr)_160px]">
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger aria-label="Filter kategori">
                  <SelectValue placeholder="Semua kategori" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua kategori</SelectItem>
                  {(categories.data ?? []).map((category) => (
                    <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                aria-label="Filter tanggal pertandingan"
                type="date"
                value={dateFilter}
                onChange={(changeEvent) => setDateFilter(changeEvent.target.value)}
              />
            </div>
          </div>
          {matches.isLoading ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : matches.isError ? (
            <p className="mt-4 rounded-md border p-5 text-sm text-destructive">
              Gagal memuat data Match Center.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {filteredMatches.map((match) => (
                <PublicMatchCenterCard
                  key={match.id}
                  eventId={eventId}
                  match={match}
                  categoryName={match.category_id ? categoryNameById.get(match.category_id) ?? null : null}
                  incidents={incidentsByMatch.get(match.id) ?? []}
                />
              ))}
              {filteredMatches.length === 0 && (
                <p className="rounded-md border p-5 text-sm text-muted-foreground">
                  {statusFilter === "live"
                    ? "Belum ada pertandingan yang sedang berlangsung."
                    : matches.data?.matches.length === 0
                      ? "Belum ada jadwal pertandingan."
                      : "Tidak ada pertandingan yang sesuai dengan filter."}
                </p>
              )}
            </div>
          )}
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
