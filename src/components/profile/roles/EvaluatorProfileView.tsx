import { Link } from "@/lib/navigation";
import { ArrowUpRight, ClipboardCheck, MapPin, Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useRefereeAssessmentStats } from "@/hooks/useRefereeAssessments";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function EvaluatorProfileView() {
  const { user, profile, kabupatenKotaId } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const { data: stats, isLoading, isError } = useRefereeAssessmentStats(user?.id);
  const regionName =
    regions.find((region) => region.id === kabupatenKotaId)?.name ?? "Wilayah belum diatur";

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Kredensial penilai</CardTitle>
          <CardDescription>Identitas dan cakupan penilaian akun evaluator.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted-foreground">Nama resmi</p>
            <p className="mt-1 font-medium">
              {profile?.full_name ?? user?.user_metadata?.full_name ?? "Nama belum tersedia"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Kategori</p>
            <p className="mt-1 font-medium">Assessor / Evaluator Wasit</p>
          </div>
          <div className="flex items-start gap-2 sm:col-span-2">
            <MapPin className="mt-0.5 h-4 w-4 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Wilayah asal</p>
              <p className="mt-1 font-medium">{regionName}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Statistik evaluasi</CardTitle>
          <CardDescription>Penilaian yang sudah diterbitkan oleh akun ini.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-md border border-border p-4">
            <p className="text-sm text-muted-foreground">Total pertandingan dinilai</p>
            <p className="mt-2 text-2xl font-semibold">
              {isLoading ? "Memuat..." : isError ? "-" : (stats?.total ?? 0)}
            </p>
          </div>
          <div className="rounded-md border border-border p-4">
            <p className="text-sm text-muted-foreground">Rata-rata skor</p>
            <p className="mt-2 text-2xl font-semibold">
              {isLoading ? "Memuat..." : isError ? "-" : (stats?.average ?? "-")}
            </p>
          </div>
          {isError && (
            <p className="text-sm text-destructive sm:col-span-2" role="alert">
              Statistik belum dapat dimuat.
            </p>
          )}
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/referee-assessments/new">
            <Plus className="mr-2 h-4 w-4" />
            Input Penilaian Baru
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/admin/referee-performance">
            Kinerja Wasit
            <ArrowUpRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/events/calendar">
            Kalender Turnamen Wilayah
            <ArrowUpRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </div>
    </div>
  );
}
