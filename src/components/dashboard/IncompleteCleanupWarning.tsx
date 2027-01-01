import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function IncompleteCleanupWarning({
  cleanupAfter,
  destination,
}: {
  cleanupAfter: string;
  destination: "/onboarding" | "/profile/complete";
}) {
  const deadline = new Date(cleanupAfter);
  const daysLeft = Math.max(0, Math.ceil((deadline.getTime() - Date.now()) / 86_400_000));
  const deadlineLabel = Number.isNaN(deadline.getTime())
    ? cleanupAfter
    : new Intl.DateTimeFormat("id-ID", { dateStyle: "long" }).format(deadline);

  return (
    <Alert className="border-warning/50 bg-warning/10">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>Akun belum lengkap</AlertTitle>
      <AlertDescription className="mt-1 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>
          {daysLeft > 0 ? `Lengkapi dalam ${daysLeft} hari` : "Batas waktu telah lewat"}. Akun dapat dihapus otomatis setelah {deadlineLabel} jika tetap belum lengkap.
        </span>
        <Button asChild size="sm" className="shrink-0">
          <Link to={destination}>Lengkapi Profil Sekarang</Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
}