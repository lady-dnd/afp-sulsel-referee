import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useEvents, getEventStatusDisplay, type EventStatus } from "@/hooks/useEvents";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { CalendarDays, LayoutDashboard, PlusCircle, Trophy } from "lucide-react";
import { useMemo } from "react";

function OrganizerDashboard() {
  const { user, profile, registrationStatus } = useAuth();
  const { data: events = [], isLoading } = useEvents();
  const { data: regions = [] } = useKabupatenKotaList();

  const myEvents = useMemo(() => events.filter((event) =>
    event.organizer_user_id === user?.id || event.created_by === user?.id
  ), [events, user?.id]);

  const regionName = regions.find((region) => region.id === profile?.kabupaten_kota_id)?.name;
  const approvedCount = myEvents.filter((event) => event.status === "DISETUJUI").length;
  const pendingCount = myEvents.filter((event) => event.status === "DIAJUKAN").length;
  const completedCount = myEvents.filter((event) => event.status === "SELESAI").length;

  return (
    <AppLayout title="Dashboard Penyelenggara">
      <div className="mx-auto max-w-6xl space-y-5 p-4 pb-10 sm:p-6">
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><LayoutDashboard className="h-5 w-5" />Profil Penyelenggara</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-lg font-semibold">{profile?.full_name || "Panitia Pelaksana"}</p>
              <p className="text-sm text-muted-foreground">{regionName || "Wilayah belum ditentukan"}</p>
            </div>
            <Badge variant={registrationStatus === "approved" ? "default" : "outline"}>
              {registrationStatus === "approved" ? "Akun Terverifikasi" : "Status Akun: " + (registrationStatus || "Menunggu")}
            </Badge>
          </CardContent>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Total Turnamen Dikelola", myEvents.length],
            ["Turnamen Berjalan / Disetujui", approvedCount],
            ["Menunggu Pengesahan", pendingCount],
            ["Turnamen Selesai", completedCount],
          ].map(([label, value]) => (
            <Card key={String(label)}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-2 text-3xl font-bold text-primary">{isLoading ? "…" : value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="p-4"><Trophy className="mb-3 h-5 w-5 text-primary" /><Button asChild className="w-full"><Link to="/tournament-control-center">Buka Pusat Kendali Turnamen</Link></Button></CardContent></Card>
          <Card><CardContent className="p-4"><PlusCircle className="mb-3 h-5 w-5 text-primary" /><Button asChild variant="outline" className="w-full"><Link to="/events/submit">Ajukan Turnamen Baru</Link></Button></CardContent></Card>
          <Card><CardContent className="p-4"><CalendarDays className="mb-3 h-5 w-5 text-primary" /><Button asChild variant="outline" className="w-full"><Link to="/events/calendar">Cek Kalender Wilayah</Link></Button></CardContent></Card>
        </div>

        <Card>
          <CardHeader><CardTitle>Turnamen Saya</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {myEvents.map((event) => {
              const status = getEventStatusDisplay(event.status as EventStatus);
              return (
                <Card key={event.id} className="shadow-none">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <p className="font-semibold">{event.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{event.location || regionName || "Lokasi belum ditentukan"}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Badge variant="outline">{status.label}</Badge>
                        <Badge variant={event.recommendation_token ? "default" : "secondary"}>
                          {event.recommendation_token ? "Rekomendasi Terbit" : "Menunggu Verifikasi"}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" asChild><Link to={`/tournament-control-center?eventId=${event.id}`}>Pusat Kendali Turnamen</Link></Button>
                      <Button size="sm" variant="outline" asChild><Link to={`/events/${event.id}`}>Lihat Detail</Link></Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {!isLoading && myEvents.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">Belum ada turnamen yang dikelola oleh akun ini.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/organizer-dashboard")({
  ssr: false,
  head: () => ({ meta: [{ title: "Dashboard Penyelenggara - AFP Sulsel" }] }),
  component: () => (
    <ProtectedRoute requireRole="panitia" requireProfileComplete>
      <OrganizerDashboard />
    </ProtectedRoute>
  ),
});
