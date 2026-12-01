import { Link } from "@/lib/navigation";
import { ArrowUpRight, BookOpen, IdCard, MessageCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { BankAccountForm } from "@/components/profile/BankAccountForm";
import { RefereeLogbook } from "@/components/referee/RefereeLogbook";
import { RefereePerformanceCard } from "@/components/referee/RefereePerformanceCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useProfile } from "@/hooks/useProfile";
import { useRefereeContact } from "@/hooks/useRefereeContact";

const licenseLabels: Record<string, string> = {
  level_3: "Level 3",
  level_2: "Level 2",
  level_1: "Level 1",
};

export function WasitProfileView() {
  const { user, kabupatenKotaId } = useAuth();
  const { data: profile } = useProfile();
  const { data: refereeContact } = useRefereeContact();

  return (
    <div className="space-y-5">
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
      </div>
    </div>
  );
}
