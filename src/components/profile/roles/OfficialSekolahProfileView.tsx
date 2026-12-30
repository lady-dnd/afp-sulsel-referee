import { Link } from "@/lib/navigation";
import { GraduationCap, MapPin, Phone, Users, ShieldCheck, Trophy, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";

export function OfficialSekolahProfileView() {
  const { data: entity, isLoading } = useMyOrganizationSummary("school");

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2"><GraduationCap className="h-5 w-5 text-primary" />Profil Tim Sekolah</CardTitle>
              <CardDescription>Identitas sekolah dan legalitas tim futsal pelajar.</CardDescription>
            </div>
            {entity && (
              <Badge variant={entity.verification_status === "verified" ? "default" : entity.verification_status === "rejected" ? "destructive" : "secondary"}>
                {entity.verification_status === "verified" ? "Terverifikasi AFK" : entity.verification_status === "rejected" ? "Ditolak, perlu perbaikan" : "Menunggu Verifikasi AFK"}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Memuat profil sekolah...</p>
          ) : entity ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><p className="text-xs text-muted-foreground">Nama Sekolah Resmi</p><p className="mt-1 text-base font-semibold">{entity.name}</p>{entity.npsn && <p className="text-xs text-muted-foreground">NPSN: {entity.npsn}</p>}</div>
                <div><p className="text-xs text-muted-foreground">Wilayah Asosiasi (AFK)</p><p className="mt-1 flex items-center gap-1.5 font-medium"><MapPin className="h-4 w-4 text-primary" />{entity.region_name ?? "Wilayah belum diatur"}</p></div>
                <div><p className="text-xs text-muted-foreground">Kontak Pembina / Official</p><p className="mt-1 flex items-center gap-1.5 font-medium"><Phone className="h-4 w-4 text-primary" />{entity.phone ?? "Kontak belum diisi"}</p></div>
                <div><p className="text-xs text-muted-foreground">Alamat Sekolah</p><p className="mt-1 text-sm font-medium">{entity.address ?? "Alamat belum diisi"}</p></div>
              </div>
              {entity.verification_status === "rejected" && entity.verification_notes && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">Alasan penolakan: {entity.verification_notes}</p>}
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-md border border-border p-3"><Users className="h-5 w-5 text-primary" /><div><p className="text-xs text-muted-foreground">Atlet Siswa Terdaftar</p><p className="text-lg font-bold">{entity.total_players ?? 0} Siswa</p></div></div>
                <div className="flex items-center gap-3 rounded-md border border-border p-3"><ShieldCheck className="h-5 w-5 text-primary" /><div><p className="text-xs text-muted-foreground">Siswa Terverifikasi</p><p className="text-lg font-bold">{entity.verified_players ?? 0} Siswa</p></div></div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Belum ada entitas sekolah terdaftar. Silakan lengkapi identitas sekolah pada dashboard.</p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild><Link to="/school-dashboard"><Trophy className="mr-2 h-4 w-4" />Buka Dashboard Sekolah</Link></Button>
            <Button variant="outline" asChild><Link to="/players">Registrasi Siswa Baru</Link></Button>
            <Button variant="outline" asChild><Link to="/events">Turnamen Antarsekolah<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
