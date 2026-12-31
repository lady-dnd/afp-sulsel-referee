import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CircleCheck,
  Info,
  LoaderCircle,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Undo2,
  UserRound,
  UserRoundCheck,
} from "lucide-react";
import { toast } from "sonner";
import { QRScanner } from "@/components/admin/QRScanner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCheckInMatchPlayer,
  useApproveLateMatchPlayerEntry,
  useMatchPlayerCheckins,
  useUndoMatchPlayerCheckin,
  type MatchPlayerCheckinRow,
  type MatchPlayerCheckinResult,
} from "@/hooks/useMatchDiscipline";
import { normalizePlayerCheckinCode } from "@/lib/playerCheckIn";
import { generateMatchCheckinPrintHtml, type MatchCheckinPrintContext } from "@/lib/matchPrintDocuments";

interface MatchPlayerCheckInProps {
  matchId: string;
  isCheckInOpen: boolean;
  isLateCheckInOpen: boolean;
  canApproveLateEntry: boolean;
  reportContext: MatchCheckinPrintContext;
}

export function MatchPlayerCheckIn({ matchId, isCheckInOpen, isLateCheckInOpen, canApproveLateEntry, reportContext }: MatchPlayerCheckInProps) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [barcode, setBarcode] = useState("");
  const [lastResult, setLastResult] = useState<MatchPlayerCheckinResult | null>(null);
  const [search, setSearch] = useState("");
  const [replacementOutByPlayer, setReplacementOutByPlayer] = useState<Record<string, string>>({});
  const [attendanceFilter, setAttendanceFilter] = useState<"all" | "present" | "missing">("all");
  const [undoTarget, setUndoTarget] = useState<MatchPlayerCheckinRow | null>(null);
  const [undoReason, setUndoReason] = useState("");
  const checkins = useMatchPlayerCheckins(matchId);
  const checkInPlayer = useCheckInMatchPlayer(matchId);
  const approveLateEntry = useApproveLateMatchPlayerEntry(matchId);
  const undoCheckIn = useUndoMatchPlayerCheckin(matchId);

  const submitCheckIn = async (value: string) => {
    const playerCode = normalizePlayerCheckinCode(value);
    if (!playerCode) {
      const invalidResult: MatchPlayerCheckinResult = {
        verdict: "INVALID",
        reason_code: "INVALID_BARCODE",
        reason: "Kode yang dipindai bukan ID Card pemain AFP yang valid.",
        player_id: null,
        player_name: null,
        player_id_number: null,
        barcode_value: null,
        photo_url: null,
        team_id: null,
        team_side: null,
        team_name: null,
        jersey_number: null,
        position: null,
        screening_status: null,
        dsp_status: null,
        unpaid_fine_amount: 0,
        discipline_status: "UNKNOWN",
        checked_in_at: null,
        checkin_phase: null,
        late_entry_approved_at: null,
        late_entry_replaced_player_id: null,
        late_entry_replaced_player_name: null,
        checked_in_by_name: null,
        was_already_checked_in: false,
      };
      setLastResult(invalidResult);
      toast.error(invalidResult.reason);
      return;
    }

    try {
      const result = await checkInPlayer.mutateAsync(playerCode);
      setLastResult(result);
      setBarcode("");
      if (result.checkin_phase === "LATE" && result.verdict === "VALID") {
        toast.warning(`${result.player_name ?? "Pemain"} tercatat datang terlambat; tunggu pengesahan pergantian.`);
      } else if (result.verdict === "VALID") {
        toast.success(`${result.player_name ?? "Pemain"} berhasil check-in.`);
      } else if (result.verdict === "WARNING") {
        toast.warning(result.reason ?? "Pemain sudah check-in sebelumnya.");
      } else {
        toast.error(result.reason ?? "Pemain tidak memenuhi syarat check-in.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Check-in pemain gagal.");
    }
  };

  const submitManualCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitCheckIn(barcode);
  };

  const rows = checkins.data ?? [];
  const dspRows = rows.filter((row) => row.dsp_status !== null);
  const preMatchCount = dspRows.filter(
    (row) => row.checked_in_at && row.checkin_phase !== "LATE",
  ).length;
  const lateCount = dspRows.filter(
    (row) => row.checked_in_at && row.checkin_phase === "LATE",
  ).length;
  const matchesFilters = (row: MatchPlayerCheckinRow) => {
    const matchesSearch = `${row.player_name} ${row.player_id_number} ${row.jersey_number}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase());
    const matchesFilter = attendanceFilter === "all"
      || (attendanceFilter === "present" && Boolean(row.checked_in_at))
      || (attendanceFilter === "missing" && !row.checked_in_at);
    return matchesSearch && matchesFilter;
  };
  const teams = (["team_a", "team_b"] as const).map((side) => ({
    side,
    name: rows.find((row) => row.team_side === side)?.team_name ?? (side === "team_a" ? "Tim A" : "Tim B"),
    dspSubmitted: rows.some((row) => row.team_side === side && row.dsp_submitted),
    players: rows.filter((row) => row.team_side === side && row.dsp_status !== null && matchesFilters(row)),
    outsideDsp: rows.filter((row) => row.team_side === side && row.dsp_status === null && matchesFilters(row)),
  }));
  const printCheckinReport = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Pop-up cetak diblokir browser.");
      return;
    }
    printWindow.document.write(generateMatchCheckinPrintHtml(reportContext, rows));
    printWindow.document.close();
  };

  const submitUndo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!undoTarget || undoReason.trim().length < 3) return;
    try {
      await undoCheckIn.mutateAsync({ playerId: undoTarget.player_id, reason: undoReason.trim() });
      toast.success(`Check-in ${undoTarget.player_name} dibatalkan.`);
      setUndoTarget(null);
      setUndoReason("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Check-in gagal dibatalkan.");
    }
  };

  return (
    <section className="space-y-4" aria-labelledby="match-player-checkin-heading">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="match-player-checkin-heading" className="text-lg font-semibold">
            Check-in pemain
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pindai QR pada ID Card untuk memastikan pemain terdaftar pada pertandingan ini.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-2 text-sm tabular-nums text-muted-foreground"
            aria-live="polite"
          >
            <UserRoundCheck className="h-4 w-4" aria-hidden="true" />
            {preMatchCount}/{dspRows.length} pra-laga · {lateCount} terlambat
          </div>
          <Button type="button" variant="outline" size="sm" onClick={printCheckinReport} disabled={checkins.isLoading || checkins.isError || dspRows.length === 0}>
            <Printer className="mr-2 h-4 w-4" aria-hidden="true" />Cetak Laporan Check-In
          </Button>
        </div>
      </header>

      {(isCheckInOpen || isLateCheckInOpen) && (
        <div className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <form
            id="match-player-checkin-code-form"
            className="space-y-2"
            onSubmit={submitManualCode}
          >
            <Label htmlFor="match-player-checkin-code">{isLateCheckInOpen ? "Kode ID Card pemain DSP" : "Kode ID Card"}</Label>
            <Input
              id="match-player-checkin-code"
              autoComplete="off"
              placeholder="AFP-PL-2026-00001"
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              disabled={checkInPlayer.isPending}
            />
          </form>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setScannerOpen(true)}
              disabled={checkInPlayer.isPending}
            >
              <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
              Scan ID Card
            </Button>
            <Button
              type="submit"
              form="match-player-checkin-code-form"
              disabled={checkInPlayer.isPending || !barcode.trim()}
            >
              {checkInPlayer.isPending ? (
                <LoaderCircle className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              {isLateCheckInOpen ? "Catat terlambat" : "Catat hadir"}
            </Button>
          </div>
        </div>
      )}

      {lastResult && <CheckinResultCard result={lastResult} />}

      {checkins.isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat roster
          pertandingan...
        </div>
      ) : checkins.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-4">
          <p className="text-sm text-destructive" role="alert">
            Roster check-in tidak dapat dimuat.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void checkins.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" /> Coba lagi
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="border-y border-border py-8 text-center">
          <QrCode className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium">Roster eligible belum tersedia</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Pastikan kedua tim disahkan, roster dikunci, dan pemain lolos screening.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                aria-label="Cari pemain berdasarkan nama, ID, atau nomor punggung"
                className="pl-9"
                placeholder="Cari nama, ID, nomor punggung"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="inline-flex h-10 rounded-md border p-1" role="group" aria-label="Filter kehadiran">
              {([
                ["all", "Semua"],
                ["missing", "Belum hadir"],
                ["present", "Hadir"],
              ] as const).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={attendanceFilter === value ? "secondary" : "ghost"}
                  aria-pressed={attendanceFilter === value}
                  onClick={() => setAttendanceFilter(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          {teams.map((team) => (
            <section key={team.side} aria-label={`Roster ${team.name}`}>
              <h3 className="border-b border-border py-2 text-sm font-semibold">
                {team.name}
                {team.dspSubmitted ? (
                  <span className="ml-2 font-normal tabular-nums text-muted-foreground">
                    {rows.filter((row) => row.team_side === team.side && row.dsp_status !== null && row.checked_in_at && row.checkin_phase !== "LATE").length}/
                    {rows.filter((row) => row.team_side === team.side && row.dsp_status !== null).length} pra-laga · {rows.filter((row) => row.team_side === team.side && row.dsp_status !== null && row.checkin_phase === "LATE" && row.checked_in_at).length} terlambat
                  </span>
                ) : <span className="ml-2 font-normal text-amber-700 dark:text-amber-400">DSP belum dikirim</span>}
              </h3>
              <div className="divide-y divide-border">
                {team.players.map((row: MatchPlayerCheckinRow) => (
                  <div key={row.roster_id} className="flex min-h-16 flex-wrap items-center gap-3 py-2">
                    <PlayerFace photoUrl={row.photo_url} playerName={row.player_name} />
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-muted font-mono text-sm font-semibold">
                      {row.jersey_number}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{row.player_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {row.player_id_number} · {row.position} · {row.dsp_status === "STARTER" ? "Starter" : row.dsp_status === "SUBSTITUTE" ? "Cadangan" : "Belum di DSP"}
                      </p>
                      {row.checkin_phase === "LATE" && row.checked_in_at && (
                        <p className="truncate text-xs text-muted-foreground">
                          {new Date(row.checked_in_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
                          {row.checked_in_by_name ? ` · dipindai ${row.checked_in_by_name}` : ""}
                        </p>
                      )}
                    </div>
                    {row.checked_in_at ? (
                      <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${row.checkin_phase === "LATE" ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                        <Check className="h-4 w-4" aria-hidden="true" /> {row.checkin_phase === "LATE" ? "Terlambat" : "Hadir pra-laga"}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-muted-foreground">Belum hadir</span>
                    )}
                    {isCheckInOpen && row.checked_in_at && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title={`Batalkan check-in ${row.player_name}`}
                        aria-label={`Batalkan check-in ${row.player_name}`}
                        disabled={undoCheckIn.isPending}
                        onClick={() => setUndoTarget(row)}
                      >
                        <Undo2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                    {row.checkin_phase === "LATE" && row.checked_in_at && !row.late_entry_approved_at && canApproveLateEntry && (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Pemain keluar untuk ${row.player_name}`}
                          className="h-10 max-w-56 rounded-sm border border-border bg-background px-2 text-xs"
                          value={replacementOutByPlayer[row.player_id] ?? ""}
                          onChange={(event) => setReplacementOutByPlayer((current) => ({
                            ...current,
                            [row.player_id]: event.target.value,
                          }))}
                        >
                          <option value="">Pilih pemain keluar</option>
                          {team.players
                            .filter((candidate) => candidate.player_id !== row.player_id
                              && !rows.some((entry) => entry.late_entry_replaced_player_id === candidate.player_id)
                              && candidate.checked_in_at
                              && (candidate.checkin_phase !== "LATE" || candidate.late_entry_approved_at))
                            .map((candidate) => (
                              <option key={candidate.player_id} value={candidate.player_id}>
                                #{candidate.jersey_number} {candidate.player_name}
                              </option>
                            ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={approveLateEntry.isPending || !replacementOutByPlayer[row.player_id]}
                          onClick={() => {
                            const replacedPlayerId = replacementOutByPlayer[row.player_id];
                            if (!replacedPlayerId) return;
                            const replacedPlayer = team.players.find((candidate) => candidate.player_id === replacedPlayerId);
                            void approveLateEntry.mutateAsync({ playerId: row.player_id, replacedPlayerId })
                              .then((approval) => {
                                      const result = approval as { approved_at?: string; replaced_player_id?: string; replaced_player_name?: string } | null;
                                const approvedAt = result?.approved_at ?? new Date().toISOString();
                                      const replacedPlayerId = result?.replaced_player_id ?? replacementOutByPlayer[row.player_id];
                                setLastResult((current) => current?.player_id === row.player_id
                                  ? {
                                      ...current,
                                      late_entry_approved_at: approvedAt,
                                        late_entry_replaced_player_id: replacedPlayerId,
                                      late_entry_replaced_player_name: result?.replaced_player_name ?? replacedPlayer?.player_name ?? null,
                                    }
                                  : current);
                                toast.success(`Pergantian ${replacedPlayer?.player_name ?? "pemain"} keluar, ${row.player_name} masuk.`);
                              })
                              .catch((error) => toast.error(error instanceof Error ? error.message : "Pengesahan pergantian gagal."));
                          }}
                        >
                          {approveLateEntry.isPending ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <CircleCheck className="mr-2 h-4 w-4" />}
                          Sahkan pergantian
                        </Button>
                      </div>
                    )}
                    {row.checkin_phase === "LATE" && row.late_entry_approved_at && (
                      <span className="shrink-0 text-right text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {row.late_entry_replaced_player_name ? `${row.late_entry_replaced_player_name} keluar · ` : ""}
                        Pergantian disahkan{row.late_entry_approved_by_name ? ` oleh ${row.late_entry_approved_by_name}` : ""}
                      </span>
                    )}
                  </div>
                ))}
                {team.players.length === 0 && team.dspSubmitted && (
                  <p className="py-4 text-sm text-muted-foreground">
                    {search || attendanceFilter !== "all" ? "Tidak ada pemain yang cocok." : "DSP belum berisi pemain."}
                  </p>
                )}
              </div>
              {team.outsideDsp.length > 0 && (
                <div className="mt-3 border-l-2 border-muted pl-3">
                  <h4 className="text-xs font-semibold text-muted-foreground">Roster di luar DSP</h4>
                  <ul className="mt-1 divide-y divide-border">
                    {team.outsideDsp.map((row) => (
                      <li key={row.roster_id} className="flex justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 truncate">#{row.jersey_number} {row.player_name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">Tidak dapat check-in</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {isLateCheckInOpen && (
        <p className="text-xs text-muted-foreground">
          Check-in terlambat hanya untuk pemain DSP. Pemain belum boleh masuk sebelum pergantian disahkan petugas.
        </p>
      )}
      {!isCheckInOpen && !isLateCheckInOpen && (
        <p className="text-xs text-muted-foreground">
          Check-in ditutup setelah pertandingan selesai.
        </p>
      )}

      <Dialog open={scannerOpen} onOpenChange={setScannerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{isLateCheckInOpen ? "Scan kedatangan terlambat pemain DSP" : "Scan ID Card Pemain"}</DialogTitle>
          </DialogHeader>
          <QRScanner
            onScan={submitCheckIn}
            onError={(message) => toast.error(message)}
            onClose={() => setScannerOpen(false)}
            scanPrompt={isLateCheckInOpen ? "Pemain DSP" : "ID Card pemain"}
            continuous
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(undoTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setUndoTarget(null);
            setUndoReason("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan check-in pemain</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submitUndo}>
            <p className="text-sm text-muted-foreground">
              Check-in {undoTarget?.player_name} akan dinonaktifkan dan alasan dicatat dalam audit.
            </p>
            <div className="space-y-2">
              <Label htmlFor="match-checkin-undo-reason">Alasan pembatalan</Label>
              <Input
                id="match-checkin-undo-reason"
                value={undoReason}
                onChange={(event) => setUndoReason(event.target.value)}
                minLength={3}
                maxLength={500}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setUndoTarget(null)}>
                Batal
              </Button>
              <Button type="submit" variant="destructive" disabled={undoCheckIn.isPending || undoReason.trim().length < 3}>
                {undoCheckIn.isPending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
                Batalkan check-in
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function CheckinResultCard({ result }: { result: MatchPlayerCheckinResult }) {
  const isValid = result.verdict === "VALID";
  const isWarning = result.verdict === "WARNING";
  const isLate = result.checkin_phase === "LATE";
  const tone = isLate || isWarning
    ? "border-amber-600/50 bg-amber-500/10 text-amber-950 dark:text-amber-100"
    : isValid
    ? "border-emerald-600/50 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100"
    : "border-destructive/50 bg-destructive/10 text-destructive";
  const StatusIcon = isLate || isWarning ? Info : isValid ? CircleCheck : AlertTriangle;

  return (
    <section className={`rounded-md border p-3 ${tone}`} aria-live="polite" role={isValid ? "status" : "alert"}>
      <div className="flex items-start gap-3">
        <PlayerFace photoUrl={result.photo_url} playerName={result.player_name ?? "Pemain"} large />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h3 className="font-semibold">
              {isLate ? (result.late_entry_approved_at ? "PERGANTIAN DISAHKAN" : "TERLAMBAT · MENUNGGU PERGANTIAN") : isValid ? "SAH / BOLEH MAIN" : isWarning ? "PERINGATAN" : "DITOLAK / TIDAK SAH"}
            </h3>
            {result.reason_code && <span className="font-mono text-xs">{result.reason_code}</span>}
          </div>
          <p className="mt-1 text-sm font-medium">{result.player_name ?? "ID Card tidak dikenal"}</p>
          {result.player_id_number && <p className="font-mono text-xs">{result.player_id_number}</p>}
          {result.reason && <p className="mt-1 text-sm">{result.reason}</p>}
          {isLate && !result.late_entry_approved_at && (
            <p className="mt-1 text-sm font-medium">Scan ini belum mengizinkan pemain masuk lapangan. Petugas harus mengesahkan pergantian terlebih dahulu.</p>
          )}
          {result.player_id && (
            <div className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
              <span>{result.team_name ?? "Tim tidak ditemukan"} · No. {result.jersey_number ?? "-"}</span>
              <span>Posisi: {result.position ?? "-"}</span>
              <span>DSP: {result.dsp_status === "STARTER" ? "Starter" : result.dsp_status === "SUBSTITUTE" ? "Cadangan" : "Tidak terdaftar"}</span>
              <span>Screening: {result.screening_status ?? "-"}</span>
              <span>Denda belum lunas: Rp {Number(result.unpaid_fine_amount ?? 0).toLocaleString("id-ID")}</span>
              <span>Sanksi: {result.discipline_status === "CLEAR" ? "Tidak ada" : result.discipline_status}</span>
              {result.checked_in_at && (
                <span className="sm:col-span-2">
                  Check-in {new Date(result.checked_in_at).toLocaleString("id-ID")}
                  {result.checked_in_by_name ? ` · oleh ${result.checked_in_by_name}` : ""}
                </span>
              )}
              {result.late_entry_replaced_player_name && (
                <span className="sm:col-span-2">Pergantian: {result.late_entry_replaced_player_name} keluar · {result.player_name} masuk</span>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function PlayerFace({
  photoUrl,
  playerName,
  large = false,
}: {
  photoUrl: string | null;
  playerName: string;
  large?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const size = large ? "h-20 w-20" : "h-11 w-11";

  return (
    <div className={`grid ${size} shrink-0 place-items-center overflow-hidden rounded-sm border bg-muted`}>
      {photoUrl && !imageFailed ? (
        <img
          src={photoUrl}
          alt={`Foto ${playerName}`}
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <UserRound className="h-6 w-6 text-muted-foreground" aria-label="Foto belum tersedia" />
      )}
    </div>
  );
}
