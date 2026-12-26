import { useState, type FormEvent } from "react";
import { Camera, Check, LoaderCircle, QrCode, RefreshCw, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { QRScanner } from "@/components/admin/QRScanner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useCheckInMatchPlayer,
  useMatchPlayerCheckins,
  type MatchPlayerCheckinRow,
} from "@/hooks/useMatchDiscipline";
import { normalizePlayerCheckinCode } from "@/lib/playerCheckIn";

interface MatchPlayerCheckInProps {
  matchId: string;
  isCheckInOpen: boolean;
}

export function MatchPlayerCheckIn({ matchId, isCheckInOpen }: MatchPlayerCheckInProps) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [barcode, setBarcode] = useState("");
  const checkins = useMatchPlayerCheckins(matchId);
  const checkInPlayer = useCheckInMatchPlayer(matchId);

  const submitCheckIn = async (value: string) => {
    const playerCode = normalizePlayerCheckinCode(value);
    if (!playerCode) {
      toast.error("QR tidak berisi kode ID Card pemain AFP yang valid.");
      return;
    }

    try {
      const result = await checkInPlayer.mutateAsync(playerCode);
      setBarcode("");
      setScannerOpen(false);
      toast.success(
        result.was_already_checked_in
          ? `${result.player_name} sudah check-in sebelumnya.`
          : `${result.player_name} berhasil check-in.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Check-in pemain gagal.");
    }
  };

  const submitManualCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitCheckIn(barcode);
  };

  const rows = checkins.data ?? [];
  const checkedInCount = rows.filter((row) => row.checked_in_at).length;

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
        <div
          className="flex items-center gap-2 text-sm tabular-nums text-muted-foreground"
          aria-live="polite"
        >
          <UserRoundCheck className="h-4 w-4" aria-hidden="true" />
          {checkedInCount} / {rows.length} hadir
        </div>
      </header>

      {isCheckInOpen && (
        <div className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <form
            id="match-player-checkin-code-form"
            className="space-y-2"
            onSubmit={submitManualCode}
          >
            <Label htmlFor="match-player-checkin-code">Kode ID Card</Label>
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
              Scan QR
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
              Catat hadir
            </Button>
          </div>
        </div>
      )}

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
        <div className="divide-y divide-border border-y border-border">
          {rows.map((row: MatchPlayerCheckinRow) => (
            <div key={row.roster_id} className="flex min-h-14 items-center gap-3 py-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-muted font-mono text-sm font-semibold">
                {row.jersey_number}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{row.player_name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {row.team_name} · {row.player_id_number}
                </p>
              </div>
              {row.checked_in_at ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <Check className="h-4 w-4" aria-hidden="true" /> Hadir
                </span>
              ) : (
                <span className="shrink-0 text-xs text-muted-foreground">Belum hadir</span>
              )}
            </div>
          ))}
        </div>
      )}

      {!isCheckInOpen && (
        <p className="text-xs text-muted-foreground">
          Check-in ditutup karena pertandingan tidak lagi berstatus terjadwal atau berlangsung.
        </p>
      )}

      <Dialog open={scannerOpen} onOpenChange={setScannerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Scan QR ID Card Pemain</DialogTitle>
          </DialogHeader>
          <QRScanner
            onScan={(result) => void submitCheckIn(result)}
            onError={(message) => toast.error(message)}
            onClose={() => setScannerOpen(false)}
            scanPrompt="ID Card pemain"
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}
