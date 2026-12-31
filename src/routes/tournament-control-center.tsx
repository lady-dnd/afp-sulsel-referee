import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Link, useSearchParams } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useEvents } from "@/hooks/useEvents";
import { useVerifyOfficialDocument } from "@/hooks/useOfficialDocument";
import { buildRecommendationPdfPayload, downloadEventRecommendationPdf } from "@/lib/pdf/eventRecommendationPdf";
import { buildRefereeAssignmentLetterPayload, downloadRefereeAssignmentLetterPdf } from "@/lib/pdf/refereeAssignmentLetterPdf";
import { Copy, ExternalLink, Download, Layers3, Medal, ScanLine, ShieldCheck, Ticket, Trophy } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";
import { EventCategoriesTab } from "@/components/events/EventCategoriesTab";

function TournamentControlCenter() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: events = [], isLoading } = useEvents();
  const myEvents = events.filter((event) =>
    event.organizer_user_id === user?.id || event.created_by === user?.id
  );
  const requestedEventId = searchParams.get("eventId") || "";
  const selectedEvent = myEvents.find((event) => event.id === requestedEventId)
    ?? myEvents.find((event) => event.status === "DISETUJUI")
    ?? myEvents[0];
  const verification = useVerifyOfficialDocument(selectedEvent?.recommendation_token ?? "");
  const assignmentLetterVerification = useVerifyOfficialDocument(selectedEvent?.referee_assignment_letter_token ?? "");
  const [activeModule, setActiveModule] = useState<"categories" | null>(null);

  const selectEvent = (eventId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("eventId", eventId);
    setSearchParams(next, { replace: true });
  };

  const downloadAssignmentLetter = async () => {
    const document = assignmentLetterVerification.data?.document;
    const token = selectedEvent?.referee_assignment_letter_token;
    if (!document || !token) return;
    try {
      const verificationUrl = new URL(`/verify/${encodeURIComponent(token)}`, window.location.origin).toString();
      const payload = buildRefereeAssignmentLetterPayload(document, token, verificationUrl);
      await downloadRefereeAssignmentLetterPdf(payload, `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Surat Tugas Wasit gagal diunduh");
    }
  };

  const downloadRecommendation = async () => {
    const document = verification.data?.document;
    const token = selectedEvent?.recommendation_token;
    if (!document || !token) return;
    try {
      const verificationUrl = new URL(`/verify/${encodeURIComponent(token)}`, window.location.origin).toString();
      const payload = buildRecommendationPdfPayload(document, token, verificationUrl);
      await downloadEventRecommendationPdf(payload, `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Surat rekomendasi gagal diunduh");
    }
  };

  const copyRegistrationLink = async () => {
    if (!selectedEvent) return;
    const url = `${window.location.origin}/events/${selectedEvent.id}/register-team`;
    await navigator.clipboard.writeText(url);
    toast.success("Tautan pendaftaran tim berhasil disalin");
  };

  const modules = selectedEvent ? [
    { title: "Kategori & Kuota", description: "Ringkasan usia/kuota, rekening panitia, dan tautan registrasi mandiri.", icon: Layers3, action: "Kelola Kategori", href: `/events/${selectedEvent.id}?tab=categories`, section: "categories" as const },
    { title: "Meja Keabsahan", description: "Review dokumen pemain dan penguncian roster turnamen.", icon: ScanLine, action: "Buka Screening", href: `/events/${selectedEvent.id}/screening` },
    { title: "Studio Undian & Bagan", description: "Drawing grup, Circle Method, dan bagan gugur.", icon: Trophy, action: "Buka Studio Undian", href: `/events/${selectedEvent.id}/tournament-draw` },
    { title: "Klasemen & Top Scorer", description: "Klasemen otomatis, selisih gol, fair play, dan kartu.", icon: Medal, action: "Buka Klasemen", href: `/events/${selectedEvent.id}/standings` },
    { title: "Penerbitan E-Sertifikat", description: "Piagam peserta, juara, dan Top Scorer turnamen.", icon: ShieldCheck, action: "Buka E-Sertifikat", href: `/events/${selectedEvent.id}/certificates` },
    { title: "Tiketing & Gate Check-In", description: "Kategori tiket, pembayaran, e-ticket QR, dan kontrol pintu masuk.", icon: Ticket, action: "Segera Hadir", href: "/ticketing-preview", comingSoon: true },
  ] : [];

  return (
    <AppLayout title="Pusat Kendali Turnamen" eyebrow="Operasional turnamen" description="Kelola kompetisi, tim, jadwal, dan pertandingan.">
      <div className="mx-auto max-w-6xl space-y-5 p-4 pb-10 sm:p-6">
        <Card>
          <CardHeader>
            <CardTitle>Tournament Switcher</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Memuat turnamen…</p>
            ) : myEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada turnamen yang dikelola akun ini.</p>
            ) : (
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={selectedEvent?.id || ""}
                onChange={(event) => selectEvent(event.target.value)}
              >
                {myEvents.map((event) => (
                  <option key={event.id} value={event.id}>{event.name}</option>
                ))}
              </select>
            )}
          </CardContent>
        </Card>

        {selectedEvent && (
          <>
            <Card className="border-success/30 bg-success/5">
              <CardContent className="p-4">
                <div className="flex min-w-0 flex-col items-start justify-between gap-3 sm:flex-row">
                  <div>
                    <p className="font-semibold">Status Legalitas Rekomendasi</p>
                    <p className="mt-1 text-sm text-muted-foreground">{selectedEvent.recommendation_number || verification.data?.document?.document_number || "Nomor surat belum diterbitkan"}</p>
                  </div>
                  <Badge variant={selectedEvent.recommendation_token ? "default" : "secondary"}>
                    {selectedEvent.recommendation_token ? "Rekomendasi Terbit" : "Menunggu Pengesahan"}
                  </Badge>
                </div>
                {selectedEvent.recommendation_token && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void downloadRecommendation()} disabled={!verification.data?.document}><Download className="mr-2 h-4 w-4" />Unduh Surat Resmi PDF</Button>
                    <Button size="sm" variant="outline" asChild><Link to={`/verify/${selectedEvent.recommendation_token}`}><ExternalLink className="mr-2 h-4 w-4" />Verifikasi QR Online</Link></Button>
                    <Button size="sm" variant="outline" onClick={async () => {
                      await navigator.clipboard.writeText(`${window.location.origin}/verify/${selectedEvent.recommendation_token}`);
                      toast.success("Tautan verifikasi berhasil disalin");
                    }}><Copy className="mr-2 h-4 w-4" />Salin Tautan Verifikasi</Button>
                    {selectedEvent.referee_assignment_letter_token && (
                      <Button size="sm" variant="outline" onClick={() => void downloadAssignmentLetter()} disabled={!assignmentLetterVerification.data?.document}>
                        <Download className="mr-2 h-4 w-4" />Unduh Surat Tugas Wasit (PDF)
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modules.map((module) => {
                const Icon = module.icon;
                return (
                  <Card key={module.title}>
                    <CardContent className="p-4">
                      <Icon className="h-5 w-5 text-primary" />
                      <p className="mt-3 font-semibold">{module.title}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{module.description}</p>
                      {"comingSoon" in module && module.comingSoon && (
                        <Badge variant="secondary" className="mt-3">Dalam Pengembangan</Badge>
                      )}
                      {module.title === "Kategori & Kuota" && (
                        <Button size="sm" variant="ghost" className="mt-2 min-h-11 w-full whitespace-normal px-0" onClick={() => void copyRegistrationLink()}>Salin Tautan Pendaftaran</Button>
                      )}
                      {"comingSoon" in module && module.comingSoon ? (
                        <Button size="sm" variant="outline" className="mt-3 min-h-11 w-full whitespace-normal" disabled><Ticket className="mr-2 h-4 w-4" />{module.action}</Button>
                      ) : module.section ? (
                        <Button size="sm" variant="outline" className="mt-3 min-h-11 w-full whitespace-normal" onClick={() => setActiveModule(module.section)}>{module.action}</Button>
                      ) : (
                        <Button size="sm" variant="outline" className="mt-3 min-h-11 w-full whitespace-normal" asChild><Link to={module.href}>{module.action}</Link></Button>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {activeModule === "categories" && (
              <Card>
                <CardHeader><CardTitle>Kategori &amp; Kuota</CardTitle></CardHeader>
                <CardContent>
                  <EventCategoriesTab event={selectedEvent} canManage />
                </CardContent>
              </Card>
            )}

          </>
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/tournament-control-center")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Pusat Kendali Turnamen - AFP Sulsel" },
    { name: "description", content: "Kelola kategori, screening, jadwal, klasemen, dan sertifikat turnamen." },
    { property: "og:title", content: "Pusat Kendali Turnamen - AFP Sulsel" },
    { property: "og:description", content: "Kelola kategori, screening, jadwal, klasemen, dan sertifikat turnamen." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => (
    <ProtectedRoute requireRole="panitia" requireProfileComplete>
      <TournamentControlCenter />
    </ProtectedRoute>
  ),
});
