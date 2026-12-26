import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState } from "react";
import { ArrowLeft, Calendar, MapPin, Edit, UserPlus, CheckCircle, XCircle, Clock, Loader2, History, User, Ban, Trash2, Download, Copy, ExternalLink, Trophy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Link, useParams, useNavigate } from "@/lib/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useEvent, useEventApprovals, useApproveEvent, useRejectEvent, useCompleteEvent, useDeleteEvent, useActiveAssignmentsCount, useIssueEventRecommendation, getEventStatusDisplay, EventStatus } from "@/hooks/useEvents";
import { useEventAssignments, getRoleBadgeVariant, getStatusBadgeVariant, RefereeRole, AssignmentStatus, useCancelConfirmedAssignment, EventAssignment } from "@/hooks/useEventAssignments";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessAssignRefereesForEvent, canApproveEvent, canAssignRefereesToEvent, canEditEvent } from "@/lib/eventPermissions";
import { canManageTournamentOperations } from "@/lib/tournamentOperationsPermissions";
import { useEventWhatsAppStatus } from "@/hooks/useEventWhatsAppStatus";
import { EventWhatsAppStatusTab } from "@/components/events/EventWhatsAppStatusTab";
import { EventMatchesTab } from "@/components/events/EventMatchesTab";
import { EventCategoriesTab } from "@/components/events/EventCategoriesTab";
import { useEventCategories } from "@/hooks/useEventCategories";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { formatEventDateRangeFull } from "@/lib/dateUtils";
import { useVerifyOfficialDocument } from "@/hooks/useOfficialDocument";
import { buildRecommendationPdfPayload, downloadEventRecommendationPdf } from "@/lib/pdf/eventRecommendationPdf";
import { useAuditLogs } from "@/hooks/useAuditLogs";
import { OperationalChecklistTab } from "@/components/events/OperationalChecklistTab";
import { useOrganizationCompetitionDetail } from "@/hooks/useOrganizationCompetitions";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";

function EventDetail() {
  const { id: eventId } = useParams();
  const navigate = useNavigate();
  const { user, isAdminProvinsi, isAdmin, kabupatenKotaId, role } = useAuth();
  const initialTab = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("tab") || "history"
    : "history";
  const [activeTab, setActiveTab] = useState(initialTab);
  
  const { data: event, isLoading } = useEvent(eventId || "");
  const organizationSummary = useMyOrganizationSummary();
  const organizationEntityType = role === "official_sekolah" ? "school" : role === "manajer_klub" ? "club" : undefined;
  const safeDetail = useOrganizationCompetitionDetail({
    userId: user?.id,
    entityType: organizationEntityType,
    entityId: organizationSummary.data?.entity_id,
    eventId,
  });  const { data: eventCategories } = useEventCategories(eventId || "");
  const { data: recommendationVerification } = useVerifyOfficialDocument(event?.recommendation_token ?? "");
  const { data: approvals } = useEventApprovals(eventId || "");
  const { data: assignments, isLoading: assignmentsLoading, error: assignmentsError, refetch: refetchAssignments } = useEventAssignments(eventId || "");
  const { data: activeAssignmentsCount = 0 } = useActiveAssignmentsCount(eventId || "");
  const isPurePanitia = role === "panitia";
  const isOrganizerOfEvent = Boolean(event && role === "panitia"
    && (event.organizer_user_id === user?.id || event.created_by === user?.id));
  const canViewWhatsAppStatus = Boolean(event && role !== "panitia" && canAccessAssignRefereesForEvent(role, kabupatenKotaId, event));
  const { data: whatsappStatusData } = useEventWhatsAppStatus(eventId || "", canViewWhatsAppStatus);
  const approveEvent = useApproveEvent();
  const rejectEvent = useRejectEvent();
  const completeEvent = useCompleteEvent();
  const deleteEvent = useDeleteEvent();
  const issueRecommendation = useIssueEventRecommendation();
  const cancelAssignment = useCancelConfirmedAssignment();
  const canViewAccessAudit = Boolean(event && !isPurePanitia && (isAdminProvinsi() || (role === "admin_kab_kota" && event.kabupaten_kota_id === kabupatenKotaId)));
  const { data: accessAuditLogs } = useAuditLogs({
    entityType: "events",
    entityId: event?.id,
    action: "EVENT_ACCESS_CHANGED",
  });
  const canViewOperationalChecklist = false;

  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [showCompleteDialog, setShowCompleteDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showCancelAssignmentDialog, setShowCancelAssignmentDialog] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState<EventAssignment | null>(null);
  const [notes, setNotes] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  if (organizationEntityType) {
    if (safeDetail.isLoading || organizationSummary.isLoading) {
      return (
        <AppLayout title="Detail Kompetisi">
          <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" /> Memuat detail kompetisi...
          </div>
        </AppLayout>
      );
    }
    if (safeDetail.isError) {
      return (
        <AppLayout title="Detail Kompetisi">
          <div role="alert" className="m-4 rounded-md border border-destructive/40 p-4 text-sm">
            <p>Detail kompetisi tidak dapat dimuat.</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => void safeDetail.refetch()}>
              Coba lagi
            </Button>
          </div>
        </AppLayout>
      );
    }
    if (!safeDetail.data) {
      return (
        <AppLayout title="Detail Kompetisi">
          <div className="m-4 rounded-md border p-4 text-sm text-muted-foreground">
            Detail kompetisi tidak tersedia untuk organisasi ini.
          </div>
        </AppLayout>
      );
    }
    const detail = safeDetail.data;
    return (
      <AppLayout title="Detail Kompetisi">
        <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
          <Button variant="ghost" size="sm" onClick={() => navigate(organizationEntityType === "school" ? "/school-dashboard" : "/club-dashboard")}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Kembali ke Dashboard
          </Button>
          <Card><CardContent className="space-y-3 pt-5">
            <div className="flex flex-wrap items-center gap-2"><p className="text-lg font-semibold">{detail.name}</p><Badge variant={detail.status === "DISETUJUI" ? "default" : "secondary"}>{detail.status === "DISETUJUI" ? "Disetujui" : "Selesai"}</Badge></div>
            <p className="text-sm text-muted-foreground">Wilayah: {detail.kabupaten_kota_name ?? "belum ditentukan"}</p>
            <p className="text-sm text-muted-foreground">Lokasi: {detail.location ?? "belum ditentukan"}</p>
            <p className="text-sm text-muted-foreground">Kategori: {detail.category ?? "belum ditentukan"}</p>
            <p className="text-sm text-muted-foreground">Pelaksanaan: {formatEventDateRangeFull(detail)}</p>
            {detail.status === "SELESAI" && <p className="text-sm text-muted-foreground">Kompetisi selesai. Pendaftaran tim baru tidak tersedia.</p>}
            {detail.status === "DISETUJUI" && (
              <Button onClick={() => navigate(`/events/${detail.id}/register-team`)} disabled={detail.region_eligibility !== "ELIGIBLE"}>
                Daftarkan Tim
              </Button>
            )}
          </CardContent></Card>
        </div>
      </AppLayout>
    );
  }

  if (isLoading) {
    return (
      <AppLayout title="Detail Event">
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AppLayout>
    );
  }

  if (!event) {
    return (
      <AppLayout title="Detail Event">
        <div className="p-4 text-center">
          <p className="text-muted-foreground">Event tidak ditemukan</p>
          <Button className="mt-4" onClick={() => navigate("/events")}>
            Kembali ke Daftar Event
          </Button>
        </div>
      </AppLayout>
    );
  }

  const canManageCategories = isAdminProvinsi()
    || (role === "admin_kab_kota" && event.kabupaten_kota_id === kabupatenKotaId)
    || (role === "panitia" && (event.organizer_user_id === user?.id || event.created_by === user?.id));
  const activeCategoryCount = eventCategories?.filter((category) => category.is_active).length ?? 0;
  const statusDisplay = getEventStatusDisplay(event.status as EventStatus);
  const canApprove = canApproveEvent(role, kabupatenKotaId, event);
  const canComplete = isAdminProvinsi() && event.status === "DISETUJUI";
  const canIssueRecommendation = isAdminProvinsi()
    && (event.status === "DISETUJUI" || event.status === "SELESAI")
    && (!event.recommendation_token || !event.recommendation_number);
  const canAssignReferees = canAssignRefereesToEvent(role, kabupatenKotaId, event);
  const canManageTournament = canManageTournamentOperations(role, user?.id, event);
  
  // Delete permission:
  // - Admin Provinsi: can delete any event
  // - Admin Kab/Kota: can only delete DIAJUKAN events in their region
  const canDelete = isAdminProvinsi() || 
    (role === "admin_kab_kota" && 
     event.kabupaten_kota_id === kabupatenKotaId && 
     event.status === "DIAJUKAN");
  
  // Edit permission: Admin can always edit, creator can only edit if status is DIAJUKAN
  const canEdit = canEditEvent(role, user?.id, kabupatenKotaId, event);

  const handleDownloadRecommendation = async () => {
    const document = recommendationVerification?.document;
    const token = event.recommendation_token;
    if (!document || !token) return;

    try {
      const verificationUrl = new URL(`/verify/${encodeURIComponent(token)}`, window.location.origin).toString();
      const payload = buildRecommendationPdfPayload(document, token, verificationUrl);
      await downloadEventRecommendationPdf(payload, `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`);
    } catch (error) {
      console.error("Recommendation PDF download failed:", error);
      toast.error("Surat rekomendasi belum dapat diunduh.");
    }
  };

  const handleCopyVerificationLink = async () => {
    if (!event.recommendation_token) return;

    try {
      const verificationUrl = new URL(`/verify/${encodeURIComponent(event.recommendation_token)}`, window.location.origin).toString();
      await navigator.clipboard.writeText(verificationUrl);
      toast.success("Tautan verifikasi berhasil disalin.");
    } catch {
      toast.error("Tautan verifikasi gagal disalin.");
    }
  };

  const handleApprove = async () => {
    if (!user) return;
    await approveEvent.mutateAsync({ eventId: event.id, notes, userId: user.id });
    setShowApproveDialog(false);
    setNotes("");
  };

  const handleReject = async () => {
    if (!user || !notes.trim()) return;
    await rejectEvent.mutateAsync({ eventId: event.id, notes, userId: user.id });
    setShowRejectDialog(false);
    setNotes("");
  };

  const handleComplete = async () => {
    await completeEvent.mutateAsync({ eventId: event.id, notes });
    setShowCompleteDialog(false);
    setNotes("");
  };

  const handleIssueRecommendation = async () => {
    if (!user) return;
    await issueRecommendation.mutateAsync({ eventId: event.id, userId: user.id });
  };

  const handleDelete = async () => {
    if (!user) return;
    await deleteEvent.mutateAsync({ eventId: event.id, userId: user.id });
    setShowDeleteDialog(false);
    navigate("/events");
  };

  const getRoleLabel = (role: string) => {
    switch (role) {
      case "UTAMA": return "Wasit Utama";
      case "CADANGAN": return "Wasit Cadangan";
      default: return role;
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "pending": return "Menunggu";
      case "confirmed": return "Dikonfirmasi";
      case "completed": return "Selesai";
      case "cancelled": return "Dibatalkan";
      case "declined": return "Ditolak";
      default: return status;
    }
  };

  const handleCancelAssignment = async () => {
    if (!selectedAssignment || !cancelReason.trim()) return;
    await cancelAssignment.mutateAsync({
      assignmentId: selectedAssignment.id,
      reason: cancelReason,
    });
    setShowCancelAssignmentDialog(false);
    setSelectedAssignment(null);
    setCancelReason("");
  };

  const openCancelDialog = (assignment: EventAssignment) => {
    setSelectedAssignment(assignment);
    setCancelReason("");
    setShowCancelAssignmentDialog(true);
  };

  // Filter active assignments (not cancelled/declined)
  const activeAssignments = assignments?.filter(a => a.status !== "cancelled" && a.status !== "declined") || [];
  const cancelledAssignments = assignments?.filter(a => a.status === "cancelled" || a.status === "declined") || [];

  return (
    <AppLayout title="Detail Event">
      <div className="animate-fade-in">
        {/* Back Button */}
        <div className="p-4 pb-0">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link to="/events">
              <ArrowLeft className="h-4 w-4 mr-1" />
              Kembali
            </Link>
          </Button>
        </div>

        {/* Event Header */}
        <div className="p-4 space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <h1 className="text-xl font-bold mb-2">{event.name}</h1>
              <StatusBadge status={statusDisplay.variant}>
                {statusDisplay.label}
              </StatusBadge>
            </div>
            <div className="flex gap-2">
              {canEdit && (
                <Button 
                  variant="outline" 
                  size="icon"
                  onClick={() => navigate(`/events/${event.id}/edit`)}
                >
                  <Edit className="h-4 w-4" />
                </Button>
              )}
              {canDelete && (
                <Button
                  variant="outline"
                  size="icon"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => setShowDeleteDialog(true)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {event.description && (
            <p className="text-sm text-muted-foreground">{event.description}</p>
          )}

          <div className="flex flex-wrap gap-4 text-sm">
            <span className="flex items-center gap-2 text-muted-foreground">
              <Calendar className="h-4 w-4" />
              {formatEventDateRangeFull(event)}
            </span>
            {event.location && (
              <span className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="h-4 w-4" />
                {event.location}
              </span>
            )}
          </div>

          {event.kabupaten_kota && (
            <p className="text-sm text-muted-foreground">
              Wilayah: {event.kabupaten_kota.name}
            </p>
          )}
          {event.organizer_user_id && (
            <p className="text-sm text-muted-foreground">
              Akun penyelenggara: {event.organizer?.full_name ?? event.applicant_name ?? "Panitia terhubung"}
            </p>
          )}

          {role === "panitia" && isOrganizerOfEvent && event.status === "DISETUJUI" && (
            <Card className="border-success/30 bg-success/5 shadow-none">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-success">Pusat Kendali Turnamen</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Status dokumen dan modul operasional harian berada di sisi penyelenggara.
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {event.recommendation_token ? "Surat rekomendasi tersedia pada kartu legalitas." : "Surat resmi menunggu penerbitan asosiasi."}
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Card className="shadow-none">
                    <CardContent className="p-3">
                      <p className="font-medium">Kategori &amp; Kuota Tim</p>
                      <p className="mt-1 text-xs text-muted-foreground">Kuota usia, biaya pendaftaran, rekening, dan tautan peserta.</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => setActiveTab("categories")}>Kelola Kategori</Button>
                        <Button size="sm" asChild><Link to={`/events/${event.id}/register-team`}>Tambah Tim Peserta</Link></Button>
                        <Button size="sm" variant="ghost" onClick={async () => {
                          const url = `${window.location.origin}/events/${event.id}/register-team`;
                          await navigator.clipboard.writeText(url);
                          toast.success("Tautan pendaftaran tim berhasil disalin");
                        }}>Salin Tautan Pendaftaran Tim</Button>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="shadow-none">
                    <CardContent className="p-3">
                      <p className="font-medium">Meja Keabsahan</p>
                      <p className="mt-1 text-xs text-muted-foreground">Verifikasi berkas pemain dan kunci roster turnamen.</p>
                      <Button className="mt-3" size="sm" variant="outline" asChild><Link to={`/events/${event.id}/screening`}>Buka Screening</Link></Button>
                    </CardContent>
                  </Card>

                  <Card className="shadow-none">
                    <CardContent className="p-3">
                      <p className="font-medium">Studio Undian</p>
                      <p className="mt-1 text-xs text-muted-foreground">Drawing grup dan susunan bagan gugur.</p>
                      <Button className="mt-3" size="sm" variant="outline" asChild><Link to={`/events/${event.id}/tournament-draw`}>Buka Studio Undian</Link></Button>
                    </CardContent>
                  </Card>

                  <Card className="shadow-none">
                    <CardContent className="p-3">
                      <p className="font-medium">Jadwal &amp; Lembar Laga</p>
                      <p className="mt-1 text-xs text-muted-foreground">Atur kickoff, lapangan, dan lembar pertandingan digital.</p>
                      <Button className="mt-3" size="sm" variant="outline" onClick={() => setActiveTab("matches")}>Kelola Jadwal</Button>
                    </CardContent>
                  </Card>

                  <Card className="shadow-none">
                    <CardContent className="p-3">
                      <p className="font-medium">Klasemen &amp; Top Scorer</p>
                      <p className="mt-1 text-xs text-muted-foreground">Pantau klasemen, pencetak gol, dan kartu pelanggaran.</p>
                      <Button className="mt-3" size="sm" variant="outline" asChild><Link to={`/events/${event.id}/standings`}>Buka Klasemen</Link></Button>
                    </CardContent>
                  </Card>

                  <Card className="shadow-none">
                    <CardContent className="p-3">
                      <p className="font-medium">Penerbitan Sertifikat</p>
                      <p className="mt-1 text-xs text-muted-foreground">Kelola sertifikat peserta dan pejabat turnamen.</p>
                      <Button className="mt-3" size="sm" variant="outline" asChild><Link to={`/events/${event.id}/certificates`}>Buka Sertifikat</Link></Button>
                    </CardContent>
                  </Card>
                </div>
              </CardContent>
            </Card>
          )}

          {(event.status === "DISETUJUI" || event.status === "SELESAI") && (
            <Card className="border-primary/20 bg-primary/[0.03] shadow-none">
              <CardContent className="space-y-3 p-4">
                <div>
                  <h2 className="font-semibold">Surat Rekomendasi Resmi</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Nomor Dokumen: {event.recommendation_number || recommendationVerification?.document?.document_number || "Belum diterbitkan"}
                  </p>
                </div>
                {event.recommendation_token ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void handleDownloadRecommendation()} disabled={!recommendationVerification?.document}>
                      <Download className="mr-2 h-4 w-4" />
                      Unduh Surat Rekomendasi Resmi (PDF)
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/verify/${event.recommendation_token}`}>
                        <ExternalLink className="mr-2 h-4 w-4" />
                        Verifikasi QR Online
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => void handleCopyVerificationLink()}>
                      <Copy className="mr-2 h-4 w-4" />
                      Salin Tautan Verifikasi
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Dokumen resmi akan tersedia setelah penerbitan selesai.</p>
                )}
                {canIssueRecommendation && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleIssueRecommendation()}
                    disabled={issueRecommendation.isPending}
                  >
                    {issueRecommendation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                    Terbitkan / Pulihkan Dokumen
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {role === "panitia" && isOrganizerOfEvent && (
            <Card className="border-primary/20 bg-primary/5 shadow-none">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">Buka Pusat Kendali Turnamen</p>
                  <p className="text-xs text-muted-foreground">Kelola seluruh operasi turnamen dari satu command center.</p>
                </div>
                <Button size="sm" asChild>
                  <Link to={`/tournament-control-center?eventId=${event.id}`}>Pusat Kendali</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Action Buttons */}
          {(canApprove || canComplete) && (
            <Card className="bg-primary/5 border-primary/20">
              <CardContent className="p-4">
                <p className="text-sm font-medium mb-3">Aksi Admin</p>
                <div className="flex flex-wrap gap-2">
                  {canApprove && (
                    <>
                      <Button size="sm" onClick={() => setShowApproveDialog(true)}>
                        <CheckCircle className="h-4 w-4 mr-1" />
                        Setujui
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => setShowRejectDialog(true)}>
                        <XCircle className="h-4 w-4 mr-1" />
                        Tolak
                      </Button>
                    </>
                  )}
                  {canComplete && (
                    <Button size="sm" variant="secondary" onClick={() => setShowCompleteDialog(true)}>
                      <CheckCircle className="h-4 w-4 mr-1" />
                      Tandai Selesai
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {role === "panitia" && canManageTournament && (
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-sm text-primary">Manajemen Turnamen &amp; Jadwal</p>
                    <p className="text-xs text-muted-foreground">Kelola screening keabsahan berkas, kunci roster, dan undian jadwal pertandingan.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/events/${event.id}/screening`}>Meja Screening</Link>
                    </Button>
                    <Button size="sm" variant="default" asChild>
                      <Link to={`/events/${event.id}/tournament-draw`}>Studio Undian &amp; Jadwal</Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {canAssignReferees && (
            <Card className="border-info/20 bg-info/5">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-sm text-info">Otoritas Perwasitan (AFP / AFK)</p>
                    <p className="text-xs text-muted-foreground">Tugaskan korps wasit resmi ke event ini, lalu tempatkan perangkat pada setiap jadwal laga.</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" asChild>
                      <Link to={`/events/${event.id}/assign-referees`}>
                        <UserPlus className="h-4 w-4 mr-1" />
                        Tugaskan Wasit Event
                      </Link>
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setActiveTab("matches")}>Penempatan Wasit Match</Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {!canAssignReferees && event.status !== "DISETUJUI" && event.status !== "SELESAI" && (
            <Card className="bg-muted/50">
              <CardContent className="p-4">
                <p className="text-sm text-muted-foreground text-center">
                  <Clock className="h-4 w-4 inline mr-1" />
                  Penugasan wasit hanya dapat dilakukan setelah event disetujui
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="px-4 pb-8">
          <TabsList scrollable>
            <TabsTrigger value="history">Riwayat</TabsTrigger>
            <TabsTrigger value="referees">
              Wasit
              {activeAssignments.length > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 text-xs bg-primary text-primary-foreground rounded-full">
                  {activeAssignments.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="matches">Jadwal &amp; Lembar Pertandingan</TabsTrigger>
            {isOrganizerOfEvent && (
              <TabsTrigger value="categories">
                Kategori &amp; Kuota
                <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
                  {activeCategoryCount}
                </span>
              </TabsTrigger>
            )}
            {canViewOperationalChecklist && (
              <TabsTrigger value="operational">Kesiapan Operasional (AI)</TabsTrigger>
            )}
            {canViewAccessAudit && (
              <TabsTrigger value="audit-access">Audit Akses</TabsTrigger>
            )}
            {canViewWhatsAppStatus && (
              <TabsTrigger value="whatsapp">
                Notifikasi WA
                {(whatsappStatusData?.summary.needsAttention ?? 0) > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-xs bg-destructive text-destructive-foreground rounded-full">
                    {whatsappStatusData?.summary.needsAttention}
                  </span>
                )}
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="history" className="mt-4 space-y-3">
            {approvals && approvals.length > 0 ? (
              approvals.map((approval) => (
                <Card key={approval.id}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className={`p-2 rounded-full ${
                        approval.status === "approved" ? "bg-green-100 text-green-600" :
                        approval.status === "rejected" ? "bg-red-100 text-red-600" :
                        approval.status === "completed" ? "bg-blue-100 text-blue-600" :
                        "bg-yellow-100 text-yellow-600"
                      }`}>
                        {approval.status === "approved" ? <CheckCircle className="h-4 w-4" /> :
                         approval.status === "rejected" ? <XCircle className="h-4 w-4" /> :
                         approval.status === "completed" ? <CheckCircle className="h-4 w-4" /> :
                         <History className="h-4 w-4" />}
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-sm">
                          {approval.status === "pending" ? "Event Diajukan" :
                           approval.status === "approved" ? "Event Disetujui" :
                           approval.status === "rejected" ? "Event Ditolak" :
                           approval.status === "completed" ? "Event Selesai" :
                           approval.status}
                        </p>
                        {approval.notes && (
                          <p className="text-sm text-muted-foreground mt-1">{approval.notes}</p>
                        )}
                        <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                          {approval.approver && <span>Oleh: {approval.approver.full_name}</span>}
                          <span>•</span>
                          <span>{format(new Date(approval.created_at), "d MMM yyyy HH:mm", { locale: id })}</span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            ) : (
              <Card>
                <CardContent className="p-8 text-center text-muted-foreground">
                  Belum ada riwayat
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="referees" className="mt-4 space-y-3">
            {canAssignReferees && (
              <div className="flex justify-end mb-2">
                <Button size="sm" asChild>
                  <Link to={`/events/${event.id}/assign-referees`}>
                    <UserPlus className="h-4 w-4 mr-1" />
                    Tambah Wasit
                  </Link>
                </Button>
              </div>
            )}
            
            {assignmentsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : assignmentsError ? (
              <Card className="border-destructive/30 bg-destructive/5" role="alert">
                <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
                  <p className="text-sm text-destructive">Data penugasan gagal dimuat. Silakan coba lagi.</p>
                  <Button variant="outline" size="sm" onClick={() => void refetchAssignments()}>Coba lagi</Button>
                </CardContent>
              </Card>
            ) : activeAssignments.length > 0 ? (
              <>
                {activeAssignments.map((assignment) => (
                  <Card key={assignment.id}>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-muted rounded-full flex items-center justify-center">
                          <User className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <div className="flex-1">
                          <p className="font-medium">{assignment.referee?.full_name || "Unknown"}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <StatusBadge status={getRoleBadgeVariant(assignment.role as RefereeRole)}>
                              {getRoleLabel(assignment.role || "CADANGAN")}
                            </StatusBadge>
                            <StatusBadge status={getStatusBadgeVariant(assignment.status as AssignmentStatus)}>
                              {getStatusLabel(assignment.status || "pending")}
                            </StatusBadge>
                          </div>
                        </div>
                        {/* Cancel button for Admin Provinsi */}
                        {isAdminProvinsi() && (assignment.status === "pending" || assignment.status === "confirmed") && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            onClick={() => openCancelDialog(assignment)}
                          >
                            <Ban className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}

                {/* Cancelled assignments section */}
                {cancelledAssignments.length > 0 && (
                  <div className="mt-6">
                    <p className="text-sm font-medium text-muted-foreground mb-2">Dibatalkan</p>
                    {cancelledAssignments.map((assignment) => (
                      <Card key={assignment.id} className="opacity-60">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-muted rounded-full flex items-center justify-center">
                              <User className="h-5 w-5 text-muted-foreground" />
                            </div>
                            <div className="flex-1">
                              <p className="font-medium">{assignment.referee?.full_name || "Unknown"}</p>
                              <div className="flex items-center gap-2 mt-1">
                                <StatusBadge status={getRoleBadgeVariant(assignment.role as RefereeRole)}>
                                  {getRoleLabel(assignment.role || "CADANGAN")}
                                </StatusBadge>
                                <StatusBadge status="error">
                                  {getStatusLabel(assignment.status || "cancelled")}
                                </StatusBadge>
                              </div>
                              {assignment.cancellation_reason && (
                                <p className="text-xs text-muted-foreground mt-2">
                                  Alasan: {assignment.cancellation_reason}
                                </p>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <Card>
                <CardContent className="p-8 text-center text-muted-foreground">
                  Belum ada wasit yang ditugaskan
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="matches" className="mt-4">
            <EventMatchesTab
              eventId={event.id}
              eventDate={event.start_date}
              canManageSchedule={role === "panitia" && canManageTournament}
              canAssignOfficials={canAssignReferees}
            />
          </TabsContent>

          {isOrganizerOfEvent && (
            <TabsContent value="categories" className="mt-4">
              <EventCategoriesTab event={event} canManage={canManageCategories} />
            </TabsContent>
          )}

          {canViewOperationalChecklist && (
            <TabsContent value="operational" className="mt-4">
              <OperationalChecklistTab event={event} />
            </TabsContent>
          )}

          {canViewAccessAudit && (
            <TabsContent value="audit-access" className="mt-4 space-y-3">
              <Card>
                <CardContent className="p-4">
                  <p className="font-medium">Riwayat Akses &amp; Delegasi Event</p>
                  <p className="mt-1 text-sm text-muted-foreground">Perubahan panitia penyelenggara dan delegasi event.</p>
                </CardContent>
              </Card>
              {accessAuditLogs && accessAuditLogs.length > 0 ? accessAuditLogs.map((log) => {
                const oldData = log.old_data as { organizer_name?: string | null; organizer_user_id?: string | null } | null;
                const newData = log.new_data as { organizer_name?: string | null; organizer_user_id?: string | null } | null;
                const reason = typeof log.metadata?.reason === "string" ? log.metadata.reason : "Perubahan delegasi panitia event";
                return (
                  <Card key={log.id}>
                    <CardContent className="p-4 text-sm">
                      <p className="font-medium">{oldData?.organizer_name || "Belum ada panitia"} → {newData?.organizer_name || "Akses dicopot"}</p>
                      <p className="mt-1 text-muted-foreground">Oleh: {log.actor_name || "Admin"}</p>
                      <p className="mt-1 text-muted-foreground">Keterangan: {reason}</p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Makassar" }).format(new Date(log.created_at))} WITA
                      </p>
                    </CardContent>
                  </Card>
                );
              }) : (
                <Card><CardContent className="p-8 text-center text-muted-foreground">Belum ada riwayat perubahan akses</CardContent></Card>
              )}
            </TabsContent>
          )}

          {canViewWhatsAppStatus && (
            <TabsContent value="whatsapp" className="mt-4">
              <EventWhatsAppStatusTab
                eventId={event.id}
                eventName={event.name}
                enabled={canViewWhatsAppStatus}
              />
            </TabsContent>
          )}
        </Tabs>
      </div>

      {/* Approve Dialog */}
      <Dialog open={showApproveDialog} onOpenChange={setShowApproveDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Setujui Event</DialogTitle>
            <DialogDescription>
              Event yang disetujui dapat ditugaskan wasit
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Catatan (Opsional)</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tambahkan catatan..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowApproveDialog(false)}>Batal</Button>
            <Button onClick={handleApprove} disabled={approveEvent.isPending}>
              {approveEvent.isPending ? "Menyetujui..." : "Setujui Event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Dialog */}
      <Dialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak Event</DialogTitle>
            <DialogDescription>
              Berikan alasan penolakan event
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Alasan Penolakan *</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Jelaskan alasan penolakan..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRejectDialog(false)}>Batal</Button>
            <Button variant="destructive" onClick={handleReject} disabled={rejectEvent.isPending || !notes.trim()}>
              {rejectEvent.isPending ? "Menolak..." : "Tolak Event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Complete Dialog */}
      <Dialog open={showCompleteDialog} onOpenChange={setShowCompleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Selesaikan Event</DialogTitle>
            <DialogDescription>
              Tandai event sebagai selesai
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Catatan (Opsional)</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tambahkan catatan..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCompleteDialog(false)}>Batal</Button>
            <Button onClick={handleComplete} disabled={completeEvent.isPending}>
              {completeEvent.isPending ? "Menyimpan..." : "Tandai Selesai"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Assignment Dialog */}
      <Dialog open={showCancelAssignmentDialog} onOpenChange={setShowCancelAssignmentDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan Penugasan</DialogTitle>
            <DialogDescription>
              Anda akan membatalkan penugasan wasit {selectedAssignment?.referee?.full_name} untuk event ini.
              Wasit akan melihat pembatalan ini beserta alasan yang Anda berikan.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Alasan Pembatalan *</Label>
              <Textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Jelaskan alasan pembatalan penugasan..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCancelAssignmentDialog(false)}>Batal</Button>
            <Button 
              variant="destructive" 
              onClick={handleCancelAssignment} 
              disabled={cancelAssignment.isPending || !cancelReason.trim()}
            >
              {cancelAssignment.isPending ? "Membatalkan..." : "Konfirmasi Pembatalan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Event Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus Event</DialogTitle>
            <DialogDescription>
              Anda yakin ingin menghapus event "{event?.name}"?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {activeAssignmentsCount > 0 && (
              <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <p className="text-sm text-yellow-800">
                  ⚠️ Event ini memiliki <strong>{activeAssignmentsCount}</strong> penugasan wasit aktif yang akan terpengaruh.
                </p>
              </div>
            )}
            <div className="p-4 bg-muted rounded-lg text-sm text-muted-foreground">
              <p>ℹ️ Event yang dihapus tidak akan tampil di daftar, namun datanya tetap tersimpan untuk keperluan audit. Admin Provinsi dapat memulihkan event yang sudah dihapus.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>Batal</Button>
            <Button 
              variant="destructive" 
              onClick={handleDelete}
              disabled={deleteEvent.isPending}
            >
              {deleteEvent.isPending ? "Menghapus..." : "Hapus Event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/$id/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Detail Event \u2014 AFP Sulsel" },
      { name: "description", content: "Detail Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Detail Event \u2014 AFP Sulsel" },
      { property: "og:description", content: "Detail Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia"]} requireProfileComplete>
      <EventDetail />
    </ProtectedRoute>
  ),
});
