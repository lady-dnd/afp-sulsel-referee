import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  GraduationCap,
  Loader2,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PlayerCardDigital } from "@/components/player/PlayerCardDigital";
import { usePublicPlayerPassport } from "@/hooks/usePlayers";

function PublicPlayerVerification() {
  const { barcode } = Route.useParams();
  const { data: passport, isLoading, isError } = usePublicPlayerPassport(barcode);

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Memeriksa paspor pemain...
        </div>
      </main>
    );
  }

  if (isError || !passport) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="max-w-md text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-semibold">Paspor pemain tidak dapat diverifikasi</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Barcode tidak ditemukan, belum disahkan, atau status pemain tidak aktif untuk verifikasi
            publik.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            AFP Sulawesi Selatan
          </p>
          <h1 className="mt-2 text-2xl font-bold">Paspor Digital Pemain</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Verifikasi keabsahan identitas melalui barcode unik.
          </p>
        </header>
        <Card className="border-primary/20">
          <CardContent className="space-y-4 p-5 sm:p-7">
            <div className="flex items-start gap-3 rounded-md border border-primary/25 bg-primary/5 p-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div>
                <p className="font-semibold text-primary">{passport.verification_label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Data sensitif seperti NIK, NISN/NIM, dan dokumen identitas tidak ditampilkan.
                </p>
              </div>
            </div>
            <PlayerCardDigital passport={passport} />
            <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 text-primary" />
                <div>
                  <p className="text-xs text-muted-foreground">Kategori usia saat ini</p>
                  <p className="font-medium">
                    {passport.category} · {passport.age_years} tahun
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 text-primary" />
                <div>
                  <p className="text-xs text-muted-foreground">Asal Kabupaten/Kota</p>
                  <p className="font-medium">
                    {passport.kabupaten_kota_name ?? "Sulawesi Selatan"}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2 sm:col-span-2">
                <GraduationCap className="mt-0.5 h-4 w-4 text-primary" />
                <div>
                  <p className="text-xs text-muted-foreground">Jenjang aktif</p>
                  <p className="font-medium">
                    {passport.current_tier ?? "Belum tercatat"}
                    {passport.current_institution ? ` · ${passport.current_institution}` : ""}
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        <section aria-labelledby="player-academic-history-heading">
          <div className="mb-3">
            <h2 id="player-academic-history-heading" className="text-lg font-semibold">
              Riwayat pendidikan
            </h2>
            <p className="text-sm text-muted-foreground">
              Informasi institusi dan tahun tanpa nomor induk pendidikan.
            </p>
          </div>
          {passport.academic_history.length ? (
            <ol className="divide-y divide-border border-y border-border">
              {passport.academic_history.map((study, index) => (
                <li
                  key={`${study.tier}-${study.institution_name}-${study.year_start}-${index}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-3"
                >
                  <div>
                    <p className="font-medium">{study.institution_name}</p>
                    <p className="text-sm text-muted-foreground">
                      {study.tier} ·{" "}
                      {study.status === "aktif"
                        ? "Siswa aktif"
                        : study.status === "tamat"
                          ? "Alumni"
                          : "Pindah"}
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {study.year_start}
                    {study.year_end ? `–${study.year_end}` : "–sekarang"}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="border-y border-border py-4 text-sm text-muted-foreground">
              Riwayat pendidikan belum tersedia.
            </p>
          )}
        </section>
        <p className="text-center text-xs text-muted-foreground">
          Informasi paspor hanya menunjukkan pemain dengan status verifikasi resmi aktif.
        </p>
      </div>
    </main>
  );
}

export const Route = createFileRoute("/players/verify/$barcode")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Verifikasi Paspor Pemain - AFP Sulsel" },
      {
        name: "description",
        content: "Periksa keabsahan paspor digital pemain futsal AFP Sulsel.",
      },
      { property: "og:title", content: "Verifikasi Paspor Pemain - AFP Sulsel" },
      {
        property: "og:description",
        content: "Periksa status identitas dan perjalanan akademik pemain.",
      },
    ],
  }),
  component: PublicPlayerVerification,
});
