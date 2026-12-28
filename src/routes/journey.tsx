import { createFileRoute } from "@tanstack/react-router";
import { BadgeCheck, GraduationCap, Milestone, UserRound } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";

const journeys = [
  {
    title: "Journey Pemain",
    icon: UserRound,
    current: "Registrasi organisasi, verifikasi identitas, paspor pemain, dan riwayat kompetisi.",
    planned: "Profil pemain/wali, perjalanan perkembangan, dan statistik karier yang tervalidasi.",
  },
  {
    title: "Journey Pelatih",
    icon: GraduationCap,
    current: "Pendaftaran official tim dan direktori pelatih berdasarkan afiliasi organisasi.",
    planned: "Profil pelatih, verifikasi lisensi, pembelajaran, dan catatan pembinaan.",
  },
  {
    title: "Journey Wasit",
    icon: BadgeCheck,
    current: "Profil, lisensi, kebugaran, penugasan, asesmen, pembelajaran, dan honor.",
    planned: "Perjalanan kompetensi terpadu dengan progres, tindak lanjut asesmen, dan validasi wilayah.",
  },
];

function JourneyPreview() {
  return (
    <AppLayout title="Journey Futsal">
      <main className="mx-auto max-w-5xl space-y-5 p-4 pb-10 sm:p-6">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Milestone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Journey Futsal</h1>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Penyatuan perjalanan perkembangan pemain, pelatih, dan wasit sedang disiapkan.
              </p>
            </div>
          </div>
          <Badge variant="secondary">Dalam Pengembangan</Badge>
        </header>

        <div className="grid gap-4 md:grid-cols-3">
          {journeys.map((journey) => {
            const Icon = journey.icon;
            return (
              <Card key={journey.title}>
                <CardHeader className="space-y-3">
                  <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                  <CardTitle className="text-base">{journey.title}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <div>
                    <p className="font-medium">Sudah tersedia</p>
                    <p className="mt-1 text-muted-foreground">{journey.current}</p>
                  </div>
                  <div className="border-t border-border pt-3">
                    <p className="font-medium">Tahap pengembangan</p>
                    <p className="mt-1 text-muted-foreground">{journey.planned}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <p className="border-l-2 border-primary/40 py-1 pl-3 text-sm text-muted-foreground">
          Fitur operasional yang sudah tersedia tetap dapat dibuka melalui menu Pemain, Pelatih,
          dan Wasit. Halaman ini tidak mengubah akses atau status fitur tersebut.
        </p>
      </main>
    </AppLayout>
  );
}

export const Route = createFileRoute("/journey")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Journey Futsal - AFP Sulsel" },
      { name: "description", content: "Status pengembangan journey pemain, pelatih, dan wasit." },
    ],
  }),
  component: () => (
    <ProtectedRoute
      requireRole={[
        "admin_provinsi",
        "admin_kab_kota",
        "manajer_klub",
        "official_sekolah",
        "wasit",
        "evaluator",
      ]}
      requireProfileComplete
    >
      <JourneyPreview />
    </ProtectedRoute>
  ),
});