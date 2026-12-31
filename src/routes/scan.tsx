import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Loader2, ScanLine, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";
import { QRScanner } from "@/components/admin/QRScanner";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { usePublicPlayerPassport } from "@/hooks/usePlayers";
import { useVerifyCard } from "@/hooks/useRefereeCard";
import { formatLicenseLevel } from "@/lib/formatters";
import { useLocation } from "@/lib/navigation";
import { normalizePlayerCheckinCode } from "@/lib/playerCheckIn";
import { cn } from "@/lib/utils";

function HolderPhoto({ url, name }: { url: string | null | undefined; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex h-32 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
      {url && !failed ? (
        <img src={url} alt={`Foto ${name}`} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <UserRound className="h-10 w-10 text-muted-foreground" aria-label="Foto belum ada" />
      )}
    </div>
  );
}

interface CardHolder {
  name: string;
  photoUrl: string | null | undefined;
  details: { label: string; value: string }[];
}

function ScanResult({ status, isValid, holder, note }: {
  status: string;
  isValid: boolean;
  holder?: CardHolder;
  note?: string;
}) {
  const StatusIcon = isValid ? ShieldCheck : ShieldAlert;
  return (
    <section role="status" className="overflow-hidden rounded-md border border-border bg-card">
      <div className={cn("flex items-center gap-3 px-4 py-3", isValid ? "bg-success/15" : "bg-destructive/10")}>
        <StatusIcon className={cn("h-6 w-6 shrink-0", isValid ? "text-success" : "text-destructive")} aria-hidden="true" />
        <h2 className="text-lg font-semibold text-foreground">{status}</h2>
      </div>
      {holder && (
        <div className="flex gap-4 p-4">
          <HolderPhoto url={holder.photoUrl} name={holder.name} />
          <div className="min-w-0 flex-1">
            <p className="break-words text-lg font-semibold leading-tight">{holder.name}</p>
            <dl className="mt-2 space-y-1.5 text-sm">
              {holder.details.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="break-words font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      {note && <p className={cn("px-4 py-3 text-sm text-muted-foreground", holder && "border-t border-border")}>{note}</p>}
    </section>
  );
}

function CheckingCard() {
  return (
    <div role="status" className="flex items-center justify-center gap-3 rounded-md border border-border bg-card py-16 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
      Memeriksa kartu...
    </div>
  );
}

function CheckFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-md border border-border bg-card px-4 py-10 text-center">
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <p className="text-sm">Kartu belum bisa diperiksa. Periksa koneksi internet, lalu coba lagi.</p>
      <Button variant="outline" onClick={onRetry}>Periksa Ulang</Button>
    </div>
  );
}

function PlayerResult({ code }: { code: string }) {
  const { data: passport, isFetching, isError, refetch } = usePublicPlayerPassport(code);
  if (isFetching) return <CheckingCard />;
  if (isError) return <CheckFailed onRetry={() => void refetch()} />;
  if (!passport) {
    return (
      <ScanResult
        status="Kartu tidak sah"
        isValid={false}
        note={`Nomor ${code} tidak terdaftar, belum disahkan, atau pemainnya tidak aktif.`}
      />
    );
  }
  return (
    <>
      <ScanResult
        status="Kartu pemain sah"
        isValid
        holder={{
          name: passport.full_name,
          photoUrl: passport.photo_url,
          details: [
            { label: "Nomor kartu", value: passport.player_id_number },
            { label: "Kategori", value: `${passport.category} · ${passport.age_years} tahun` },
            { label: "Asal", value: passport.current_institution ?? passport.kabupaten_kota_name ?? "Sulawesi Selatan" },
          ],
        }}
        note="Hasil ini hanya memeriksa kartu. Check-in pemain tetap dicatat di halaman pertandingan."
      />
      <Button asChild variant="outline" className="min-h-11 w-full">
        <Link to="/players/verify/$barcode" params={{ barcode: code }}>Lihat Detail</Link>
      </Button>
    </>
  );
}

function RefereeResult({ code }: { code: string }) {
  const { data: result, isFetching, isError, refetch } = useVerifyCard(code);
  if (isFetching) return <CheckingCard />;
  if (isError) return <CheckFailed onRetry={() => void refetch()} />;

  const card = result && "card" in result ? result.card : undefined;
  if (!card) {
    const message = result && "message" in result ? result.message : undefined;
    return (
      <ScanResult
        status="Kartu tidak sah"
        isValid={false}
        note={message ?? "Kode ini bukan kartu pemain atau wasit yang terdaftar."}
      />
    );
  }

  const isActive = card.referee?.is_active !== false;
  const region = card.referee?.kabupaten_kota?.name;
  return (
    <>
      <ScanResult
        status={isActive ? "Kartu wasit sah" : "Wasit nonaktif"}
        isValid={isActive}
        holder={{
          name: card.referee?.full_name ?? "Nama belum tercatat",
          photoUrl: card.referee?.profile_photo_url,
          details: [
            { label: "Nomor kartu", value: card.card_number },
            { label: "Lisensi", value: formatLicenseLevel(card.referee?.license_level) },
            { label: "Asal", value: region ? `AFK ${region}` : "Belum tercatat" },
          ],
        }}
      />
      <Button asChild variant="outline" className="min-h-11 w-full">
        <Link to="/verify/$code" params={{ code }}>Lihat Detail</Link>
      </Button>
    </>
  );
}

function CardReader() {
  const [code, setCode] = useState<string | null>(null);
  const playerCode = code ? normalizePlayerCheckinCode(code) : null;

  if (code === null) {
    return <QRScanner onScan={setCode} scanPrompt="kartu pemain atau wasit" autoStart />;
  }
  return (
    <>
      {playerCode ? <PlayerResult code={playerCode} /> : <RefereeResult code={code} />}
      <Button className="min-h-11 w-full" onClick={() => setCode(null)}>
        <ScanLine className="mr-2 h-4 w-4" aria-hidden="true" />
        Scan Kartu Lain
      </Button>
    </>
  );
}

function CardScan() {
  const { state } = useLocation();
  // Choosing "Scan Check-In" again while a result is showing starts a fresh scan.
  const scanRequest = (state as { scanRequest?: number } | null)?.scanRequest ?? 0;

  return (
    <AppLayout title="Scan Kartu" description="Periksa kartu pemain dan wasit.">
      <div className="mx-auto max-w-md space-y-3 p-4 sm:p-6">
        <CardReader key={scanRequest} />
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/scan")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Scan Kartu - AFP Sulsel" },
      { name: "description", content: "Pindai QR atau barcode untuk memeriksa kartu pemain dan wasit futsal AFP Sulsel." },
      { property: "og:title", content: "Scan Kartu - AFP Sulsel" },
      { property: "og:description", content: "Pindai QR atau barcode untuk memeriksa kartu pemain dan wasit futsal AFP Sulsel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["panitia", "wasit"]} requireProfileComplete>
      <CardScan />
    </ProtectedRoute>
  ),
});
