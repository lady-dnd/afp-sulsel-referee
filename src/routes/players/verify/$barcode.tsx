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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { usePublicPlayerPassport } from "@/hooks/usePlayers";
import { usePlayerCareerStats } from "@/hooks/usePlayerCareer";
import { calculateGoalRatio } from "@/lib/playerCareerStats";
import { downloadTournamentCertificatePdf } from "@/lib/pdf/tournamentCertificatesPdf";

function PublicPlayerVerification() {
  const { barcode } = Route.useParams();
  const { data: passport, isLoading, isError } = usePublicPlayerPassport(barcode);
  const career = usePlayerCareerStats(barcode);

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
        <Tabs defaultValue="profile">
          <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-4">
            <TabsTrigger value="profile">Profil &amp; Identitas</TabsTrigger>
            <TabsTrigger value="stats">Statistik Karir</TabsTrigger>
            <TabsTrigger value="matches">Match Log</TabsTrigger>
            <TabsTrigger value="awards">Lemari Prestasi</TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="mt-4">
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
          </TabsContent>

          <TabsContent value="stats" className="mt-4">
            <Card><CardContent className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
              {[
                ["Total Laga", career.data?.totalMatches ?? 0],
                ["Menit Bermain", career.data?.estimatedMinutesPlayed ?? 0],
                ["Gol", career.data?.totalGoals ?? 0],
                ["Assist", career.data?.totalAssists ?? 0],
                ["Kartu Kuning", career.data?.yellowCards ?? 0],
                ["Kartu Merah", career.data?.redCards ?? 0],
                ["Clean Sheet", career.data?.cleanSheets ?? 0],
                ["Rasio Gol/Laga", calculateGoalRatio(career.data?.totalGoals ?? 0, career.data?.totalMatches ?? 0)],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-xl font-semibold">{value}</p>
                </div>
              ))}
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="matches" className="mt-4">
            <Card><CardContent className="p-0">
              <div className="overflow-x-auto"><Table>
                <TableHeader><TableRow><TableHead>Tanggal</TableHead><TableHead>Pertandingan</TableHead><TableHead>Skor</TableHead><TableHead>Peran</TableHead><TableHead>Insiden</TableHead></TableRow></TableHeader>
                <TableBody>
                  {(career.data?.matchHistory ?? []).map((match) => (
                    <TableRow key={match.matchId}>
                      <TableCell>{match.matchDate}</TableCell>
                      <TableCell>{match.teamName} vs {match.opponentName}</TableCell>
                      <TableCell>{match.teamScore}-{match.opponentScore}</TableCell>
                      <TableCell>{match.lineupRole}</TableCell>
                      <TableCell>{match.incidentMarks.map((incident) =>
                        incident.incidentTypeCode === "goal" || incident.incidentTypeCode === "penalty_goal"
                          ? `⚽ ${incident.minute}'`
                          : incident.incidentTypeCode === "yellow_card" ? `🟨 ${incident.minute}'` : `🟥 ${incident.minute}'`
                      ).join(" · ")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table></div>
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="awards" className="mt-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {(career.data?.certificatesList ?? []).map((certificate) => (
                <Card key={certificate.id}><CardContent className="space-y-3 p-4">
                  <p className="text-xs text-muted-foreground">{certificate.certificateNumber}</p>
                  <p className="font-semibold">{certificate.achievementLabel ?? certificate.certificateType}</p>
                  <Button size="sm" variant="outline" onClick={() => void downloadTournamentCertificatePdf({
                    certificateNumber: certificate.certificateNumber,
                    certificateType: certificate.certificateType,
                    recipientName: certificate.recipientName,
                    recipientRole: certificate.recipientRole,
                    teamName: certificate.teamName,
                    achievementLabel: certificate.achievementLabel,
                    tournamentName: "Turnamen AFP Sulsel",
                    issuedAt: new Date(certificate.issuedAt).toLocaleDateString("id-ID"),
                    verificationCode: certificate.verificationCode,
                  })}>Unduh e-Sertifikat</Button>
                </CardContent></Card>
              ))}
              {(career.data?.certificatesList ?? []).length === 0 && <p className="text-sm text-muted-foreground">Belum ada sertifikat atau penghargaan resmi.</p>}
            </div>
          </TabsContent>
        </Tabs>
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
