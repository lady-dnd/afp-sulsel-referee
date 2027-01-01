import { createFileRoute } from "@tanstack/react-router";
import { useParams, Link } from "@/lib/navigation";
import {
  CheckCircle2,
  XCircle,
  Shield,
  Award,
  MapPin,
  Calendar,
  Loader2,
  Home,
  AlertTriangle,
  FileText,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { useVerifyCard } from "@/hooks/useRefereeCard";
import {
  useVerifyMatchSheetDocument,
  useVerifyOfficialDocument,
} from "@/hooks/useOfficialDocument";
import { formatLicenseLevel } from "@/lib/formatters";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { buildRecommendationPdfPayload, downloadEventRecommendationPdf } from "@/lib/pdf/eventRecommendationPdf";
import { buildRefereeAssignmentLetterPayload, downloadRefereeAssignmentLetterPdf } from "@/lib/pdf/refereeAssignmentLetterPdf";
import { downloadLearningCertificatePdf } from "@/lib/pdf/learningCertificatePdf";
import ffiLogo from "@/assets/ffi-logo.png";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

function PublicVerification() {
  const { code } = useParams<{ code: string }>();
  const { data: cardResult, isLoading: cardLoading, error: cardError } = useVerifyCard(code || "");
  const { data: officialResult, isLoading: officialLoading, error: officialError } = useVerifyOfficialDocument(code || "");
  const isMatchSheetDocument = officialResult?.document?.document_type === "digital_match_sheet";
  const {
    data: matchSheetResult,
    isLoading: matchSheetLoading,
    error: matchSheetError,
  } = useVerifyMatchSheetDocument(code || "", Boolean(isMatchSheetDocument));
  const { user } = useAuth();
  const assignmentLetterDocument = officialResult?.document?.document_type === "referee_assignment_letter"
    ? officialResult.document
    : null;
  const { data: assignmentStatus } = useQuery({
    queryKey: ["assignment-letter-verification-status", assignmentLetterDocument?.id, user?.id],
    enabled: Boolean(assignmentLetterDocument?.source_entity_id && user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("event_assignments")
        .select("status")
        .eq("event_id", assignmentLetterDocument!.source_entity_id)
        .eq("referee_id", user!.id)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw error;
      return data?.status as "pending" | "confirmed" | "declined" | "cancelled" | null;
    },
  });
  const isLoading = cardLoading || officialLoading || (isMatchSheetDocument && matchSheetLoading);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-primary/5 to-accent/5 p-4">
        <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />
        <p className="text-muted-foreground">Memverifikasi dokumen dan kartu...</p>
      </div>
    );
  }

  if (cardResult?.valid && cardResult.card) {
    const card = cardResult.card;
    const referee = card.referee;

    return (
      <div className="min-h-screen bg-gradient-to-br from-success/5 to-background p-4">
        <div className="max-w-sm mx-auto pt-8 space-y-6">
          <div className="text-center">
            <img src={ffiLogo} alt="FFI Logo" className="h-12 mx-auto mb-2" />
            <p className="text-xs text-muted-foreground">Federasi Futsal Indonesia - Sulawesi Selatan</p>
          </div>

          <div className="text-center">
            <div className="inline-flex items-center justify-center w-24 h-24 rounded-full bg-success/10 mb-4 animate-pulse">
              <CheckCircle2 className="h-12 w-12 text-success" />
            </div>
            <div className="flex items-center justify-center gap-2 mb-2">
              <Shield className="h-5 w-5 text-success" />
              <h1 className="text-2xl font-bold text-success">TERVERIFIKASI</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Kartu wasit ini telah diverifikasi dan valid
            </p>
          </div>

          <Card>
            <CardContent className="pt-6">
              <div className="text-center mb-6">
                <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-primary/20 mx-auto mb-3">
                  {referee?.profile_photo_url ? (
                    <img
                      src={referee.profile_photo_url}
                      alt={referee.full_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-muted flex items-center justify-center">
                      <Award className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}
                </div>
                <h2 className="text-xl font-bold">{referee?.full_name}</h2>
                <p className="text-sm text-muted-foreground">Wasit Futsal</p>
                <div className="flex items-center justify-center gap-2 mt-2">
                  <StatusBadge status={referee?.is_active ? "success" : "error"}>
                    {referee?.is_active ? "Aktif" : "Non-Aktif"}
                  </StatusBadge>
                </div>
              </div>

              <div className="space-y-3 border-t pt-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <Award className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Level Lisensi</p>
                    <p className="font-medium">{formatLicenseLevel(referee?.license_level)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <MapPin className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Asal</p>
                    <p className="font-medium">{referee?.kabupaten_kota?.name ? `AFK ${referee.kabupaten_kota.name}` : "-"}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <Calendar className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Berlaku Sampai</p>
                    <p className="font-medium">{card.expires_at ? format(new Date(card.expires_at), "dd MMMM yyyy", { locale: id }) : "Tidak terbatas"}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t text-center">
                <p className="text-xs text-muted-foreground mb-1">Nomor Kartu</p>
                <p className="font-mono text-sm font-medium">{card.card_number}</p>
              </div>
            </CardContent>
          </Card>

          <div className="text-center text-xs text-muted-foreground">
            <p>Diverifikasi pada {format(new Date(), "dd MMMM yyyy, HH:mm", { locale: id })}</p>
          </div>
        </div>
      </div>
    );
  }

  if (isMatchSheetDocument) {
    const document = matchSheetResult?.document;
    const snapshot = document?.snapshot;
    if (!matchSheetResult?.valid || !document || !snapshot) {
      const message = matchSheetError instanceof Error
        ? "Verifikasi lembar pertandingan gagal dimuat."
        : matchSheetResult?.message ?? officialResult?.message ?? "Dokumen tidak dapat diverifikasi.";
      const isRevokedMatchSheet = matchSheetResult?.status === "revoked"
        || officialResult?.status === "revoked";

      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-destructive/5 to-background p-4">
          <Card className="max-w-sm w-full">
            <CardContent className="pt-8 pb-6 text-center">
              <div className="w-20 h-20 rounded-full bg-destructive/10 mx-auto mb-4 flex items-center justify-center">
                <XCircle className="h-10 w-10 text-destructive" />
              </div>
              <h1 className="text-xl font-bold text-destructive mb-2">
                {isRevokedMatchSheet ? "Dokumen Dicabut" : "Lembar Tidak Valid"}
              </h1>
              <p className="text-muted-foreground text-sm">{message}</p>
            </CardContent>
          </Card>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-background p-4 sm:p-8">
        <main className="mx-auto max-w-3xl space-y-5 pt-4 sm:pt-8">
          <header className="text-center">
            <img src={ffiLogo} alt="Logo Federasi Futsal Indonesia" className="h-10 w-auto mx-auto mb-2" />
            <p className="text-xs font-semibold tracking-wide text-muted-foreground">AFP SULAWESI SELATAN</p>
            <h1 className="mt-2 text-xl font-bold text-success">LEMBAR PERTANDINGAN TERVERIFIKASI</h1>
          </header>
          <Card className="border-success/20">
            <CardContent className="space-y-5 p-5 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div>
                  <p className="text-xs text-muted-foreground">Nomor dokumen</p>
                  <p className="font-mono text-sm font-semibold">{document.document_number}</p>
                </div>
                <StatusBadge status="success">VALID</StatusBadge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">Turnamen / Event</p>
                  <p className="font-medium">{snapshot.event_name}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Pertandingan</p>
                  <p className="font-medium">{snapshot.match_number}{snapshot.stage_round ? ` · ${snapshot.stage_round}` : ""}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Tanggal & kick-off</p>
                  <p className="font-medium">
                    {new Date(`${snapshot.match_date}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "long" })}
                    {` · ${snapshot.kickoff_time.slice(0, 5)}`}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Lapangan</p>
                  <p className="font-medium">{snapshot.venue_court || "-"}</p>
                </div>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-y py-5 text-center">
                <p className="break-words font-semibold">{snapshot.team_a}</p>
                <p className="whitespace-nowrap font-mono text-xl font-bold">{snapshot.score_a} - {snapshot.score_b}</p>
                <p className="break-words font-semibold">{snapshot.team_b}</p>
              </div>
              <section>
                <h2 className="mb-3 font-semibold">Pejabat yang menyetujui</h2>
                <div className="divide-y rounded-sm border">
                  {snapshot.approvals.map((approval) => (
                    <div className="flex flex-wrap justify-between gap-3 p-3" key={approval.role}>
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {approval.role === "referee_1" ? "Wasit 1" : "Wasit 2"}
                        </p>
                        <p className="font-medium">{approval.name}</p>
                        {approval.license_level && (
                          <p className="text-xs text-muted-foreground">
                            {formatLicenseLevel(approval.license_level)}
                          </p>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {format(new Date(approval.approved_at), "dd MMM yyyy, HH:mm", { locale: id })}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
              <p className="border-t pt-3 text-xs text-muted-foreground">
                Dokumen ini memuat ringkasan pertandingan dan persetujuan elektronik Wasit 1 serta Wasit 2.
              </p>
            </CardContent>
          </Card>
          <p className="text-center text-xs text-muted-foreground">
            Diterbitkan {format(new Date(document.issued_at), "dd MMMM yyyy, HH:mm", { locale: id })}
          </p>
        </main>
      </div>
    );
  }

  if (officialResult?.valid && officialResult.document) {
    const document = officialResult.document;

    if (document.document_type === "referee_assignment_letter") {
      const payload = buildRefereeAssignmentLetterPayload(
        document,
        code || "",
        typeof window !== "undefined"
          ? new URL(`/verify/${encodeURIComponent(code || "")}`, window.location.origin).toString()
          : `/verify/${encodeURIComponent(code || "")}`,
      );
      return (
        <div className="min-h-screen bg-background p-4 sm:p-8">
          <main className="mx-auto max-w-3xl space-y-5 pt-4 sm:pt-8">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success/10 text-success">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <span className="inline-flex rounded-full bg-success/10 px-4 py-2 text-sm font-bold text-success">
                SURAT TUGAS WASIT RESMI TERVERIFIKASI
              </span>
            </div>
            <Card>
              <CardContent className="space-y-4 p-5 sm:p-7">
                <div><p className="text-xs text-muted-foreground">Nomor Surat</p><p className="font-mono font-semibold">{document.document_number}</p></div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><p className="text-xs text-muted-foreground">Nama Event</p><p className="font-medium">{payload.eventName}</p></div>
                  <div><p className="text-xs text-muted-foreground">Tanggal Pelaksanaan</p><p className="font-medium">{payload.eventDates}</p></div>
                  <div><p className="text-xs text-muted-foreground">Lokasi</p><p className="font-medium">{payload.eventLocation}</p></div>
                  <div><p className="text-xs text-muted-foreground">Tanggal Terbit</p><p className="font-medium">{format(new Date(document.issued_at), "dd MMMM yyyy", { locale: id })}</p></div>
                </div>
                {payload.officials.length > 0 && (
                  <section className="border-t border-border pt-4">
                    <h2 className="text-sm font-semibold">DAFTAR NAMA PERANGKAT PERTANDINGAN</h2>
                    <div className="mt-3 overflow-x-auto rounded-sm border">
                      <table className="w-full min-w-[520px] text-left text-xs">
                        <thead className="bg-muted/50"><tr><th className="px-3 py-2">NO</th><th className="px-3 py-2">NAMA</th><th className="px-3 py-2">JABATAN</th><th className="px-3 py-2">ASAL</th></tr></thead>
                        <tbody className="divide-y">
                          {payload.officials.map((official, index) => (
                            <tr key={`${official.name}-${index}`}>
                              <td className="px-3 py-2">{index + 1}</td>
                              <td className="px-3 py-2 font-medium">{official.name}</td>
                              <td className="px-3 py-2">{official.role}</td>
                              <td className="px-3 py-2">{official.asal}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
                <div className="border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">Hash Integritas SHA-256</p>
                  <p className="break-all font-mono text-xs">{document.content_hash}</p>
                </div>
                {assignmentStatus === "confirmed" ? (
                  <Button
                    className="w-full sm:w-auto"
                    onClick={() => void downloadRefereeAssignmentLetterPdf(payload, `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`)}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    Unduh Surat Tugas Wasit (PDF)
                  </Button>
                ) : (
                  <div className="space-y-3 rounded-md border border-warning/30 bg-warning/10 p-4">
                    <p className="text-sm font-medium">
                      Surat Tugas Wasit hanya dapat diunduh setelah Anda mengonfirmasi penugasan.
                    </p>
                    <Button asChild className="w-full sm:w-auto">
                      <Link to="/referee/events">Buka halaman konfirmasi penugasan</Link>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </main>
        </div>
      );
    }

    if (document.document_type === "learning_course_certificate") {
      const snapshot = document.snapshot && typeof document.snapshot === "object"
        ? document.snapshot as Record<string, unknown>
        : {};
      const recipientName = typeof snapshot.recipient_name === "string" ? snapshot.recipient_name : "Wasit AFP Sulsel";
      const courseTitle = typeof snapshot.course_title === "string" ? snapshot.course_title : "Kursus Pembelajaran AFP Sulsel";
      const cpdHours = Number(snapshot.cpd_hours || 0);
      const cpdPoints = Number(snapshot.cpd_points || 0);
      const verificationUrl = typeof window !== "undefined"
        ? new URL(`/verify/${encodeURIComponent(code || "")}`, window.location.origin).toString()
        : `/verify/${encodeURIComponent(code || "")}`;

      return (
        <div className="min-h-screen bg-background p-4 sm:p-8">
          <main className="mx-auto max-w-3xl space-y-5 pt-4 sm:pt-8">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success/10 text-success">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <span className="inline-flex rounded-full bg-success/10 px-4 py-2 text-sm font-bold text-success">
                SERTIFIKAT KURSUS RESMI TERVERIFIKASI
              </span>
            </div>
            <Card>
              <CardContent className="space-y-4 p-5 sm:p-7">
                <div><p className="text-xs text-muted-foreground">Nomor Sertifikat</p><p className="font-mono font-semibold">{document.document_number}</p></div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><p className="text-xs text-muted-foreground">Penerima</p><p className="font-medium">{recipientName}</p></div>
                  <div><p className="text-xs text-muted-foreground">Kursus</p><p className="font-medium">{courseTitle}</p></div>
                  <div><p className="text-xs text-muted-foreground">CPD</p><p className="font-medium">{cpdHours} jam / {cpdPoints} poin</p></div>
                  <div><p className="text-xs text-muted-foreground">Tanggal Terbit</p><p className="font-medium">{format(new Date(document.issued_at), "dd MMMM yyyy", { locale: id })}</p></div>
                </div>
                <div className="border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">Hash Integritas SHA-256</p>
                  <p className="break-all font-mono text-xs">{document.content_hash}</p>
                </div>
                <Button
                  className="w-full sm:w-auto"
                  onClick={() => void downloadLearningCertificatePdf({
                    certificateNumber: document.document_number,
                    verificationToken: code || "",
                    verificationUrl,
                    recipientName,
                    courseTitle,
                    cpdHours,
                    cpdPoints,
                    issuedAt: format(new Date(document.issued_at), "dd MMMM yyyy", { locale: id }),
                  }, `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`).catch((error: unknown) => {
                    console.error("Learning certificate PDF download failed:", error);
                  })}
                >
                  <Download className="mr-2 h-4 w-4" />Unduh Sertifikat Kursus (PDF)
                </Button>
              </CardContent>
            </Card>
          </main>
        </div>
      );
    }

    if (document.document_type === "event_recommendation") {
      const payload = buildRecommendationPdfPayload(
        document,
        code || "",
        typeof window !== "undefined"
          ? new URL(`/verify/${encodeURIComponent(code || "")}`, window.location.origin).toString()
          : `/verify/${encodeURIComponent(code || "")}`,
      );

      return (
        <div className="min-h-screen bg-background p-4 sm:p-8">
          <main className="mx-auto max-w-3xl space-y-5 pt-4 sm:pt-8">
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-success/10 text-success">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <span className="inline-flex rounded-full bg-success/10 px-4 py-2 text-sm font-bold text-success">
                SURAT REKOMENDASI RESMI TERVERIFIKASI
              </span>
            </div>
            <Card className="border-success/20">
              <CardContent className="space-y-4 p-5 sm:p-7">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Nomor Dokumen</p>
                  <p className="font-mono text-sm font-semibold">{document.document_number}</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><p className="text-xs text-muted-foreground">Nama Turnamen / Event</p><p className="font-medium">{payload.eventName}</p></div>
                  <div><p className="text-xs text-muted-foreground">Penyelenggara / Pemohon</p><p className="font-medium">{payload.applicantOrganization} ({payload.applicantName})</p></div>
                  <div><p className="text-xs text-muted-foreground">Tanggal Pelaksanaan</p><p className="font-medium">{payload.eventDates}</p></div>
                  <div><p className="text-xs text-muted-foreground">Venue</p><p className="font-medium">{payload.eventLocation}</p></div>
                  <div><p className="text-xs text-muted-foreground">Wilayah AFK Kabupaten/Kota</p><p className="font-medium">{payload.kabupatenKotaName}</p></div>
                  <div><p className="text-xs text-muted-foreground">Tanggal Pengesahan</p><p className="font-medium">{format(new Date(document.issued_at), "dd MMMM yyyy", { locale: id })}</p></div>
                </div>
                <div className="border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">Sekretaris AFP Sulawesi Selatan</p>
                  <p className="font-medium">{payload.signatoryName}</p>
                </div>
                {payload.referees.length > 0 && (
                  <section className="border-t border-border pt-4">
                    <h2 className="text-sm font-semibold">Lampiran Daftar Wasit</h2>
                    <div className="mt-3 overflow-x-auto rounded-sm border">
                      <table className="w-full min-w-[620px] text-left text-xs">
                        <thead className="bg-muted/50">
                          <tr>
                            <th className="px-3 py-2">No</th>
                            <th className="px-3 py-2">Nama Wasit</th>
                            <th className="px-3 py-2">AFK Kab/Kota</th>
                            <th className="px-3 py-2">Lisensi</th>
                            <th className="px-3 py-2">Peran</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {payload.referees.map((referee, index) => (
                            <tr key={`${referee.name}-${index}`}>
                              <td className="px-3 py-2">{index + 1}</td>
                              <td className="px-3 py-2 font-medium">{referee.name}</td>
                              <td className="px-3 py-2">{referee.kabupatenKota}</td>
                              <td className="px-3 py-2">{referee.licenseLevel}</td>
                              <td className="px-3 py-2">{referee.role}</td>
                              <td className="px-3 py-2">{referee.assignmentStatus === "confirmed" ? "Terkonfirmasi" : "Menunggu Konfirmasi"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
                <div className="border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">Hash Integritas SHA-256</p>
                  <p className="break-all font-mono text-xs">{document.content_hash}</p>
                </div>
                <Button
                  className="w-full sm:w-auto"
                  onClick={() => void downloadEventRecommendationPdf(
                    payload,
                    `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`,
                  ).catch((error: unknown) => {
                    console.error("Recommendation PDF download failed:", error);
                  })}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Unduh Salinan Dokumen PDF
                </Button>
              </CardContent>
            </Card>
            <p className="text-center text-xs text-muted-foreground">Diterbitkan pada {format(new Date(document.issued_at), "dd MMMM yyyy, HH:mm", { locale: id })}</p>
          </main>
        </div>
      );
    }

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 to-background p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-6 text-center">
            <div className="w-20 h-20 rounded-full bg-emerald-100 mx-auto mb-4 flex items-center justify-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-600" />
            </div>
            <h1 className="text-2xl font-bold text-emerald-700 mb-2">DOCUMENT VALID</h1>
            <p className="text-sm text-muted-foreground mb-4">Dokumen resmi telah diterbitkan dan integritasnya tervalidasi.</p>
            <div className="space-y-2 text-left rounded-md bg-muted/40 p-4 text-sm">
              <p><strong>Document Number:</strong> {document.document_number}</p>
              <p><strong>Document Type:</strong> {document.document_type}</p>
              <p><strong>Status:</strong> {document.status}</p>
              <p><strong>Issued Date:</strong> {format(new Date(document.issued_at), "dd MMMM yyyy", { locale: id })}</p>
              <p><strong>Integrity:</strong> VALID</p>
            </div>
            <Link to="/" className="mt-6 block">
              <Button variant="outline" className="w-full">
                <Home className="h-4 w-4 mr-2" />
                Kembali ke Beranda
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const statusMessage = officialResult?.message || cardResult?.message || "Dokumen atau kartu tidak ditemukan.";
  const isRevoked = officialResult?.status === "revoked";

  if (cardError || officialError || (!cardResult && !officialResult)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-destructive/5 to-background p-4">
        <Card className="max-w-sm w-full">
          <CardContent className="pt-8 pb-6 text-center">
            <div className="w-20 h-20 rounded-full bg-destructive/10 mx-auto mb-4 flex items-center justify-center">
              <XCircle className="h-10 w-10 text-destructive" />
            </div>
            <h1 className="text-xl font-bold text-destructive mb-2">
              {isRevoked ? "Dokumen Dicabut" : "Verifikasi Gagal"}
            </h1>
            <p className="text-muted-foreground text-sm mb-6">{statusMessage}</p>
            <Link to="/">
              <Button variant="outline" className="w-full">
                <Home className="h-4 w-4 mr-2" />
                Kembali ke Beranda
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-destructive/5 to-background p-4">
      <Card className="max-w-sm w-full">
        <CardContent className="pt-8 pb-6 text-center">
          <div className="w-20 h-20 rounded-full bg-destructive/10 mx-auto mb-4 flex items-center justify-center">
            <AlertTriangle className="h-10 w-10 text-destructive" />
          </div>
          <h1 className="text-xl font-bold text-destructive mb-2">
            {officialResult?.status === "revoked" ? "Dokumen Dicabut" : "Tidak Valid"}
          </h1>
          <p className="text-muted-foreground text-sm mb-6">{statusMessage}</p>
          <Link to="/">
            <Button variant="outline" className="w-full">
              <Home className="h-4 w-4 mr-2" />
              Kembali ke Beranda
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

export const Route = createFileRoute("/verify/$code")({
  head: () => ({
    meta: [
      { title: "Verifikasi Dokumen \u2014 AFP Sulsel" },
      { name: "description", content: "Verifikasi Dokumen \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Verifikasi Dokumen \u2014 AFP Sulsel" },
      { property: "og:description", content: "Verifikasi Dokumen \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: PublicVerification,
});
