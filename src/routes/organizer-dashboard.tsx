import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Link } from "@/lib/navigation";
import { BannerCarousel } from "@/components/banners/BannerCarousel";
import { useAuth } from "@/contexts/AuthContext";
import { useEvents, getEventStatusDisplay, type EventStatus, type Event } from "@/hooks/useEvents";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { ArrowUpDown, CalendarDays, LayoutDashboard, PlusCircle, Search, Trophy, Download, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { buildRecommendationPdfPayload, downloadEventRecommendationPdf } from "@/lib/pdf/eventRecommendationPdf";
import { toast } from "sonner";

export function getRecommendationStatusMeta(event: Event) {
  if (event.recommendation_token || event.recommendation_status === "issued") {
    return { label: "Resmi Terbit", variant: "default" as const, canDownload: true };
  }
  if (event.status === "DISETUJUI" || event.recommendation_status === "waiting_referee_assignment") {
    return { label: "Menunggu Penugasan Wasit", variant: "secondary" as const, canDownload: false };
  }
  return { label: "Menunggu Persetujuan", variant: "outline" as const, canDownload: false };
}

function OrganizerDashboard() {
  const { user, profile, registrationStatus } = useAuth();
  const { data: events = [], isLoading } = useEvents();
  const { data: regions = [] } = useKabupatenKotaList();

  const myEvents = useMemo(() => events.filter((event) =>
    event.organizer_user_id === user?.id || event.created_by === user?.id
  ), [events, user?.id]);

  const [searchQuery, setSearchQuery] = useState("");
  const [eventStatusFilter, setEventStatusFilter] = useState("SEMUA");
  const [recommendationFilter, setRecommendationFilter] = useState("SEMUA");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const regionName = regions.find((region) => region.id === profile?.kabupaten_kota_id)?.name;
  const approvedCount = myEvents.filter((event) => event.status === "DISETUJUI").length;
  const pendingCount = myEvents.filter((event) => event.status === "DIAJUKAN").length;
  const completedCount = myEvents.filter((event) => event.status === "SELESAI").length;

  const getEventTimeStatus = (event: Event) => {
    const today = new Date().toISOString().slice(0, 10);
    if (event.status === "SELESAI" || (event.end_date && event.end_date < today)) return "Selesai";
    if (event.start_date && event.start_date <= today && (!event.end_date || event.end_date >= today)) return "Sedang Berlangsung";
    return "Akan Datang";
  };

  const formatEventDate = (event: Event) => {
    if (!event.start_date) return "Tanggal belum ditentukan";
    const formatDate = (value: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
    return event.end_date && event.end_date !== event.start_date
      ? `${formatDate(event.start_date)} - ${formatDate(event.end_date)}`
      : formatDate(event.start_date);
  };

  const filteredEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return myEvents
      .filter((event) => {
        const matchesSearch = !query || `${event.name} ${event.location || ""}`.toLowerCase().includes(query);
        const matchesEventStatus = eventStatusFilter === "SEMUA" || getEventTimeStatus(event) === eventStatusFilter;
        const recommendationMeta = getRecommendationStatusMeta(event);
        const matchesRecommendation = recommendationFilter === "SEMUA"
          || (recommendationFilter === "TERBIT" && recommendationMeta.label === "Resmi Terbit")
          || (recommendationFilter === "MENUNGGU_WASIT" && recommendationMeta.label === "Menunggu Penugasan Wasit")
          || (recommendationFilter === "MENUNGGU_PERSETUJUAN" && recommendationMeta.label === "Menunggu Persetujuan");
        return matchesSearch && matchesEventStatus && matchesRecommendation;
      })
      .sort((a, b) => {
        const aDate = a.start_date || "";
        const bDate = b.start_date || "";
        return sortDirection === "asc" ? aDate.localeCompare(bDate) : bDate.localeCompare(aDate);
      });
  }, [myEvents, searchQuery, eventStatusFilter, recommendationFilter, sortDirection]);

  const [downloadingRecommendationId, setDownloadingRecommendationId] = useState<string | null>(null);

  const handleDownloadRecommendation = async (event: Event) => {
    if (!event.recommendation_token) return;
    setDownloadingRecommendationId(event.id);
    try {
      const { data, error } = await supabase.rpc("verify_official_document", {
        p_verification_token: event.recommendation_token,
      });
      if (error) throw error;
      const result = data as {
        valid?: boolean;
        document?: Parameters<typeof buildRecommendationPdfPayload>[0];
      } | null;
      if (!result?.valid || !result.document) throw new Error("Dokumen rekomendasi tidak valid.");
      const verificationUrl = new URL(`/verify/${encodeURIComponent(event.recommendation_token)}`, window.location.origin).toString();
      const payload = buildRecommendationPdfPayload(result.document, event.recommendation_token, verificationUrl);
      await downloadEventRecommendationPdf(payload, `${result.document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Surat Rekomendasi gagal diunduh.");
    } finally {
      setDownloadingRecommendationId(null);
    }
  };

  const handleCopyVerificationLink = async (event: Event) => {
    if (!event.recommendation_token) return;
    const link = new URL(`/verify/${encodeURIComponent(event.recommendation_token)}`, window.location.origin).toString();
    await navigator.clipboard.writeText(link);
    toast.success("Tautan verifikasi berhasil disalin.");
  };

  return (
    <AppLayout title="Dashboard Penyelenggara" eyebrow="Operasional panitia" description="Kelola event dan kegiatan penyelenggaraan Anda.">
      <div className="mx-auto max-w-6xl space-y-5 p-4 pb-10 sm:p-6">
        <Card className="border-border/80 shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><LayoutDashboard className="h-5 w-5 text-primary" />Profil Penyelenggara</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{profile?.full_name || "Panitia Pelaksana"}</p>
              <p className="text-sm text-muted-foreground">{regionName || "Wilayah belum ditentukan"}</p>
            </div>
            <Badge variant={registrationStatus === "approved" ? "default" : "outline"}>
              {registrationStatus === "approved" ? "Akun Terverifikasi" : "Status Akun: " + (registrationStatus || "Menunggu")}
            </Badge>
          </CardContent>
        </Card>

        <BannerCarousel
          placement="dashboard"
          regionId={profile?.kabupaten_kota_id ?? undefined}
          role="panitia"
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
          <Card><CardContent className="p-4"><Trophy className="mb-3 h-5 w-5 text-primary" /><Button asChild className="min-h-12 w-full whitespace-normal"><Link to="/tournament-control-center">Buka Pusat Kendali Turnamen</Link></Button></CardContent></Card>
          <Card><CardContent className="p-4"><PlusCircle className="mb-3 h-5 w-5 text-primary" /><Button asChild variant="outline" className="min-h-12 w-full whitespace-normal"><Link to="/events/submit">Ajukan Turnamen Baru</Link></Button></CardContent></Card>
          <Card><CardContent className="p-4"><CalendarDays className="mb-3 h-5 w-5 text-primary" /><Button asChild variant="outline" className="min-h-12 w-full whitespace-normal"><Link to="/events/calendar">Cek Kalender Wilayah</Link></Button></CardContent></Card>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <CardTitle>Turnamen Saya</CardTitle>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-56">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input className="pl-9" placeholder="Cari turnamen atau lokasi" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
                </div>
                <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={eventStatusFilter} onChange={(event) => setEventStatusFilter(event.target.value)}>
                  <option value="SEMUA">Semua Status Event</option>
                  <option value="Akan Datang">Akan Datang</option>
                  <option value="Sedang Berlangsung">Sedang Berlangsung</option>
                  <option value="Selesai">Selesai</option>
                </select>
                <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={recommendationFilter} onChange={(event) => setRecommendationFilter(event.target.value)}>
                  <option value="SEMUA">Semua Rekomendasi</option>
                  <option value="TERBIT">Resmi Terbit</option>
                  <option value="MENUNGGU_WASIT">Menunggu Penugasan Wasit</option>
                  <option value="MENUNGGU_PERSETUJUAN">Menunggu Persetujuan</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nama Turnamen &amp; Lokasi</TableHead>
                    <TableHead>Status Event</TableHead>
                    <TableHead>Status Pengajuan</TableHead>
                    <TableHead>Status Rekomendasi</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">Memuat turnamen...</TableCell></TableRow>
                  ) : filteredEvents.map((event) => {
                    const status = getEventStatusDisplay(event.status as EventStatus);
                    const timeStatus = getEventTimeStatus(event);
                    return (
                      <TableRow key={event.id}>
                        <TableCell className="min-w-64">
                          <p className="font-semibold">{event.name}</p>
                          <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground" onClick={() => setSortDirection((current) => current === "asc" ? "desc" : "asc")}>
                            {formatEventDate(event)} <ArrowUpDown className="h-3 w-3" />
                          </button>
                          <p className="mt-1 text-xs text-muted-foreground">{event.location || regionName || "Lokasi belum ditentukan"}</p>
                        </TableCell>
                        <TableCell><Badge variant={timeStatus === "Sedang Berlangsung" ? "default" : timeStatus === "Selesai" ? "secondary" : "outline"}>{timeStatus}</Badge></TableCell>
                        <TableCell><Badge variant="outline">{status.label}</Badge></TableCell>
                        <TableCell><Badge variant={getRecommendationStatusMeta(event).variant}>{getRecommendationStatusMeta(event).label}</Badge></TableCell>
                        <TableCell>
                          <div className="flex flex-wrap justify-end gap-2">
                            {getRecommendationStatusMeta(event).canDownload && (
                              <>
                                <Button size="sm" variant="outline" className="min-h-10" disabled={downloadingRecommendationId === event.id} onClick={() => void handleDownloadRecommendation(event)}>
                                  <Download className="mr-2 h-4 w-4" />Unduh PDF
                                </Button>
                                <Button size="sm" variant="outline" className="min-h-10" onClick={() => void handleCopyVerificationLink(event)}>
                                  <Copy className="mr-2 h-4 w-4" />Salin Tautan
                                </Button>
                              </>
                            )}
                            {event.status === "DISETUJUI" && <Button size="sm" asChild><Link to={`/tournament-control-center?eventId=${event.id}`}>Pusat Kendali</Link></Button>}
                            <Button size="sm" variant="outline" asChild><Link to={`/events/${event.id}`}>Lihat Detail</Link></Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {!isLoading && filteredEvents.length === 0 && (
                    <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">{myEvents.length === 0 ? "Belum ada turnamen yang dikelola oleh akun ini." : "Tidak ada turnamen yang cocok dengan filter."}</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="grid gap-3 md:hidden">
              {isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat turnamen...</p> : filteredEvents.map((event) => {
                const status = getEventStatusDisplay(event.status as EventStatus);
                const timeStatus = getEventTimeStatus(event);
                return (
                  <Card key={event.id} className="shadow-none">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words font-semibold">{event.name}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{formatEventDate(event)} - {event.location || regionName || "Lokasi belum ditentukan"}</p>
                        </div>
                        <Badge variant={timeStatus === "Sedang Berlangsung" ? "default" : "secondary"}>{timeStatus}</Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Badge variant="outline">{status.label}</Badge>
                        <Badge variant={getRecommendationStatusMeta(event).variant}>{getRecommendationStatusMeta(event).label}</Badge>
                      </div>
                      {getRecommendationStatusMeta(event).canDownload && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <Button size="sm" variant="outline" className="min-h-10 w-full px-2 text-xs" disabled={downloadingRecommendationId === event.id} onClick={() => void handleDownloadRecommendation(event)}>
                            <Download className="mr-1 h-4 w-4" />Unduh PDF
                          </Button>
                          <Button size="sm" variant="outline" className="min-h-10 w-full px-2 text-xs" onClick={() => void handleCopyVerificationLink(event)}>
                            <Copy className="mr-1 h-4 w-4" />Salin Tautan
                          </Button>
                        </div>
                      )}
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        {event.status === "DISETUJUI" && <Button size="sm" asChild><Link to={`/tournament-control-center?eventId=${event.id}`}>Pusat Kendali</Link></Button>}
                        <Button size="sm" variant="outline" className={event.status !== "DISETUJUI" ? "col-span-2" : undefined} asChild><Link to={`/events/${event.id}`}>Lihat Detail</Link></Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
              {!isLoading && filteredEvents.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{myEvents.length === 0 ? "Belum ada turnamen yang dikelola oleh akun ini." : "Tidak ada turnamen yang cocok dengan filter."}</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/organizer-dashboard")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Dashboard Penyelenggara - AFP Sulsel" },
    { name: "description", content: "Pantau pengajuan, status rekomendasi, dan turnamen yang Anda kelola." },
    { property: "og:title", content: "Dashboard Penyelenggara - AFP Sulsel" },
    { property: "og:description", content: "Pantau pengajuan, status rekomendasi, dan turnamen yang Anda kelola." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => (
    <ProtectedRoute requireRole="panitia" requireProfileComplete>
      <OrganizerDashboard />
    </ProtectedRoute>
  ),
});
