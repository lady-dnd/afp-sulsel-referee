import { useState } from "react";
import { Camera, CheckCircle2, ShieldAlert } from "lucide-react";
import { QRScanner } from "@/components/admin/QRScanner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useScreenEventPlayerBarcode } from "@/hooks/useTournamentTeams";
import { normalizePlayerCheckinCode } from "@/lib/playerCheckIn";

export function TournamentPlayerScanPanel({ eventId }: { eventId: string }) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [isValid, setIsValid] = useState<boolean | null>(null);
  const screenBarcode = useScreenEventPlayerBarcode(eventId);

  const submitBarcode = async (value: string) => {
    const barcode = normalizePlayerCheckinCode(value);
    if (!barcode) {
      setIsValid(false);
      setResultMessage("Barcode pemain tidak valid.");
      return;
    }

    try {
      const result = await screenBarcode.mutateAsync(barcode);
      setIsValid(result.is_valid);
      setResultMessage(result.message);
      setScannerOpen(false);
    } catch (error) {
      setIsValid(false);
      setResultMessage(error instanceof Error ? error.message : "Pemeriksaan barcode gagal.");
    }
  };

  return (
    <section className="space-y-4" aria-labelledby="tournament-player-scan-heading">
      <header>
        <h3 id="tournament-player-scan-heading" className="font-semibold">
          Pemeriksaan barcode pemain
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Scan barcode pada kartu pemain untuk memeriksa validasi dan roster kompetisi ini.
        </p>
      </header>
      <Button
        onClick={() => {
          setIsValid(null);
          setResultMessage(null);
          setScannerOpen(true);
        }}
        disabled={screenBarcode.isPending}
      >
        <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
        Scan barcode pemain
      </Button>
      {resultMessage && (
        <div
          className={`flex items-start gap-3 border p-4 ${isValid ? "border-emerald-600/40 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100" : "border-destructive/40 bg-destructive/5 text-destructive"}`}
          role="status"
          aria-live="polite"
        >
          {isValid ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <div>
            <p className="font-medium">{resultMessage}</p>
            {isValid && screenBarcode.data && (
              <p className="mt-1 text-sm">
                {screenBarcode.data.player_name} · {screenBarcode.data.team_name} · No.{" "}
                {screenBarcode.data.jersey_number}
              </p>
            )}
          </div>
        </div>
      )}
      <Dialog open={scannerOpen} onOpenChange={setScannerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Scan kartu pemain</DialogTitle>
            <DialogDescription>Hasil hanya berlaku untuk roster kompetisi ini.</DialogDescription>
          </DialogHeader>
          <QRScanner
            onScan={(value) => void submitBarcode(value)}
            onError={(message) => {
              setIsValid(false);
              setResultMessage(message);
            }}
            onClose={() => setScannerOpen(false)}
            scanPrompt="barcode pemain"
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}
