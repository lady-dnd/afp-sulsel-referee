import { Link } from "@/lib/navigation";
import { ArrowUpRight, BookOpen, IdCard, MessageCircle, CalendarCheck2, BriefcaseBusiness, MapPin, Wallet, MessagesSquare } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { BankAccountForm } from "@/components/profile/BankAccountForm";
import { RefereeLogbook } from "@/components/referee/RefereeLogbook";
import { RefereePerformanceCard } from "@/components/referee/RefereePerformanceCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useProfile } from "@/hooks/useProfile";
import { useRefereeContact } from "@/hooks/useRefereeContact";
import { useRefereeLogbook } from "@/hooks/useRefereeLogbook";
import { getFitnessDaysRemaining, getFitnessTestStatus } from "@/lib/refereeEligibility";
import { Badge } from "@/components/ui/badge";

const licenseLabels: Record<string, string> = {
  level_3: "Level 3",
  level_2: "Level 2",
  level_1: "Level 1",
};

export function WasitProfileView() {
  const { user, kabupatenKotaId } = useAuth();
  const { data: profile } = useProfile();
  const { data: refereeContact } = useRefereeContact();
  const { data: logbook } = useRefereeLogbook(user?.id ?? "");
  const today = new Date().toISOString().slice(0, 10);
  const fitnessStatus = getFitnessTestStatus(logbook?.fitnessTests ?? [], today);
  const fitnessDays = getFitnessDaysRemaining(logbook?.fitnessTests ?? [], today);
  const fitnessLabel = fitnessStatus === "passed"
    ? (fitnessDays !== null && fitnessDays <= 60 ? "Due Soon" : "Passed")
    : fitnessStatus === "failed"
      ? "Stale"
      : fitnessStatus === "stale"
        ? "Stale"
        : "Missing";

  return (
    <div className="space-y-5">
      <Card className="border-primary/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><CalendarCheck2 className="h-5 w-5 text-primary" />Kesiapan Penugasan</CardTitle>
          <CardDescription>Kelayakan lisensi seumur hidup dan Annual Fitness Test 365 hari.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Lisensi Aktif</p><p className="mt-1 font-semibold">{profile?.license_level ? (licenseLabels[profile.license_level] ?? profile.license_level) : "Belum tercatat"}</p><Badge className="mt-2">Aktif · Seumur Hidup</Badge></div>
          <div className="rounded-md border border-border p-3"><p className="text-xs text-muted-foreground">Annual Fitness Test</p><p className="mt-1 font-semibold">{fitnessLabel}</p><p className="mt-1 text-sm text-muted-foreground">{fitnessDays !== null ? `Tersisa ${fitnessDays} hari kelayakan` : "Belum ada hasil fitness yang berlaku"}</p></div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Identitas Personal</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <p className="flex items-center gap-2 text-sm"><CalendarCheck2 className="h-4 w-4 text-primary" />Usia/Tanggal lahir: {profile?.birth_date ?? "Belum diisi"}</p>
          <p className="flex items-center gap-2 text-sm"><MapPin className="h-4 w-4 text-primary" />AFK / Kabupaten-Kota: {profile?.kabupaten_kota?.name ? `AFK ${profile.kabupaten_kota.name}` : "Belum diisi"}</p>
          <p className="flex items-center gap-2 text-sm"><BriefcaseBusiness className="h-4 w-4 text-primary" />Pekerjaan: {profile?.occupation ?? "Belum diisi"}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Lisensi wasit</CardTitle>
          <CardDescription>
            Lisensi wasit bersifat permanen dan tidak memiliki tanggal kedaluwarsa.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Tingkat lisensi</p>
            <p className="mt-1 text-lg font-semibold">
              {profile?.license_level
                ? (licenseLabels[profile.license_level] ?? profile.license_level)
                : "Belum tercatat"}
            </p>
          </div>
          <p className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-medium text-primary">
            Status: Aktif (Berlaku Seumur Hidup)
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Kontak WhatsApp</CardTitle>
          <CardDescription>Nomor ini digunakan untuk komunikasi penugasan.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm">
            <MessageCircle className="h-4 w-4 text-primary" />
            {refereeContact?.whatsapp_number ?? "Nomor belum ditambahkan"}
          </p>
          <p className="text-xs text-muted-foreground">
            Perbarui nomor melalui tombol Edit Profil di atas.
          </p>
        </CardContent>
      </Card>
      <BankAccountForm />
      {user?.id && (
        <RefereeLogbook
          refereeId={user.id}
          refereeName={profile?.full_name ?? "Wasit"}
          regionId={kabupatenKotaId ?? undefined}
        />
      )}
      {user?.id && <RefereePerformanceCard refereeId={user.id} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild>
          <Link to="/referee/id-card">
            <IdCard className="mr-2 h-4 w-4" />
            ID Card
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/referee/events">
            <BookOpen className="mr-2 h-4 w-4" />
            Event Saya
            <ArrowUpRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/referee/honor"><Wallet className="mr-2 h-4 w-4" />Riwayat Honor</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/referee/discussions"><MessagesSquare className="mr-2 h-4 w-4" />Forum LOTG</Link>
        </Button>
      </div>
    </div>
  );
}
