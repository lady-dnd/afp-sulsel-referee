import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Flag,
  Loader2,
  Printer,
  ShieldAlert,
  Timer,
  Trophy,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEvent } from "@/hooks/useEvents";
import {
  useAddMatchIncident,
  useMatchSheet,
  useUpdateMatchPeriod,
  useUpdateMatchStatus,
  type MatchSheet,
} from "@/hooks/useMatchSheet";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessAssignRefereesForEvent } from "@/lib/eventPermissions";
import {
  calculateMatchScore,
  countAccumulatedFouls,
  getMaximumIncidentMinute,
  isMatchSheetLocked,
  type MatchIncidentType,
  type MatchPeriod,
  validateMatchIncident,
} from "@/lib/matchSheet";
import { Link, useParams } from "@/lib/navigation";
import { invokeServerTask } from "@/lib/server-tasks";

const incidentActions: { type: MatchIncidentType; label: string; icon: typeof Trophy }[] = [
  { type: "goal", label: "Gol", icon: Trophy },
  { type: "own_goal", label: "Gol bunuh diri", icon: Flag },
  { type: "penalty_goal", label: "Gol penalti", icon: Trophy },
  { type: "yellow_card", label: "Kartu Kuning", icon: Flag },
  { type: "red_card", label: "Kartu Merah", icon: ShieldAlert },
  { type: "foul", label: "Pelanggaran", icon: Flag },
  { type: "timeout", label: "Timeout", icon: Timer },
];

const periodLabels: Record<MatchPeriod, string> = {
  half_1: "Babak 1",
  half_2: "Babak 2",
  extra_time_1: "Perpanjangan 1",
  extra_time_2: "Perpanjangan 2",
  penalty_shootout: "Adu Penalti",
};

function officialDisplay(official: MatchSheet["referee_1"]) {
  if (!official) return "Belum ditentukan";
  return official.license_level
    ? `${official.full_name} · ${official.license_level}`
    : official.full_name;
}

function DigitalMatchSheet() {
  const { id: eventId = "", matchId = "" } = useParams();
  const { user, role, roles, kabupatenKotaId } = useAuth();
  const { data: event } = useEvent(eventId);
  const { data: match, isLoading, error, refetch } = useMatchSheet(matchId);
  const updateStatus = useUpdateMatchStatus();
  const updatePeriod = useUpdateMatchPeriod();
  const addIncident = useAddMatchIncident();
  const [now, setNow] = useState(Date.now());
  const [activeIncident, setActiveIncident] = useState<MatchIncidentType | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<"team_a" | "team_b">("team_a");
  const [minute, setMinute] = useState("0");
  const [playerNumber, setPlayerNumber] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [description, setDescription] = useState("");
  const [finalNotes, setFinalNotes] = useState("");
  const [isFinalizing, setIsFinalizing] = useState(false);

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
  const isLeadReferee = Boolean(user && roles.includes("wasit") && match.referee_1_id === user.id);
  const isEventAdmin = Boolean(
    event && canAccessAssignRefereesForEvent(role, kabupatenKotaId, event),
  );
  const canFinalize = isLeadReferee || isEventAdmin;
  const canAssessMatch =
    match.status === "completed" &&
    roles.some((assignedRole) =>
      ["evaluator", "admin_provinsi", "admin_kab_kota"].includes(assignedRole),
    );
  const isLocked = isMatchSheetLocked(match);
  const isInProgress = match.status === "in_progress";
  const timerEnd = isInProgress ? now : match.ended_at ? new Date(match.ended_at).getTime() : now;
  const elapsedSeconds = match.started_at
    ? Math.max(0, Math.floor((timerEnd - new Date(match.started_at).getTime()) / 1000))
    : 0;
  const formattedTime = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:${String(elapsedSeconds % 60).padStart(2, "0")}`;
  const domainIncidents = match.incidents.map((incident) => ({
    team: incident.team,
    period: incident.period,
    incident_type: incident.incident_type_code,
  }));
  const score = calculateMatchScore(domainIncidents);
  const firstHalfScore = calculateMatchScore(
    domainIncidents.filter((incident) => incident.period === "half_1"),
  );
  const secondHalfScore = calculateMatchScore(
    domainIncidents.filter((incident) => incident.period === "half_2"),
  );
  const fouls = countAccumulatedFouls(domainIncidents, match.current_period);
  const recentPlayers = Array.from(
    new Map(
      match.incidents
        .slice()
        .reverse()
        .filter(
          (incident) =>
            incident.team === selectedTeam && (incident.player_number || incident.player_name),
        )
        .map((incident) => [
          `${incident.player_number ?? ""}:${incident.player_name ?? ""}`,
          { number: incident.player_number ?? "", name: incident.player_name ?? "" },
        ]),
    ).values(),
  ).slice(0, 6);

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
    if (!canFinalize) return;
    if (!window.confirm("Finalisasi akan mengunci skor dan log kejadian. Lanjutkan?")) return;
    setIsFinalizing(true);
    try {
      const { error: finalizeError } = await invokeServerTask("finalize-match-sheet", {
        body: { matchId, notes: finalNotes },
      });
      if (finalizeError) throw finalizeError;
      setActiveIncident(null);
      await refetch();
      toast.success("Pertandingan difinalisasi dan lembar dikunci");
    } catch (statusError) {
      toast.error(
        statusError instanceof Error ? statusError.message : "Pertandingan gagal difinalisasi",
      );
    } finally {
      setIsFinalizing(false);
    }
  };

  const submitIncident = async (formEvent: FormEvent<HTMLFormElement>) => {
    formEvent.preventDefault();
    if (!activeIncident || !user) return;
    const teamName = selectedTeam === "team_a" ? match.team_a_name : match.team_b_name;
    const input = {
      minute: Number(minute),
      teamName,
      team: selectedTeam,
      playerNumber,
      playerName,
      period: match.current_period,
      incidentType: activeIncident,
      description,
      recordedBy: user.id,
    };
    const validationError = validateMatchIncident({
      ...input,
      existingIncidents: domainIncidents,
    });
    if (validationError) {
      toast.error(validationError);
      return;
    }
    try {
      await addIncident.mutateAsync({ eventId, matchId, ...input, incidentType: activeIncident });
      setActiveIncident(null);
      setPlayerNumber("");
      setPlayerName("");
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
            <Link to={`/events/${eventId}`}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Detail Event
            </Link>
          </Button>
          <div className="text-right text-sm text-muted-foreground">
            <p>Pertandingan {match.match_number}</p>
            {match.stage_round && <p>{match.stage_round}</p>}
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
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" />
            Cetak Lembar Pertandingan
          </Button>
          {canAssessMatch && (
            <Button asChild>
              <Link to={`/referee-assessments/new?matchId=${encodeURIComponent(match.id)}`}>
                <ClipboardCheck className="mr-2 h-4 w-4" />
                Evaluasi Kinerja Wasit
              </Link>
            </Button>
          )}
        </div>

        <Card className="overflow-hidden border-0 bg-primary text-primary-foreground shadow-lg">
          <CardContent className="p-0">
            <div className="grid grid-cols-3 items-center gap-2 px-4 py-8 sm:px-8 sm:py-10">
              <div className="text-center">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary-foreground/75">
                  Tim A
                </p>
                <p className="text-lg font-semibold leading-tight sm:text-2xl">
                  {match.team_a_name}
                </p>
                <span className={`mt-3 inline-flex min-h-8 items-center gap-1 rounded-sm px-2 py-1 text-sm font-semibold ${fouls.warningA ? "bg-destructive text-destructive-foreground" : "bg-primary-foreground/15 text-primary-foreground"}`}>
                  Foul {fouls.foulsA} / babak
                </span>
                {fouls.foulsA >= 6 && (
                  <p className="mt-1 text-xs text-destructive-foreground">Tendangan bebas kedua (10 m)</p>
                )}
              </div>
              <div className="text-center">
                <div
                  className="flex items-center justify-center gap-2 font-mono text-5xl font-bold tabular-nums sm:gap-4 sm:text-7xl"
                  aria-label={`${score.scoreA} banding ${score.scoreB}`}
                >
                  <span>{score.scoreA}</span>
                  <span className="text-primary-foreground/50">:</span>
                  <span>{score.scoreB}</span>
                </div>
                <div className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-sm bg-primary-foreground/15 px-3 py-1.5 font-mono text-sm text-primary-foreground">
                  <Clock3 className="h-4 w-4" />
                  {formattedTime}
                </div>
              </div>
              <div className="text-center">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary-foreground/75">
                  Tim B
                </p>
                <p className="text-lg font-semibold leading-tight sm:text-2xl">
                  {match.team_b_name}
                </p>
                <span className={`mt-3 inline-flex min-h-8 items-center gap-1 rounded-sm px-2 py-1 text-sm font-semibold ${fouls.warningB ? "bg-destructive text-destructive-foreground" : "bg-primary-foreground/15 text-primary-foreground"}`}>
                  Foul {fouls.foulsB} / babak
                </span>
                {fouls.foulsB >= 6 && (
                  <p className="mt-1 text-xs text-destructive-foreground">Tendangan bebas kedua (10 m)</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-primary-foreground/20 px-4 py-3 sm:px-8">
              <span className="text-sm capitalize text-primary-foreground/80">
                {periodLabels[match.current_period]} ·{" "}
                {match.status === "scheduled"
                  ? "Dijadwalkan"
                  : match.status === "in_progress"
                    ? "Berlangsung"
                    : match.status === "completed"
                      ? "Selesai"
                      : match.status}
              </span>
              {canOperate && !isLocked && (
                <select
                  aria-label="Babak pertandingan"
                  className="h-11 rounded-sm border border-primary-foreground/30 bg-primary px-2 text-sm text-primary-foreground"
                  value={match.current_period}
                  disabled={updatePeriod.isPending}
                  onChange={(changeEvent) => {
                    void updatePeriod
                      .mutateAsync({ matchId, period: changeEvent.target.value as MatchPeriod })
                      .then(() => toast.success("Babak diperbarui"))
                      .catch(() => toast.error("Babak gagal diperbarui"));
                  }}
                >
                  {Object.entries(periodLabels).map(([period, label]) => (
                    <option key={period} value={period}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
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
                    className="min-h-11"
                    variant={selectedTeam === "team_a" ? "default" : "outline"}
                    onClick={() => setSelectedTeam("team_a")}
                  >
                    {match.team_a_name}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11"
                    variant={selectedTeam === "team_b" ? "default" : "outline"}
                    onClick={() => setSelectedTeam("team_b")}
                  >
                    {match.team_b_name}
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {incidentActions.map(({ type, label, icon: Icon }) => (
                  <Button
                    key={type}
                    type="button"
                    variant={activeIncident === type ? "default" : "outline"}
                    className="h-auto min-h-12 justify-start px-3"
                    onClick={() => {
                      setActiveIncident((current) => (current === type ? null : type));
                    }}
                    disabled={type === "timeout" && match.incidents.some(
                      (incident) =>
                        incident.team === selectedTeam &&
                        incident.period === match.current_period &&
                        incident.incident_type_code === "timeout",
                    )}
                  >
                    <Icon className="mr-2 h-4 w-4 shrink-0" />
                    {label}
                  </Button>
                ))}
              </div>
              {activeIncident && (
                <Dialog
                  open
                  onOpenChange={(open) => {
                    if (!open) setActiveIncident(null);
                  }}
                >
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>
                        {incidentActions.find((item) => item.type === activeIncident)?.label} ·{" "}
                        {selectedTeam === "team_a" ? match.team_a_name : match.team_b_name}
                      </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={submitIncident} className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2 sm:col-span-2">
                        <Label>Pilih tim</Label>
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            type="button"
                            variant={selectedTeam === "team_a" ? "default" : "outline"}
                            className="min-h-11"
                            onClick={() => setSelectedTeam("team_a")}
                          >
                            {match.team_a_name}
                          </Button>
                          <Button
                            type="button"
                            variant={selectedTeam === "team_b" ? "default" : "outline"}
                            className="min-h-11"
                            onClick={() => setSelectedTeam("team_b")}
                          >
                            {match.team_b_name}
                          </Button>
                        </div>
                      </div>
                      {recentPlayers.length > 0 && (
                        <div className="space-y-2 sm:col-span-2">
                          <Label>Pemain terbaru untuk {selectedTeam === "team_a" ? match.team_a_name : match.team_b_name}</Label>
                          <div className="flex flex-wrap gap-2">
                            {recentPlayers.map((player) => (
                              <Button
                                key={`${player.number}:${player.name}`}
                                type="button"
                                size="sm"
                                variant="outline"
                                className="min-h-10"
                                onClick={() => {
                                  setPlayerNumber(player.number);
                                  setPlayerName(player.name);
                                }}
                              >
                                {player.number ? `#${player.number}` : "Pemain"}
                                {player.name ? ` ${player.name}` : ""}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="incident-minute">Menit</Label>
                        <Input
                          id="incident-minute"
                          type="number"
                          min="0"
                          max={getMaximumIncidentMinute(match.current_period)}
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
                      <div className="space-y-1.5">
                        <Label htmlFor="player-name">Nama pemain</Label>
                        <Input
                          id="player-name"
                          value={playerName}
                          onChange={(inputEvent) => setPlayerName(inputEvent.target.value)}
                          maxLength={120}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="incident-description">Keterangan</Label>
                        <Input
                          id="incident-description"
                          value={description}
                          onChange={(inputEvent) => setDescription(inputEvent.target.value)}
                          maxLength={500}
                        />
                      </div>
                      <div className="flex justify-end gap-2 sm:col-span-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setActiveIncident(null)}
                        >
                          Batal
                        </Button>
                        <Button type="submit" disabled={addIncident.isPending}>
                          {addIncident.isPending && (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          )}
                          Simpan Kejadian
                        </Button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
              )}
              {canFinalize && (
                <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-end sm:justify-between">
                  <div className="w-full space-y-1.5 sm:max-w-md">
                    <Label htmlFor="final-notes">Catatan final</Label>
                    <Input
                      id="final-notes"
                      value={finalNotes}
                      onChange={(inputEvent) => setFinalNotes(inputEvent.target.value)}
                      maxLength={2000}
                    />
                  </div>
                  <Button
                    variant="destructive"
                    onClick={() => void finalizeMatch()}
                    disabled={isFinalizing}
                  >
                    {isFinalizing ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                    )}
                    Finalisasi Pertandingan
                  </Button>
                </div>
              )}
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
                    (item) => item.type === incident.incident_type_code,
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
                            {action?.label ?? incident.incident_type_code} · {incident.team_name}
                          </p>
                          <span className="font-mono text-sm tabular-nums">
                            {periodLabels[incident.period]} · {incident.minute}&prime;
                          </span>
                        </div>
                        {(incident.player_number || incident.player_name || incident.notes) && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            {incident.player_number ? `#${incident.player_number}` : ""}
                            {incident.player_number && incident.player_name ? " " : ""}
                            {incident.player_name ?? ""}
                            {(incident.player_number || incident.player_name) && incident.notes
                              ? " · "
                              : ""}
                            {incident.notes}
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
                    ["Pengawas Pertandingan", match.match_commissioner],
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
      <section className="official-match-print" aria-label="Lembar pertandingan untuk dicetak">
        <header className="match-print-header">
          <p>AFP SULAWESI SELATAN</p>
          <h1>LEMBAR PERTANDINGAN FUTSAL</h1>
          <span>{event?.name ?? "Kompetisi"}</span>
        </header>
        <table className="match-print-details">
          <tbody>
            <tr>
              <th>Pertandingan</th>
              <td>
                {match.match_number}
                {match.stage_round ? ` · ${match.stage_round}` : ""}
              </td>
              <th>Lapangan</th>
              <td>{match.venue_court || "-"}</td>
            </tr>
            <tr>
              <th>Tanggal</th>
              <td>{new Date(`${match.match_date}T00:00:00`).toLocaleDateString("id-ID")}</td>
              <th>Kick-off</th>
              <td>{match.kickoff_time.slice(0, 5)}</td>
            </tr>
            <tr>
              <th>Babak</th>
              <td>{periodLabels[match.current_period]}</td>
              <th>Status</th>
              <td>{match.status}</td>
            </tr>
          </tbody>
        </table>
        <div className="match-print-score">
          <div>
            <strong>{match.team_a_name}</strong>
            <b>{score.scoreA}</b>
          </div>
          <span>VS</span>
          <div>
            <strong>{match.team_b_name}</strong>
            <b>{score.scoreB}</b>
          </div>
        </div>
        <h2>Skor per Babak</h2>
        <table className="match-print-period-scores">
          <thead>
            <tr>
              <th>Tim</th>
              <th>Babak 1</th>
              <th>Babak 2</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>{match.team_a_name}</th>
              <td>{firstHalfScore.scoreA}</td>
              <td>{secondHalfScore.scoreA}</td>
              <td>{score.scoreA}</td>
            </tr>
            <tr>
              <th>{match.team_b_name}</th>
              <td>{firstHalfScore.scoreB}</td>
              <td>{secondHalfScore.scoreB}</td>
              <td>{score.scoreB}</td>
            </tr>
          </tbody>
        </table>
        <h2>Catatan Kejadian</h2>
        <table className="match-print-incidents">
          <thead>
            <tr>
              <th>Menit</th>
              <th>Babak</th>
              <th>Kejadian</th>
              <th>Tim / Pemain</th>
              <th>Catatan</th>
            </tr>
          </thead>
          <tbody>
            {match.incidents.map((incident) => (
              <tr key={incident.id}>
                <td>{incident.minute}&prime;</td>
                <td>{periodLabels[incident.period]}</td>
                <td>
                  {incidentActions.find((item) => item.type === incident.incident_type_code)
                    ?.label ?? incident.incident_type_code}
                </td>
                <td>
                  {incident.team_name}
                  {incident.player_number ? ` · #${incident.player_number}` : ""}
                  {incident.player_name ? ` ${incident.player_name}` : ""}
                </td>
                <td>{incident.notes || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="match-print-signatures">
          {(
            [
              ["Wasit 1", match.referee_1],
              ["Wasit 2", match.referee_2],
              ["Pengawas Pertandingan", match.match_commissioner],
            ] as const
          ).map(([label, official]) => (
            <div key={label}>
              <strong>{label}</strong>
              <span>{officialDisplay(official)}</span>
              <div />
              <small>Tanda tangan</small>
            </div>
          ))}
        </div>
      </section>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/matches/$matchId")({
  ssr: false,
  head: () => ({ meta: [{ title: "Digital Match Sheet — AFP Sulsel" }] }),
  component: DigitalMatchSheet,
});
