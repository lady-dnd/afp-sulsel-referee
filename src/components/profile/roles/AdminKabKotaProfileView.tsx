import { Link } from "@/lib/navigation";
import { ArrowUpRight, Building2, MapPin, Phone, Mail, MapPinned } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useSettingsMap } from "@/hooks/useSettings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AdminKabKotaProfileView() {
  const { kabupatenKotaId } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const { settingsMap } = useSettingsMap();
  const region = regions.find((item) => item.id === kabupatenKotaId);
  const afkName = region ? `AFK ${region.name}` : "AFK Kabupaten/Kota belum diatur";

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Identitas wilayah</CardTitle>
          <CardDescription>Wilayah koordinasi dan informasi sekretariat asosiasi.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <div className="flex items-start gap-3">
            <MapPinned className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">AFK Kabupaten/Kota</p>
              <p className="mt-1 font-semibold">{afkName}</p>
            </div>
          </div>
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Building2 className="h-4 w-4 text-primary" />
              Sekretariat AFP Sulsel
            </p>
            {settingsMap?.organization_phone && (
              <a
                className="flex items-center gap-2 text-sm text-primary hover:underline"
                href={`tel:${settingsMap.organization_phone}`}
              >
                <Phone className="h-4 w-4" />
                {settingsMap.organization_phone}
              </a>
            )}
            {settingsMap?.organization_email && (
              <a
                className="flex items-center gap-2 break-all text-sm text-primary hover:underline"
                href={`mailto:${settingsMap.organization_email}`}
              >
                <Mail className="h-4 w-4 shrink-0" />
                {settingsMap.organization_email}
              </a>
            )}
            {settingsMap?.organization_address && (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                {settingsMap.organization_address}
              </p>
            )}
            {!settingsMap?.organization_phone &&
              !settingsMap?.organization_email &&
              !settingsMap?.organization_address && (
                <p className="text-sm text-muted-foreground">
                  Informasi kontak sekretariat belum tersedia.
                </p>
              )}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Koordinasi wilayah</CardTitle>
          <CardDescription>
            Kelola persetujuan event dan koordinasi wasit di wilayah Anda.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/events?view=review">
              Persetujuan event wilayah
              <ArrowUpRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/clubs">Verifikasi klub<ArrowUpRight className="ml-2 h-4 w-4" /></Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/schools">Verifikasi sekolah<ArrowUpRight className="ml-2 h-4 w-4" /></Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/referees">
              Daftar wasit terdaftar
              <ArrowUpRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/events/calendar">Kalender wilayah<ArrowUpRight className="ml-2 h-4 w-4" /></Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
