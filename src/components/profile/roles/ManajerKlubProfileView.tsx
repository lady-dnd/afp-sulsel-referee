import { Link } from "@/lib/navigation";
import { Building2, MapPin, Phone, Users, ShieldCheck, Trophy, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";

export function ManajerKlubProfileView() {
  const { data: entity, isLoading } = useMyOrganizationSummary("club");

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" />Profil Klub Futsal</CardTitle>
              <CardDescription>Identitas resmi klub dan status keanggotaan asosiasi.</CardDescription>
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
            <p className="text-sm text-muted-foreground">Memuat profil klub...</p>
          ) : entity ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><p className="text-xs text-muted-foreground">Nama Klub Resmi</p><p className="mt-1 text-base font-semibold">{entity.name}</p>{entity.code && <p className="text-xs text-muted-foreground">Kode: {entity.code}</p>}</div>
                <div><p className="text-xs text-muted-foreground">Wilayah Asosiasi (AFK)</p><p className="mt-1 flex items-center gap-1.5 font-medium"><MapPin className="h-4 w-4 text-primary" />{entity.region_name ?? "Wilayah belum diatur"}</p></div>
                <div><p className="text-xs text-muted-foreground">Kontak Resmi Manajemen</p><p className="mt-1 flex items-center gap-1.5 font-medium"><Phone className="h-4 w-4 text-primary" />{entity.phone ?? "Kontak belum ditambahkan"}</p></div>
                <div><p className="text-xs text-muted-foreground">Alamat / Homebase</p><p className="mt-1 text-sm font-medium">{entity.address ?? "Alamat belum ditambahkan"}</p></div>
              </div>
              {entity.verification_status === "rejected" && entity.verification_notes && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">Alasan penolakan: {entity.verification_notes}</p>}
              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-md border border-border p-3"><Users className="h-5 w-5 text-primary" /><div><p className="text-xs text-muted-foreground">Pemain Terdaftar</p><p className="text-lg font-bold">{entity.total_players ?? 0} Atlet</p></div></div>
                <div className="flex items-center gap-3 rounded-md border border-border p-3"><ShieldCheck className="h-5 w-5 text-primary" /><div><p className="text-xs text-muted-foreground">Pemain Terverifikasi</p><p className="text-lg font-bold">{entity.verified_players ?? 0} Atlet</p></div></div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Belum ada klub terdaftar. Silakan lengkapi pendaftaran klub pada dashboard.</p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild><Link to="/club-dashboard"><Trophy className="mr-2 h-4 w-4" />Buka Dashboard Klub</Link></Button>
            <Button variant="outline" asChild><Link to="/players">Registrasi Pemain</Link></Button>
            <Button variant="outline" asChild><Link to="/events">Roster Turnamen<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
