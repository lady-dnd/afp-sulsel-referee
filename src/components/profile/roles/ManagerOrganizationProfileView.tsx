import { Building2, MapPin, Phone } from "lucide-react";
import { Link } from "@/lib/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import { useAuth } from "@/contexts/AuthContext";

export function ManagerOrganizationProfileView() {
  const { role } = useAuth();
  const { data: entity, isLoading } = useMyOrganizationSummary();
  const targetDashboard = role === "official_sekolah" ? "/school-dashboard" : "/club-dashboard";
  const targetLabel = role === "official_sekolah" ? "Buka Dashboard Sekolah" : "Buka Dashboard Klub";
  const roleLabel = role === "manajer_klub" ? "Manajer Klub Futsal" : "Official / Pembina Tim Sekolah";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" />{roleLabel}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Memuat profil organisasi...</p>
        ) : entity ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{entity.name}</p>
              <Badge variant={entity.verification_status === "verified" ? "default" : entity.verification_status === "rejected" ? "destructive" : "secondary"}>
                {entity.verification_status === "verified" ? "Terverifikasi AFK" : entity.verification_status === "rejected" ? "Ditolak, perlu perbaikan" : "Menunggu Verifikasi AFK"}
              </Badge>
            </div>
            {entity.verification_status === "rejected" && entity.verification_notes && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
                Alasan penolakan: {entity.verification_notes}
              </p>
            )}
            <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
              <p className="flex items-center gap-2"><MapPin className="h-4 w-4" />{entity.region_name ?? "Wilayah belum diatur"}</p>
              <p className="flex items-center gap-2"><Phone className="h-4 w-4" />{entity.phone ?? "Kontak belum diisi"}</p>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Belum ada entitas organisasi yang terdaftar.</p>
        )}
        <Link to={targetDashboard}><Button>{targetLabel}</Button></Link>
      </CardContent>
    </Card>
  );
}
