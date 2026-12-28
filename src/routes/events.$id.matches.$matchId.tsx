import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Flag,
  Loader2,
  Pencil,
  Printer,
  ShieldAlert,
  Timer,
  Trash2,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MatchPlayerCheckIn } from "@/components/match/MatchPlayerCheckIn";
import { useEvent } from "@/hooks/useEvents";
import {
  useAddMatchIncident,
  useDeleteMatchIncident,
  useMatchSheet,
  useUpdateMatchIncident,
  useUpdateMatchPeriod,
  useUpdateMatchStatus,
  type MatchSheet,
} from "@/hooks/useMatchSheet";
import { useMatchPlayerCheckins } from "@/hooks/useMatchDiscipline";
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
import {
  useMatchDiscipline,
  useSaveMatchLineups,
  useSettleCardFine,
  type MatchLineupRow,
} from "@/hooks/useMatchDiscipline";
import {
  filterEligibleRoster,
  validateLineupCounts,
} from "@/lib/matchLineupEligibility";
import { useMatchDsp } from "@/hooks/useMatchDsp";
import { generateDspPrintHtml, validateFutsalDspCompliance } from "@/lib/matchDspDocument";
import { MatchLineupEditor } from "@/components/match/MatchLineupEditor";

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
  const canOperateCheckIn = Boolean(
    user && match && (
      (
        roles.includes("wasit")
        && [match.referee_1_id, match.referee_2_id, match.referee_3_id, match.timekeeper_id].includes(user.id)
      )
      || match.match_commissioner_id === user.id
      || Boolean(event && canAccessAssignRefereesForEvent(role, kabupatenKotaId, event))
      || Boolean(
        event
        && roles.includes("panitia")
        && [event.created_by, event.organizer_user_id].includes(user.id),
      )
    ),
  );
  const checkinRoster = useMatchPlayerCheckins(matchId, canOperateCheckIn);
  const updateStatus = useUpdateMatchStatus();
  const updatePeriod = useUpdateMatchPeriod();
  const addIncident = useAddMatchIncident();
  const updateIncident = useUpdateMatchIncident();
  const deleteIncident = useDeleteMatchIncident();
  const discipline = useMatchDiscipline(eventId, matchId);
  const dspDocument = useMatchDsp(matchId);
  const saveLineups = useSaveMatchLineups(matchId);
  const settleFine = useSettleCardFine();
  const [now, setNow] = useState(Date.now());
  const [activeIncident, setActiveIncident] = useState<MatchIncidentType | null>(null);
  const [editingIncident, setEditingIncident] = useState<MatchSheet["incidents"][number] | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<"team_a" | "team_b">("team_a");
  const [minute, setMinute] = useState("0");
  const [playerNumber, setPlayerNumber] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [description, setDescription] = useState("");
  const [finalNotes, setFinalNotes] = useState("");
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [activeTab, setActiveTab] = useState("live");
  const [selectedPlayerId, setSelectedPlayerId] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [draftLineups, setDraftLineups] = useState<MatchLineupRow[]>([]);
  const [receiptNumbers, setReceiptNumbers] = useState<Record<string, string>>({});
  const [paidDates, setPaidDates] = useState<Record<string, string>>({});

  const resetIncidentPlayer = () => {
    setSelectedPlayerId("");
    setSelectedTeamId("");
    setPlayerNumber("");
    setPlayerName("");
  };

  const changeIncidentTeam = (team: "team_a" | "team_b") => {
    setSelectedTeam(team);
    resetIncidentPlayer();
  };

  const handlePrintDsp = () => {
    if (!dspDocument.data) {
      toast.error("Data formulir DSP belum siap.");
      return;
    }
    const validationA = validateFutsalDspCompliance(dspDocument.data.team_a);
    const validationB = validateFutsalDspCompliance(dspDocument.data.team_b);
    if (!validationA.isValid || !validationB.isValid) {
      toast.warning("Peringatan: Susunan DSP belum memenuhi standar FFI (5 starter / 1 GK / pelatih kepala). Anda tetap dapat mencetak draf.");
    }
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Pop-up cetak diblokir browser.");
      return;
    }
    printWindow.document.write(generateDspPrintHtml(dspDocument.data));
    printWindow.document.close();
  };

  useEffect(() => {
    if (discipline.data?.lineups) setDraftLineups(discipline.data.lineups);
  }, [discipline.data?.lineups]);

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
  const canOperate = canOperateCheckIn;
  const isLeadReferee = Boolean(user && roles.includes("wasit") && match.referee_1_id === user.id);
  const isEventAdmin = Boolean(
    event && canAccessAssignRefereesForEvent(role, kabupatenKotaId, event),
  );
  const canFinalize = isLeadReferee || isEventAdmin;
  const canManageDsp = isAssignedReferee || isEventAdmin || Boolean(user && event?.created_by === user.id);
  const canSettleFines = isEventAdmin || Boolean(user && event?.created_by === user.id);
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
    const refreshedRoster = await checkinRoster.refetch();
    if (refreshedRoster.isError || !refreshedRoster.data) {
      toast.error("Data check-in belum dapat diverifikasi. Pertandingan belum bisa dimulai.");
      return;
    }
    const teamACount = refreshedRoster.data.filter(
      (row) => row.team_side === "team_a" && row.checked_in_at,
    ).length;
    const teamBCount = refreshedRoster.data.filter(
      (row) => row.team_side === "team_b" && row.checked_in_at,
    ).length;
    if (teamACount < 5 || teamBCount < 5) {
      toast.error(`Kickoff diblokir. Check-in minimal 5 pemain per tim: Tim A ${teamACount}/5, Tim B ${teamBCount}/5.`);
      return;
    }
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
      existingIncidents: match.incidents
        .filter((incident) => incident.id !== editingIncident?.id)
        .map((incident) => ({
          team: incident.team,
          period: incident.period,
          incident_type: incident.incident_type_code,
        })),
    });
    if (validationError) {
      toast.error(validationError);
      return;
    }
    try {
      if (editingIncident) {
        await updateIncident.mutateAsync({
          eventId,
          matchId,
          incidentId: editingIncident.id,
          ...input,
          incidentType: activeIncident,
          playerId: selectedPlayerId || undefined,
          teamId: selectedTeamId || undefined,
        });
      } else {
        await addIncident.mutateAsync({
          eventId,
          matchId,
          ...input,
          incidentType: activeIncident,
          playerId: selectedPlayerId || undefined,
          teamId: selectedTeamId || undefined,
        });
      }
      setActiveIncident(null);
      setEditingIncident(null);
      resetIncidentPlayer();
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

  const removeIncident = async (incident: MatchSheet["incidents"][number]) => {
    if (!canOperate || isLocked) return;
    if (!window.confirm("Hapus kejadian ini dari log pertandingan?")) return;
    try {
      await deleteIncident.mutateAsync({ eventId, matchId, incidentId: incident.id });
      toast.success("Kejadian dihapus");
    } catch (deleteError) {
      toast.error(
        deleteError instanceof Error ? deleteError.message : "Kejadian gagal dihapus",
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
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-8 sm:px-8 sm:py-10">
              <div className="text-center">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary-foreground/75">
                  Tim A
                </p>
                <p className="min-w-0 break-words text-base font-semibold leading-tight sm:text-2xl">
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
                  className="flex items-center justify-center gap-2 font-mono text-4xl font-bold tabular-nums sm:gap-4 sm:text-7xl"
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
                <p className="min-w-0 break-words text-base font-semibold leading-tight sm:text-2xl">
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
              {canOperate && match.status === "scheduled" && (
                <div
                  className="basis-full rounded-sm border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  role="alert"
                >
                  {checkinRoster.isLoading
                    ? "Memeriksa jumlah check-in sebelum kickoff..."
                    : checkinRoster.isError
                      ? "Danger: data check-in belum dapat dimuat. Kickoff diblokir sampai roster terverifikasi."
                      : (() => {
                          const teamACount = (checkinRoster.data ?? []).filter(
                            (row) => row.team_side === "team_a" && row.checked_in_at,
                          ).length;
                          const teamBCount = (checkinRoster.data ?? []).filter(
                            (row) => row.team_side === "team_b" && row.checked_in_at,
                          ).length;
                          return teamACount >= 5 && teamBCount >= 5
                            ? `Informasi: syarat check-in kickoff terpenuhi (${teamACount} Tim A, ${teamBCount} Tim B).`
                            : `Danger: pertandingan belum dapat dilaksanakan. Check-in minimal 5 pemain per tim, saat ini Tim A ${teamACount}/5 dan Tim B ${teamBCount}/5.`;
                        })()}
                </div>
              )}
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
                <Button
                  onClick={() => void startMatch()}
                  disabled={
                    updateStatus.isPending
                    || checkinRoster.isLoading
                    || checkinRoster.isError
                    || (checkinRoster.data ?? []).filter((row) => row.team_side === "team_a" && row.checked_in_at).length < 5
                    || (checkinRoster.data ?? []).filter((row) => row.team_side === "team_b" && row.checked_in_at).length < 5
                  }
                >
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

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList scrollable>
            <TabsTrigger value="dsp">Susunan Pemain (DSP)</TabsTrigger>
            <TabsTrigger value="live">Live Match Sheet</TabsTrigger>
            <TabsTrigger value="fines">Denda & Disiplin</TabsTrigger>
            {canOperate && <TabsTrigger value="checkin">Check-in Pemain</TabsTrigger>}
          </TabsList>

          <TabsContent value="dsp" className="mt-4 space-y-4">
            {canManageDsp && <div className="grid gap-4 lg:grid-cols-2">
              {[match.team_a_name, match.team_b_name].map((teamName) => {
                const team = discipline.data?.teams.find((item) => item.team_name === teamName);
                return team ? <Card key={team.id}><CardContent className="p-4"><h2 className="mb-3 font-semibold">{teamName}</h2><MatchLineupEditor matchId={matchId} teamId={team.id} readOnly={!canManageDsp || isLocked} /></CardContent></Card> : null;
              })}
            </div>}
            <div className="grid gap-4 lg:grid-cols-2">
              {[match.team_a_name, match.team_b_name].map((teamName) => {
                const team = discipline.data?.teams.find((item) => item.team_name === teamName);
                const roster = discipline.data?.rosters.filter((item) => item.team_id === team?.id) ?? [];
                const eligibleRoster = team ? filterEligibleRoster(
                  roster,
                  discipline.data?.fines
                    .filter((fine) => fine.team_id === team.id)
                    .map((fine) => ({
                      player_id: fine.player_id,
                      payment_status: fine.payment_status,
                      fine_amount: fine.fine_amount,
                    })) ?? [],
                  [],
                ) : [];
                const teamLineups = draftLineups.filter((item) => item.team_id === team?.id);
                const dspTeam = dspDocument.data?.team_a.name === teamName
                  ? dspDocument.data.team_a
                  : dspDocument.data?.team_b.name === teamName
                    ? dspDocument.data.team_b
                    : null;

                const togglePlayer = (rosterPlayer: (typeof eligibleRoster)[number]) => {
                  if (!team || !rosterPlayer.is_eligible) return;
                  const existing = draftLineups.find((item) => item.player_id === rosterPlayer.player_id);
                  if (existing) {
                    setDraftLineups((current) => current.filter((item) => item.player_id !== rosterPlayer.player_id));
                    return;
                  }
                  const starters = draftLineups.filter((item) => item.team_id === team.id && item.lineup_role === "STARTER");
                  const role = starters.length < 5 ? "STARTER" : "SUBSTITUTE";
                  setDraftLineups((current) => [...current, {
                    id: "",
                    match_id: matchId,
                    team_id: team.id,
                    player_id: rosterPlayer.player_id,
                    roster_id: rosterPlayer.id,
                    jersey_number: rosterPlayer.jersey_number,
                    lineup_role: role,
                    position: rosterPlayer.position,
                    is_captain: rosterPlayer.is_captain ?? false,
                  }]);
                };

                return (
                  <Card key={teamName}>
                    <CardContent className="p-4">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 className="font-semibold">{teamName}</h2>
                        <span className="text-xs text-muted-foreground">
                          {teamLineups.filter((item) => item.lineup_role === "STARTER").length}/5 starter · {teamLineups.filter((item) => item.lineup_role === "SUBSTITUTE").length}/9 cadangan
                        </span>
                      </div>
                      <div className="space-y-2">
                        {eligibleRoster.map((rosterPlayer) => {
                          const selected = draftLineups.some((item) => item.player_id === rosterPlayer.player_id);
                          return (
                            <Button
                              type="button"
                              variant={selected ? "default" : "outline"}
                              key={rosterPlayer.id}
                              className="h-auto min-h-12 w-full justify-between whitespace-normal px-3"
                              disabled={!rosterPlayer.is_eligible}
                              onClick={() => togglePlayer(rosterPlayer)}
                            >
                              <span>#{rosterPlayer.jersey_number} {rosterPlayer.full_name ?? "Pemain"}</span>
                              <span className="text-xs">
                                {rosterPlayer.status_badge === "READY" ? "Siap Main" : rosterPlayer.status_message}
                              </span>
                            </Button>
                          );
                        })}
                        {eligibleRoster.length === 0 && (
                          <p className="text-sm text-muted-foreground">Roster resmi belum tersedia.</p>
                        )}
                      </div>
                      <div className="mt-4 border-t pt-3">
                        <h3 className="mb-2 text-sm font-semibold">Ofisial Bangku Cadangan</h3>
                        {dspDocument.isLoading && <p className="text-xs text-muted-foreground">Memuat data ofisial...</p>}
                        {(dspTeam?.officials ?? []).map((official) => (
                          <div key={`${official.role}:${official.full_name}`} className="flex flex-wrap justify-between gap-2 border-b py-1.5 text-xs">
                            <span>{official.role.replaceAll("_", " ")} · {official.full_name}</span>
                            <span className="text-muted-foreground">{official.license_type ?? "Tanpa lisensi"}{official.license_number ? ` · ${official.license_number}` : ""}</span>
                          </div>
                        ))}
                        {!dspDocument.isLoading && (dspTeam?.officials.length ?? 0) === 0 && (
                          <p className="text-xs text-muted-foreground">Data ofisial belum tersedia.</p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                onClick={() => {
                  const homeTeam = discipline.data?.teams.find((item) => item.team_name === match.team_a_name);
                  const awayTeam = discipline.data?.teams.find((item) => item.team_name === match.team_b_name);
                  for (const teamId of [homeTeam?.id, awayTeam?.id]) {
                    if (!teamId) continue;
                    const teamRows = draftLineups.filter((item) => item.team_id === teamId);
                    const result = validateLineupCounts(
                      teamRows.filter((item) => item.lineup_role === "STARTER"),
                      teamRows.filter((item) => item.lineup_role === "SUBSTITUTE"),
                    );
                    if (!result.is_valid) {
                      toast.error(result.errors.join(" "));
                      return;
                    }
                  }
                  void (async () => {
                    try {
                      for (const teamId of [homeTeam?.id, awayTeam?.id]) {
                        if (!teamId) continue;
                        await saveLineups.mutateAsync({
                          teamId,
                          rows: draftLineups.filter((item) => item.team_id === teamId),
                        });
                      }
                      toast.success("Susunan pemain DSP tersimpan per tim");
                    } catch (saveError) {
                      toast.error(saveError instanceof Error ? saveError.message : "DSP gagal disimpan");
                    }
                  })();
                }}
                disabled={!canManageDsp || isLocked || saveLineups.isPending}
              >
                {saveLineups.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Simpan DSP
              </Button>
              <Button variant="outline" onClick={handlePrintDsp} disabled={dspDocument.isLoading || !dspDocument.data}>
                <Printer className="mr-2 h-4 w-4" />Cetak Formulir DSP (FFI / AFP)
              </Button>
            </div>
          </TabsContent>

          {canOperate && (
            <TabsContent value="checkin" className="mt-4">
              <MatchPlayerCheckIn
                matchId={matchId}
                isCheckInOpen={match.status === "scheduled" || match.status === "in_progress"}
              />
            </TabsContent>
          )}

          <TabsContent value="live" className="mt-4">
        {canOperate && isInProgress && (
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Catat Kejadian</h2>
                <div className="grid w-full grid-cols-2 gap-2 sm:w-auto" role="group" aria-label="Pilih tim">
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-12 min-w-0 h-auto whitespace-normal break-words py-2"
                    variant={selectedTeam === "team_a" ? "default" : "outline"}
                    onClick={() => changeIncidentTeam("team_a")}
                  >
                    {match.team_a_name}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-12 min-w-0 h-auto whitespace-normal break-words py-2"
                    variant={selectedTeam === "team_b" ? "default" : "outline"}
                    onClick={() => changeIncidentTeam("team_b")}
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
                    className="h-auto min-h-12 justify-start whitespace-normal px-3 py-3 active:scale-[0.98] motion-reduce:transform-none"
                    aria-pressed={activeIncident === type}
                    onClick={() => {
                      if (activeIncident === type) {
                        setActiveIncident(null);
                        resetIncidentPlayer();
                        return;
                      }
                      resetIncidentPlayer();
                      setActiveIncident(type);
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
                    if (!open) {
                      setActiveIncident(null);
                      setEditingIncident(null);
                      resetIncidentPlayer();
                    }
                  }}
                >
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>
                        {editingIncident ? "Koreksi kejadian" : incidentActions.find((item) => item.type === activeIncident)?.label} ·{" "}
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
                            className="min-h-12 min-w-0 h-auto whitespace-normal break-words py-2"
                            onClick={() => changeIncidentTeam("team_a")}
                          >
                            {match.team_a_name}
                          </Button>
                          <Button
                            type="button"
                            variant={selectedTeam === "team_b" ? "default" : "outline"}
                            className="min-h-12 min-w-0 h-auto whitespace-normal break-words py-2"
                            onClick={() => changeIncidentTeam("team_b")}
                          >
                            {match.team_b_name}
                          </Button>
                        </div>
                      </div>
                      {(() => {
                        const teamName = selectedTeam === "team_a" ? match.team_a_name : match.team_b_name;
                        const team = discipline.data?.teams.find((item) => item.team_name === teamName);
                        const dspPlayers = discipline.data?.lineups.filter((lineup) => lineup.team_id === team?.id) ?? [];
                        return dspPlayers.length > 0 ? (
                          <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="dsp-player">Pemain resmi DSP untuk {teamName}</Label>
                            <select
                              id="dsp-player"
                              className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm"
                              value={selectedPlayerId}
                              onChange={(event) => {
                                const playerId = event.target.value;
                                const lineup = dspPlayers.find((item) => item.player_id === playerId);
                                const rosterPlayer = discipline.data?.rosters.find((item) => item.player_id === playerId);
                                setSelectedPlayerId(playerId);
                                setSelectedTeamId(lineup?.team_id ?? team?.id ?? "");
                                setPlayerNumber(lineup ? String(lineup.jersey_number) : "");
                                setPlayerName(rosterPlayer?.full_name ?? "");
                              }}
                            >
                              <option value="">Pilih pemain DSP</option>
                              {dspPlayers.map((lineup) => {
                                const rosterPlayer = discipline.data?.rosters.find((item) => item.player_id === lineup.player_id);
                                return (
                                  <option key={lineup.player_id} value={lineup.player_id}>
                                    #{lineup.jersey_number} {rosterPlayer?.full_name ?? lineup.player_id}
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                        ) : null;
                      })()}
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
                                #{player.number} {player.name}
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
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm tabular-nums">
                              {periodLabels[incident.period]} · {incident.minute}&prime;
                            </span>
                            {canOperate && !isLocked && (
                              <>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Koreksi ${action?.label ?? "kejadian"}`}
                                  onClick={() => {
                                    setEditingIncident(incident);
                                    setActiveIncident(incident.incident_type_code);
                                    setSelectedTeam(incident.team);
                                    setMinute(String(incident.minute));
                                    setPlayerNumber(incident.player_number ?? "");
                                    setPlayerName(incident.player_name ?? "");
                                    setDescription(incident.description ?? incident.notes ?? "");
                                    setSelectedPlayerId(incident.player_id ?? "");
                                    setSelectedTeamId(incident.team_id ?? "");
                                  }}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Hapus ${action?.label ?? "kejadian"}`}
                                  disabled={deleteIncident.isPending}
                                  onClick={() => void removeIncident(incident)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                          </div>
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
          </TabsContent>

          <TabsContent value="fines" className="mt-4">
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b text-left text-muted-foreground">
                      <tr>
                        <th className="p-3">Pemain</th>
                        <th className="p-3">Jenis</th>
                        <th className="p-3">Nominal</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Pelunasan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(discipline.data?.fines ?? []).filter((fine) => fine.match_id === matchId).map((fine) => {
                        const player = discipline.data?.rosters.find((item) => item.player_id === fine.player_id);
                        return (
                          <tr key={fine.id} className="border-b last:border-0">
                            <td className="p-3">{player ? `#${player.jersey_number} ${player.full_name}` : fine.player_id}</td>
                            <td className="p-3">{fine.card_type === "yellow_card" ? "Kartu Kuning" : "Kartu Merah"}</td>
                            <td className="p-3">Rp {fine.fine_amount.toLocaleString("id-ID")}</td>
                            <td className="p-3">{fine.payment_status}</td>
                            <td className="p-3">
                              {fine.payment_status === "UNPAID" && canSettleFines ? (
                                <div className="flex min-w-72 items-end gap-2">
                                  <div className="flex-1 space-y-1">
                                    <Label htmlFor={`receipt-${fine.id}`}>Nomor kuitansi</Label>
                                    <Input
                                      id={`receipt-${fine.id}`}
                                      value={receiptNumbers[fine.id] ?? ""}
                                      onChange={(event) =>
                                        setReceiptNumbers((current) => ({
                                          ...current,
                                          [fine.id]: event.target.value,
                                        }))
                                      }
                                    />
                                  </div>
                                  <Input
                                    aria-label="Tanggal pembayaran"
                                    type="date"
                                    value={paidDates[fine.id] ?? new Date().toISOString().slice(0, 10)}
                                    onChange={(event) =>
                                      setPaidDates((current) => ({
                                        ...current,
                                        [fine.id]: event.target.value,
                                      }))
                                    }
                                    className="w-36"
                                  />
                                  <Button
                                    size="sm"
                                    onClick={() => settleFine.mutate({
                                      fineId: fine.id,
                                      receiptNumber: receiptNumbers[fine.id] ?? "",
                                      paidAt: paidDates[fine.id] ?? new Date().toISOString().slice(0, 10),
                                      paidTo: user?.id ?? "",
                                      notes: "Pelunasan denda kartu",
                                    }, {
                                      onSuccess: () => toast.success("Denda telah dilunasi"),
                                      onError: (settleError) => toast.error(settleError instanceof Error ? settleError.message : "Pelunasan gagal"),
                                    })}
                                  >
                                    Konfirmasi Lunas
                                  </Button>
                                </div>
                              ) : fine.receipt_number ?? "-"}
                            </td>
                          </tr>
                        );
                      })}
                      {(discipline.data?.fines ?? []).filter((fine) => fine.match_id === matchId).length === 0 && (
                        <tr><td colSpan={5} className="p-5 text-center text-muted-foreground">Belum ada denda kartu pada laga ini.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end border-t p-3">
                  <Button variant="outline" onClick={() => window.print()}>
                    <Printer className="mr-2 h-4 w-4" />Cetak Kuitansi Denda
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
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
  head: () => ({ meta: [
    { title: "Digital Match Sheet — AFP Sulsel" },
    { name: "description", content: "Roster pertandingan, skor, dan pencatatan kejadian laga futsal." },
    { property: "og:title", content: "Digital Match Sheet — AFP Sulsel" },
    { property: "og:description", content: "Roster pertandingan, skor, dan pencatatan kejadian laga futsal." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: DigitalMatchSheet,
});
