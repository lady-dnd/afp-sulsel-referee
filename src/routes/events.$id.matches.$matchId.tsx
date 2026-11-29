import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Flag,
  Loader2,
  ShieldAlert,
  Trophy,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEvent } from "@/hooks/useEvents";
import {
  useAddMatchIncident,
  useMatchSheet,
  useUpdateMatchStatus,
  type MatchSheet,
} from "@/hooks/useMatchSheet";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessAssignRefereesForEvent } from "@/lib/eventPermissions";
import { type MatchIncidentType, validateMatchIncident } from "@/lib/matchSheet";
import { Link, useParams } from "@/lib/navigation";

const incidentActions: { type: MatchIncidentType; label: string; icon: typeof Trophy }[] = [
  { type: "goal", label: "Gol", icon: Trophy },
  { type: "yellow_card", label: "Kartu Kuning", icon: Flag },
  { type: "red_card", label: "Kartu Merah", icon: ShieldAlert },
  { type: "foul_accumulated", label: "Pelanggaran", icon: Flag },
];

function officialDisplay(official: MatchSheet["referee_1"]) {
  if (!official) return "Belum ditentukan";
  return official.license_level
    ? `${official.full_name} · ${official.license_level}`
    : official.full_name;
}

function DigitalMatchSheet() {
  const { id: eventId, matchId } = useParams();
  const { user, role, roles, kabupatenKotaId } = useAuth();
  const { data: event } = useEvent(eventId);
  const { data: match, isLoading, error, refetch } = useMatchSheet(matchId);
  const updateStatus = useUpdateMatchStatus();
  const addIncident = useAddMatchIncident();
  const [now, setNow] = useState(Date.now());
  const [activeIncident, setActiveIncident] = useState<MatchIncidentType | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<"team_a" | "team_b">("team_a");
  const [minute, setMinute] = useState("0");
  const [playerNumber, setPlayerNumber] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (match?.status !== "in_progress") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [match?.started_at, match?.status]);

  if (isLoading) {
    return (
      <AppLayout title="Digital Match Sheet">
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin" />
        </div>
      </AppLayout>
    );
  }

  if (error || !match || match.event_id !== eventId) {
    return (
      <AppLayout title="Digital Match Sheet">
        <div className="mx-auto max-w-xl p-6 text-center">
          <p className="text-muted-foreground">
            Lembar pertandingan tidak ditemukan atau gagal dimuat.
          </p>
          {error && (
            <Button className="mt-4" variant="outline" onClick={() => void refetch()}>
              Coba lagi
            </Button>
          )}
        </div>
      </AppLayout>
    );
  }

  const isAssignedReferee = Boolean(
    user &&
    roles.includes("wasit") &&
    [match.referee_1_id, match.referee_2_id, match.referee_3_id, match.timekeeper_id].includes(
      user.id,
    ),
  );
  const canOperate =
    isAssignedReferee ||
    Boolean(event && canAccessAssignRefereesForEvent(role, kabupatenKotaId, event));
  const isLocked = match.status === "completed" || match.status === "abandoned";
  const isInProgress = match.status === "in_progress";
  const timerEnd = isInProgress ? now : match.ended_at ? new Date(match.ended_at).getTime() : now;
  const elapsedSeconds = match.started_at
    ? Math.max(0, Math.floor((timerEnd - new Date(match.started_at).getTime()) / 1000))
    : 0;
  const formattedTime = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:${String(elapsedSeconds % 60).padStart(2, "0")}`;
  const teamAFouls = match.incidents.filter(
    (incident) =>
      incident.incident_type === "foul_accumulated" && incident.team_name === match.team_a_name,
  ).length;
  const teamBFouls = match.incidents.filter(
    (incident) =>
      incident.incident_type === "foul_accumulated" && incident.team_name === match.team_b_name,
  ).length;

  const startMatch = async () => {
    try {
      await updateStatus.mutateAsync({ eventId, matchId, status: "in_progress" });
      toast.success("Pertandingan dimulai");
    } catch (statusError) {
      toast.error(
        statusError instanceof Error ? statusError.message : "Status pertandingan gagal diperbarui",
      );
    }
  };

  const finalizeMatch = async () => {
    if (!window.confirm("Finalisasi akan mengunci skor dan log kejadian. Lanjutkan?")) return;
    try {
      await updateStatus.mutateAsync({ eventId, matchId, status: "completed" });
      setActiveIncident(null);
      toast.success("Pertandingan difinalisasi dan lembar dikunci");
    } catch (statusError) {
      toast.error(
        statusError instanceof Error ? statusError.message : "Pertandingan gagal difinalisasi",
      );
    }
  };

  const submitIncident = async (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    if (!activeIncident) return;
    const teamName = selectedTeam === "team_a" ? match.team_a_name : match.team_b_name;
    const input = {
      minute: Number(minute),
      teamName,
      playerNumber,
      incidentType: activeIncident,
      description,
    };
    const validationError = validateMatchIncident(input);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    try {
      await addIncident.mutateAsync({ eventId, matchId, ...input, incidentType: activeIncident });
      setActiveIncident(null);
      setPlayerNumber("");
      setDescription("");
      toast.success("Kejadian tercatat");
    } catch (incidentError) {
      toast.error(
        incidentError instanceof Error ? incidentError.message : "Kejadian gagal dicatat",
      );
    }
  };

  return (
    <AppLayout title="Digital Match Sheet">
      <div className="mx-auto max-w-5xl space-y-5 p-4 pb-10 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/events/$id/" params={{ id: eventId }}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Detail Event
            </Link>
          </Button>
          <div className="text-right text-sm text-muted-foreground">
            <p>Pertandingan {match.match_number}</p>
            <p>
              {new Date(`${match.match_date}T00:00:00`).toLocaleDateString("id-ID", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}{" "}
              · {match.kickoff_time.slice(0, 5)}
              {match.venue_court ? ` · ${match.venue_court}` : ""}
            </p>
          </div>
        </div>

        <Card className="overflow-hidden border-0 bg-zinc-950 text-white shadow-lg">
          <CardContent className="p-0">
            <div className="grid grid-cols-3 items-center gap-2 px-4 py-8 sm:px-8 sm:py-10">
              <div className="text-center">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-emerald-300">
                  Team A
                </p>
                <p className="text-lg font-semibold leading-tight sm:text-2xl">
                  {match.team_a_name}
                </p>
                <p className="mt-3 text-sm text-zinc-400">
                  Pelanggaran <span className="font-bold text-white">{teamAFouls}</span>
                </p>
              </div>
              <div className="text-center">
                <div
                  className="flex items-center justify-center gap-2 font-mono text-5xl font-bold tabular-nums sm:gap-4 sm:text-7xl"
                  aria-label={`${match.score_team_a} banding ${match.score_team_b}`}
                >
                  <span>{match.score_team_a}</span>
                  <span className="text-zinc-600">:</span>
                  <span>{match.score_team_b}</span>
                </div>
                <div className="mt-4 inline-flex items-center gap-2 rounded-sm bg-zinc-800 px-3 py-1.5 font-mono text-sm text-zinc-200">
                  <Clock3 className="h-4 w-4" />
                  {formattedTime}
                </div>
              </div>
              <div className="text-center">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-rose-300">
                  Team B
                </p>
                <p className="text-lg font-semibold leading-tight sm:text-2xl">
                  {match.team_b_name}
                </p>
                <p className="mt-3 text-sm text-zinc-400">
                  Pelanggaran <span className="font-bold text-white">{teamBFouls}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 px-4 py-3 sm:px-8">
              <span className="text-sm capitalize text-zinc-300">
                Status: {match.status.replaceAll("_", " ")}
              </span>
              {canOperate && match.status === "scheduled" && (
                <Button onClick={() => void startMatch()} disabled={updateStatus.isPending}>
                  {updateStatus.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Clock3 className="mr-2 h-4 w-4" />
                  )}
                  Mulai Pertandingan
                </Button>
              )}
              {match.status === "completed" && (
                <span className="inline-flex items-center gap-2 text-sm text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Terkunci
                </span>
              )}
              {match.status === "abandoned" && (
                <span className="text-sm text-amber-300">Pertandingan dihentikan</span>
              )}
            </div>
          </CardContent>
        </Card>

        {!canOperate && !isLocked && (
          <p className="text-sm text-muted-foreground">
            Mode baca saja. Hanya petugas yang ditugaskan atau admin event yang dapat mengisi lembar
            ini.
          </p>
        )}

        {canOperate && isInProgress && (
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Catat Kejadian</h2>
                <div className="flex gap-2" role="group" aria-label="Pilih tim">
                  <Button
                    type="button"
                    size="sm"
                    variant={selectedTeam === "team_a" ? "default" : "outline"}
                    onClick={() => setSelectedTeam("team_a")}
                  >
                    {match.team_a_name}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={selectedTeam === "team_b" ? "default" : "outline"}
                    onClick={() => setSelectedTeam("team_b")}
                  >
                    {match.team_b_name}
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {incidentActions.map(({ type, label, icon: Icon }) => (
                  <Button
                    key={type}
                    type="button"
                    variant={activeIncident === type ? "default" : "outline"}
                    className="h-auto min-h-12 justify-start px-3"
                    onClick={() => {
                      setActiveIncident((current) => (current === type ? null : type));
                      if (match.started_at)
                        setMinute(
                          String(
                            Math.floor((Date.now() - new Date(match.started_at).getTime()) / 60000),
                          ),
                        );
                    }}
                  >
                    <Icon className="mr-2 h-4 w-4 shrink-0" />
                    {label}
                  </Button>
                ))}
              </div>
              {activeIncident && (
                <form
                  onSubmit={submitIncident}
                  className="grid gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="incident-minute">Menit</Label>
                    <Input
                      id="incident-minute"
                      type="number"
                      min="0"
                      max="120"
                      step="1"
                      value={minute}
                      onChange={(inputEvent) => setMinute(inputEvent.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="player-number">Nomor pemain</Label>
                    <Input
                      id="player-number"
                      value={playerNumber}
                      onChange={(inputEvent) => setPlayerNumber(inputEvent.target.value)}
                      maxLength={12}
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="incident-description">Keterangan</Label>
                    <Input
                      id="incident-description"
                      value={description}
                      onChange={(inputEvent) => setDescription(inputEvent.target.value)}
                      maxLength={500}
                    />
                  </div>
                  <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
                    <Button type="submit" disabled={addIncident.isPending}>
                      {addIncident.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Simpan Kejadian
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setActiveIncident(null)}>
                      Batal
                    </Button>
                  </div>
                </form>
              )}
              <div className="flex justify-end border-t pt-4">
                <Button
                  variant="destructive"
                  onClick={() => void finalizeMatch()}
                  disabled={updateStatus.isPending}
                >
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Finalisasi Pertandingan &amp; Kunci Match Sheet
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-5 lg:grid-cols-[1fr_0.85fr]">
          <section className="space-y-3">
            <h2 className="font-semibold">Log Pertandingan</h2>
            {match.incidents.length === 0 ? (
              <p className="rounded-md border p-5 text-sm text-muted-foreground">
                Belum ada kejadian yang tercatat.
              </p>
            ) : (
              <div className="divide-y rounded-md border">
                {match.incidents.map((incident) => {
                  const action = incidentActions.find(
                    (item) => item.type === incident.incident_type,
                  );
                  const Icon = action?.icon ?? Flag;
                  return (
                    <div className="flex items-start gap-3 p-3" key={incident.id}>
                      <div className="mt-0.5 rounded-sm bg-muted p-2">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-medium">
                            {action?.label ?? incident.incident_type} · {incident.team_name}
                          </p>
                          <span className="font-mono text-sm tabular-nums">
                            {incident.minute}&prime;
                          </span>
                        </div>
                        {(incident.player_number || incident.description) && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            {incident.player_number ? `#${incident.player_number}` : ""}
                            {incident.player_number && incident.description ? " · " : ""}
                            {incident.description}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold">Perangkat Pertandingan</h2>
            <Card>
              <CardContent className="divide-y p-0">
                {(
                  [
                    ["Wasit 1", match.referee_1],
                    ["Wasit 2", match.referee_2],
                    ["Wasit 3", match.referee_3],
                    ["Timekeeper", match.timekeeper],
                  ] as const
                ).map(([label, official]) => (
                  <div className="flex items-start gap-3 p-3" key={label}>
                    <UserRound className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p className="text-sm font-medium">{officialDisplay(official)}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
            {match.match_notes && (
              <p className="text-sm text-muted-foreground">Catatan: {match.match_notes}</p>
            )}
            {isLocked && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="h-4 w-4" />
                Lembar pertandingan tidak dapat diubah.
              </p>
            )}
          </section>
        </div>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/matches/$matchId")({
  ssr: false,
  head: () => ({ meta: [{ title: "Digital Match Sheet — AFP Sulsel" }] }),
  component: DigitalMatchSheet,
});
