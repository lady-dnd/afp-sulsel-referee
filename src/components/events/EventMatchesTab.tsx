import { useState, type FormEvent } from "react";
import { Link } from "@/lib/navigation";
import { CalendarClock, Loader2, Plus, Trophy } from "lucide-react";
import { toast } from "sonner";
import { useEventAssignments } from "@/hooks/useEventAssignments";
import { useCreateEventMatch, useEventMatches } from "@/hooks/useMatchSheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface EventMatchesTabProps {
  eventId: string;
  eventDate: string | null;
  canManage: boolean;
}

const officialFields = [
  ["referee1Id", "Wasit 1"],
  ["referee2Id", "Wasit 2"],
  ["referee3Id", "Wasit 3"],
  ["timekeeperId", "Timekeeper"],
  ["matchCommissionerId", "Pengawas Pertandingan"],
] as const;

export function EventMatchesTab({ eventId, eventDate, canManage }: EventMatchesTabProps) {
  const { data: matches = [], isLoading, error, refetch } = useEventMatches(eventId);
  const { data: assignments = [] } = useEventAssignments(eventId);
  const createMatch = useCreateEventMatch();
  const availableOfficials = assignments.filter(
    (assignment) => assignment.status === "confirmed" && assignment.referee,
  );
  const [matchNumber, setMatchNumber] = useState("");
  const [stageRound, setStageRound] = useState("");
  const [matchDate, setMatchDate] = useState(eventDate ?? "");
  const [kickoffTime, setKickoffTime] = useState("");
  const [venueCourt, setVenueCourt] = useState("");
  const [teamAName, setTeamAName] = useState("");
  const [teamBName, setTeamBName] = useState("");
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [officialIds, setOfficialIds] = useState<
    Record<(typeof officialFields)[number][0], string>
  >({
    referee1Id: "",
    referee2Id: "",
    referee3Id: "",
    timekeeperId: "",
    matchCommissionerId: "",
  });

  const handleCreateMatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!matchNumber || !matchDate || !kickoffTime || !teamAName.trim() || !teamBName.trim()) {
      toast.error("Lengkapi nomor, jadwal, dan nama kedua tim");
      return;
    }
    if (!officialIds.referee1Id || !officialIds.referee2Id) {
      toast.error("Wasit 1 dan Wasit 2 wajib ditetapkan dari penugasan terkonfirmasi");
      return;
    }
    if (!Number.isSafeInteger(Number(matchNumber)) || Number(matchNumber) < 1) {
      toast.error("Nomor pertandingan harus bilangan bulat positif");
      return;
    }
    if (teamAName.trim().toLocaleLowerCase() === teamBName.trim().toLocaleLowerCase()) {
      toast.error("Nama Team A dan Team B harus berbeda");
      return;
    }

    try {
      await createMatch.mutateAsync({
        eventId,
        matchNumber: Number(matchNumber),
        stageRound,
        matchDate,
        kickoffTime,
        venueCourt,
        teamAName,
        teamBName,
        referee1Id: officialIds.referee1Id || null,
        referee2Id: officialIds.referee2Id || null,
        referee3Id: officialIds.referee3Id || null,
        timekeeperId: officialIds.timekeeperId || null,
        matchCommissionerId: officialIds.matchCommissionerId || null,
      });
      toast.success("Pertandingan berhasil dijadwalkan");
      setShowCreateDialog(false);
      setMatchNumber("");
      setStageRound("");
      setKickoffTime("");
      setVenueCourt("");
      setTeamAName("");
      setTeamBName("");
      setOfficialIds({
        referee1Id: "",
        referee2Id: "",
        referee3Id: "",
        timekeeperId: "",
        matchCommissionerId: "",
      });
    } catch (createError) {
      toast.error(
        createError instanceof Error ? createError.message : "Gagal membuat jadwal pertandingan",
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" asChild>
          <Link to={`/events/${eventId}/standings`}>
            <Trophy className="mr-2 h-4 w-4" />
            Klasemen &amp; Top Scorer
          </Link>
        </Button>
      </div>
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={() => setShowCreateDialog(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Tambah Pertandingan
          </Button>
          <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
              <DialogHeader>
                <DialogTitle>Jadwalkan Pertandingan</DialogTitle>
              </DialogHeader>
              <form className="space-y-4" onSubmit={handleCreateMatch}>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="match-number">Nomor pertandingan</Label>
                    <Input
                      id="match-number"
                      type="number"
                      min="1"
                      step="1"
                      value={matchNumber}
                      onChange={(event) => setMatchNumber(event.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="stage-round">Babak / grup</Label>
                    <Input
                      id="stage-round"
                      value={stageRound}
                      onChange={(event) => setStageRound(event.target.value)}
                      maxLength={120}
                      placeholder="Penyisihan Grup A"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="match-date">Tanggal</Label>
                    <Input
                      id="match-date"
                      type="date"
                      value={matchDate}
                      onChange={(event) => setMatchDate(event.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="kickoff-time">Kick-off</Label>
                    <Input
                      id="kickoff-time"
                      type="time"
                      value={kickoffTime}
                      onChange={(event) => setKickoffTime(event.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="venue-court">Lapangan</Label>
                    <Input
                      id="venue-court"
                      value={venueCourt}
                      onChange={(event) => setVenueCourt(event.target.value)}
                      maxLength={120}
                      placeholder="Lapangan 1"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="team-a">Tim A</Label>
                    <Input
                      id="team-a"
                      value={teamAName}
                      onChange={(event) => setTeamAName(event.target.value)}
                      maxLength={120}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="team-b">Tim B</Label>
                    <Input
                      id="team-b"
                      value={teamBName}
                      onChange={(event) => setTeamBName(event.target.value)}
                      maxLength={120}
                      required
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {officialFields.map(([field, label]) => (
                    <div className="space-y-1.5" key={field}>
                      <Label htmlFor={field}>{label}</Label>
                      <select
                        id={field}
                        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={officialIds[field]}
                        onChange={(event) =>
                          setOfficialIds((current) => ({ ...current, [field]: event.target.value }))
                        }
                        required={field === "referee1Id" || field === "referee2Id"}
                      >
                        <option value="">Pilih petugas</option>
                        {availableOfficials.map(({ referee }) => {
                          if (!referee) return null;
                          const selectedElsewhere = officialFields.some(
                            ([otherField]) =>
                              otherField !== field && officialIds[otherField] === referee.id,
                          );
                          return (
                            <option
                              key={referee.id}
                              value={referee.id}
                              disabled={selectedElsewhere}
                            >
                              {referee.full_name}
                              {referee.license_level ? ` · ${referee.license_level}` : ""}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ))}
                </div>
                {availableOfficials.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Konfirmasi penugasan wasit event sebelum menetapkan perangkat pertandingan.
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowCreateDialog(false)}
                  >
                    Batal
                  </Button>
                  <Button type="submit" disabled={createMatch.isPending}>
                    {createMatch.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="mr-2 h-4 w-4" />
                    )}
                    Simpan Jadwal
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <Card role="alert">
          <CardContent className="flex items-center justify-between gap-4 p-5">
            <p className="text-sm text-destructive">Jadwal pertandingan gagal dimuat.</p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Coba lagi
            </Button>
          </CardContent>
        </Card>
      ) : matches.length === 0 ? (
        <div className="py-10 text-center text-muted-foreground">
          <CalendarClock className="mx-auto mb-2 h-7 w-7" />
          <p>Belum ada pertandingan dijadwalkan.</p>
        </div>
      ) : (
        <div className="divide-y rounded-md border">
          {matches.map((match) => (
            <Link
              key={match.id}
              to={`/events/${eventId}/matches/${match.id}`}
              className="flex flex-wrap items-center justify-between gap-4 p-4 transition-colors hover:bg-muted/50"
            >
              <div className="flex min-w-0 items-center gap-4">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-muted text-sm font-bold">
                  {match.match_number}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <span>{match.team_a_name}</span>
                    <span className="font-normal text-muted-foreground">vs</span>
                    <span>{match.team_b_name}</span>
                  </div>
                  {match.stage_round && (
                    <p className="mt-1 text-xs text-muted-foreground">{match.stage_round}</p>
                  )}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      {new Date(`${match.match_date}T00:00:00`).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                    <span>{match.kickoff_time.slice(0, 5)}</span>
                    {match.venue_court && <span>{match.venue_court}</span>}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {(
                      [
                        ["W1", match.referee_1_id],
                        ["W2", match.referee_2_id],
                        ["W3", match.referee_3_id],
                        ["TK", match.timekeeper_id],
                        ["PP", match.match_commissioner_id],
                      ] as const
                    )
                      .filter(([, officialId]) => officialId)
                      .map(([label, officialId]) => {
                        const official = availableOfficials.find(
                          (item) => item.referee?.id === officialId,
                        )?.referee;
                        return `${label}: ${official?.full_name ?? "Petugas"}`;
                      })
                      .join(" · ")}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div
                  className="flex items-center gap-2 text-xl font-bold tabular-nums"
                  aria-label={`${match.score_a} banding ${match.score_b}`}
                >
                  <span>{match.score_a}</span>
                  <span className="text-muted-foreground">:</span>
                  <span>{match.score_b}</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs capitalize text-muted-foreground">
                  <Trophy className="h-3 w-3" />
                  {match.status === "scheduled"
                    ? "Dijadwalkan"
                    : match.status === "in_progress"
                      ? "Berlangsung"
                      : match.status === "completed"
                        ? "Selesai"
                        : match.status === "postponed"
                          ? "Ditunda"
                          : match.status === "cancelled" || match.status === "abandoned"
                            ? "Dibatalkan"
                            : match.status}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
