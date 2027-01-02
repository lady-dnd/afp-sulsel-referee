import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState, useMemo, useEffect } from "react";
import { useNavigate, useParams } from "@/lib/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/status-badge";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Trophy,
  Search,
  UserPlus,
  UserMinus,
  Users,
  AlertTriangle,
  Crown,
  User,
  Sparkles,
  FileText,
  Filter,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useEvent } from "@/hooks/useEvents";
import {
  useEventAssignments,
  useAvailableReferees,
  useAssignReferee,
  useUpdateAssignment,
  useRemoveAssignment,
  type RefereeRole,
  type AvailableReferee,
  type EventAssignment,
} from "@/hooks/useEventAssignments";
import {
  useSmartRefereeSuggestions,
  useBatchAssignReferees,
  type SmartReferee,
} from "@/hooks/useSmartAssignment";
import { getLicenseBadgeColor } from "@/hooks/useReferees";
import { formatEventDateRangeFull } from "@/lib/dateUtils";
import { SmartSuggestionCard } from "@/components/assignment/SmartSuggestionCard";
import { BatchAssignmentBar } from "@/components/assignment/BatchAssignmentBar";
import { SaveTemplateDialog, ApplyTemplateDialog } from "@/components/assignment/AssignmentTemplateDialog";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessAssignRefereesForEvent } from "@/lib/eventPermissions";
import { useRefereeEligibility, type RefereeEligibilitySnapshot } from "@/hooks/useRefereeLogbook";
import { useFinalizeEventRefereeAssignments, useRefereeAssignmentLetterDocument, useIssueRefereeAssignmentLetter } from "@/hooks/useEventApprovalActions";
import { matchesRefereeRegionFilter, UNASSIGNED_REGION_FILTER } from "@/lib/fetchAllActiveReferees";


const INITIAL_VISIBLE_REFEREES = 40;
import { buildRefereeAssignmentLetterPayload, downloadRefereeAssignmentLetterPdf } from "@/lib/pdf/refereeAssignmentLetterPdf";

function matchesEligibilityFilters(
  refereeId: string,
  eligibility: Record<string, RefereeEligibilitySnapshot> | undefined,
  licenseFilter: string,
  fitnessFilter: string,
): boolean {
  const summary = eligibility?.[refereeId];
  if (licenseFilter !== "all" && summary?.licenseStatus !== licenseFilter) return false;
  if (fitnessFilter === "passed" && summary?.fitnessStatus !== "passed") return false;
  if (fitnessFilter === "failed" && summary?.fitnessStatus !== "failed") return false;
  if (fitnessFilter === "due" && summary?.fitnessStatus !== "missing" && summary?.fitnessStatus !== "stale") {
    return false;
  }
  return true;
}

function RefereeAssignment() {
  const navigate = useNavigate();
  const { id: eventId } = useParams<{ id: string }>();
  const { role, kabupatenKotaId } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRole, setSelectedRole] = useState<RefereeRole>("CADANGAN");
  const [selectedReferees, setSelectedReferees] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<"smart" | "all">("smart");
  const [filterRecommendation, setFilterRecommendation] = useState<string>("all");
  const [filterLicenseStatus, setFilterLicenseStatus] = useState("all");
  const [filterFitnessStatus, setFilterFitnessStatus] = useState("all");
  const [filterRegionId, setFilterRegionId] = useState("all");
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_REFEREES);
  const [cancellationReason, setCancellationReason] = useState("");
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [applyTemplateOpen, setApplyTemplateOpen] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [resendMode, setResendMode] = useState<"new_or_failed" | "all">("new_or_failed");
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    action: "assign" | "remove";
    referee?: AvailableReferee | SmartReferee;
    assignment?: EventAssignment;
  }>({ open: false, action: "assign" });

  const { data: event, isLoading: eventLoading, error: eventError, refetch: refetchEvent } = useEvent(eventId || "");
  const { data: assignments, isLoading: assignmentsLoading, error: assignmentsError, refetch: refetchAssignments } = useEventAssignments(eventId || "");
  const { data: availableReferees, isLoading: refereesLoading, error: refereesError, refetch: refetchReferees } = useAvailableReferees(eventId || "");
  const activeAssignments = useMemo(
    () => (assignments ?? []).filter((assignment) => assignment.status === "confirmed" || assignment.status === "pending"),
    [assignments],
  );
  const { data: smartSuggestions, isLoading: suggestionsLoading, refetch: refetchSuggestions, error: suggestionsError } = useSmartRefereeSuggestions(
    eventId || "",
    event?.kabupaten_kota_id || null,
    event?.category || null
  );

  const assignMutation = useAssignReferee();
  const updateMutation = useUpdateAssignment();
  const removeMutation = useRemoveAssignment();
  const batchAssignMutation = useBatchAssignReferees();
  const finalizeMutation = useFinalizeEventRefereeAssignments();
  const assignmentLetterDocument = useRefereeAssignmentLetterDocument(eventId || "");
  const issueAssignmentLetterMutation = useIssueRefereeAssignmentLetter();

  const qualificationCandidates = useMemo(() => {
    const candidates = new Map<string, { id: string; license_level?: string | null }>();
    for (const referee of [...(availableReferees ?? []), ...(smartSuggestions ?? [])]) {
      candidates.set(referee.id, { id: referee.id, license_level: referee.license_level });
    }
    for (const assignment of assignments ?? []) {
      if (assignment.referee?.id) {
        candidates.set(assignment.referee.id, {
          id: assignment.referee.id,
          license_level: assignment.referee.license_level,
        });
      }
    }
    return [...candidates.values()];
  }, [availableReferees, smartSuggestions, assignments]);
  const refereeEligibility = useRefereeEligibility(qualificationCandidates);
  const eligibilityReady = qualificationCandidates.length === 0 || Boolean(
    !refereeEligibility.isLoading && !refereeEligibility.isError && refereeEligibility.data,
  );

  const assignmentQueryError = assignmentsError || refereesError || suggestionsError;
  const retryAssignmentQueries = () => {
    void Promise.all([refetchAssignments(), refetchReferees(), refetchSuggestions()]);
  };

  // Filter smart suggestions
  const eventScope = event?.tournament_scope ?? "LOKAL_KABUPATEN";
  const isNonLocalEvent = ["LINTAS_WILAYAH", "PROVINSI", "NASIONAL_OPEN"].includes(eventScope);
  const isProvinceWideViewer = (role === "admin_provinsi" || role === "super_admin") && isNonLocalEvent;

  const hasUnassignedRegion = useMemo(() =>
    [...(availableReferees ?? []), ...(smartSuggestions ?? [])]
      .some((referee) => !referee.kabupaten_kota_id),
  [availableReferees, smartSuggestions]);

  const regionOptions = useMemo(() => {
    const regions = new Map<string, string>();
    for (const referee of [...(availableReferees ?? []), ...(smartSuggestions ?? [])]) {
      if (referee.kabupaten_kota_id) {
        regions.set(referee.kabupaten_kota_id, referee.kabupaten_kota_name ?? "Belum ditetapkan");
      }
    }
    return [...regions.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [availableReferees, smartSuggestions]);

  const filteredSmartSuggestions = useMemo(() => {
    let filtered = smartSuggestions || [];

    if (searchQuery) {
      filtered = filtered.filter((r) =>
        r.full_name.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    if (filterRecommendation !== "all") {
      filtered = filtered.filter((r) => r.recommendation === filterRecommendation);
    }

    if (filterRegionId !== "all") {
      filtered = filtered.filter((referee) =>
        matchesRefereeRegionFilter(referee.kabupaten_kota_id, filterRegionId)
      );
    }

    filtered = filtered.filter((referee) => matchesEligibilityFilters(
      referee.id,
      refereeEligibility.data,
      filterLicenseStatus,
      filterFitnessStatus,
    ));

    return filtered;
  }, [smartSuggestions, searchQuery, filterRecommendation, filterRegionId, filterLicenseStatus, filterFitnessStatus, refereeEligibility.data]);

  // Filter available referees (for "all" tab)
  const filteredReferees = useMemo(() => {
    return (availableReferees || []).filter((ref) =>
      ref.full_name.toLowerCase().includes(searchQuery.toLowerCase())
      && matchesRefereeRegionFilter(ref.kabupaten_kota_id, filterRegionId)
      && matchesEligibilityFilters(
        ref.id,
        refereeEligibility.data,
        filterLicenseStatus,
        filterFitnessStatus,
      )
    );
  }, [availableReferees, searchQuery, filterRegionId, filterLicenseStatus, filterFitnessStatus, refereeEligibility.data]);

  const refereesWithoutConflict = filteredReferees.filter((r) => !r.has_conflict);
  const refereesWithConflict = filteredReferees.filter((r) => r.has_conflict);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_REFEREES);
  }, [searchQuery, filterRegionId, filterLicenseStatus, filterFitnessStatus, filterRecommendation, activeTab]);

  // Selected referees info for template saving
  const selectedRefereesInfo = useMemo(() => {
    const allReferees = [...(smartSuggestions || []), ...(availableReferees || [])];
    return Array.from(selectedReferees).map((id) => {
      const ref = allReferees.find((r) => r.id === id);
      return {
        refereeId: id,
        name: ref?.full_name || "Unknown",
        role: selectedRole,
      };
    });
  }, [selectedReferees, smartSuggestions, availableReferees, selectedRole]);

  const handleAssign = (referee: AvailableReferee | SmartReferee) => {
    setConfirmDialog({ open: true, action: "assign", referee });
  };

  const handleRemove = (assignment: EventAssignment) => {
    setCancellationReason("");
    setConfirmDialog({ open: true, action: "remove", assignment });
  };

  const handleRoleChange = (assignmentId: string, newRole: RefereeRole) => {
    if (updateMutation.isPending) return;
    updateMutation.mutate({ assignmentId, role: newRole });
  };

  const handleSelectReferee = (refereeId: string, selected: boolean) => {
    setSelectedReferees((prev) => {
      const next = new Set(prev);
      if (selected) {
        next.add(refereeId);
      } else {
        next.delete(refereeId);
      }
      return next;
    });
  };

  const handleBatchAssign = async (role: RefereeRole) => {
    if (selectedReferees.size === 0 || !eligibilityReady) return;

    await batchAssignMutation.mutateAsync({
      eventId: eventId!,
      assignments: Array.from(selectedReferees).map((refereeId) => ({
        refereeId,
        role,
      })),
    });

    setSelectedReferees(new Set());
  };

  const confirmAction = async () => {
    if (confirmDialog.action === "assign" && !eligibilityReady) return;
    if (confirmDialog.action === "assign" && confirmDialog.referee) {
      await assignMutation.mutateAsync({
        eventId: eventId!,
        refereeId: confirmDialog.referee.id,
        role: selectedRole,
      });
    } else if (confirmDialog.action === "remove" && confirmDialog.assignment) {
      if (!cancellationReason.trim()) return;
      await removeMutation.mutateAsync({
        assignmentId: confirmDialog.assignment.id,
        reason: cancellationReason,
      });
    }
    setConfirmDialog({ open: false, action: "assign" });
  };

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  if (eventLoading) {
    return (
      <div className="min-h-screen bg-background p-4">
        <Skeleton className="h-12 w-64 mb-4" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="h-64" />
          <Skeleton className="h-96 lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (eventError) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center max-w-md p-4" role="alert">
          <h2 className="text-xl font-semibold mb-2">Event gagal dimuat</h2>
          <p className="text-sm text-muted-foreground mb-4">{eventError instanceof Error ? eventError.message : "Terjadi kesalahan saat memuat event."}</p>
          <div className="flex justify-center gap-2">
            <Button variant="outline" onClick={() => navigate(-1)}>Kembali</Button>
            <Button onClick={() => void refetchEvent()}>Coba lagi</Button>
          </div>
        </div>
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Event tidak ditemukan</h2>
          <Button variant="outline" onClick={() => navigate(-1)}>
            Kembali
          </Button>
        </div>
      </div>
    );
  }

  if (!canAccessAssignRefereesForEvent(role, kabupatenKotaId, event)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="text-center max-w-md space-y-3" role="alert">
          <h2 className="text-xl font-semibold">Akses Penugasan Ditolak</h2>
          <p className="text-sm text-muted-foreground">
            {isNonLocalEvent
              ? "Penugasan wasit untuk event lintas wilayah, provinsi, atau nasional hanya dapat dilakukan oleh Admin Provinsi. Admin Kabupaten/Kota tidak dapat menambah, mengubah, membatalkan, mengaktifkan ulang, atau memfinalisasi penugasan event ini."
              : "Penugasan wasit hanya dapat dilakukan oleh Admin Provinsi atau Admin Kabupaten/Kota sesuai wilayah event."}
          </p>
          <Button variant="outline" onClick={() => navigate(`/events/${event.id}`)}>
            Kembali ke Detail Event
          </Button>
        </div>
      </div>
    );
  }

  const isApproved = event.status === "DISETUJUI";

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-background border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <h1 className="break-words text-lg font-bold">Penugasan Wasit</h1>
              <p className="text-xs text-muted-foreground">
                {isApproved ? "Tugaskan wasit untuk event" : "Event belum disetujui"}
              </p>
              <Badge variant="outline" className="mt-1 w-fit text-xs">
                {{
                  LOKAL_KABUPATEN: "Lokal Kabupaten",
                  LINTAS_WILAYAH: "Lintas Wilayah",
                  PROVINSI: "Provinsi",
                  NASIONAL_OPEN: "Nasional Open",
                }[eventScope] ?? "Lokal Kabupaten"}
              </Badge>
              {isProvinceWideViewer && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Wasit dari seluruh kabupaten/kota dapat ditugaskan.
                </p>
              )}
            </div>
          </div>

          {isApproved && (
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
              <Button className="min-h-10 w-full sm:w-auto" variant="outline" onClick={() => setApplyTemplateOpen(true)}>
                <FileText className="h-4 w-4 mr-2" />
                Template
              </Button>
              <Button
                className="min-h-10 w-full sm:w-auto"
                onClick={() => {
                  setResendMode("new_or_failed");
                  setFinalizeOpen(true);
                }}
                disabled={finalizeMutation.isPending || assignmentsLoading}
              >
                <FileText className="h-4 w-4 mr-2" />
                Penugasan Selesai
              </Button>
            </div>
          )}
        </div>
      </header>
        {assignmentQueryError && (
          <div className="mx-auto max-w-7xl px-4 pt-4" role="alert">
            <Card className="border-destructive/30 bg-destructive/5">
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-destructive">Data penugasan atau rekomendasi gagal dimuat. Silakan coba lagi.</p>
                <Button variant="outline" size="sm" onClick={retryAssignmentQueries}>Coba lagi</Button>
              </CardContent>
            </Card>
          </div>
        )}
        {refereeEligibility.isError && (
          <div className="mx-auto max-w-7xl px-4 pt-4" role="alert">
            <Card className="border-destructive/30 bg-destructive/5">
              <CardContent className="p-4 text-sm text-destructive">
                Status lisensi dan tes fisik gagal dimuat. Penugasan baru dinonaktifkan sampai data kelayakan dapat diverifikasi.
              </CardContent>
            </Card>
          </div>
        )}

      <main className="p-4 pb-24 max-w-7xl mx-auto">
        {(event as typeof event & { recommendation_stale_at?: string | null; assignment_letter_stale_at?: string | null }).recommendation_stale_at
          || (event as typeof event & { recommendation_stale_at?: string | null; assignment_letter_stale_at?: string | null }).assignment_letter_stale_at ? (
          <Card className="mb-6 border-warning bg-warning/5">
            <CardContent className="flex items-center gap-3 py-4">
              <AlertTriangle className="h-5 w-5 text-warning" />
              <p className="text-sm">
                Susunan wasit berubah sejak surat terakhir diterbitkan. Klik Penugasan Selesai untuk menerbitkan ulang.
              </p>
            </CardContent>
          </Card>
        ) : null}

        {!isApproved && (
          <Card className="mb-6 border-warning bg-warning/5">
            <CardContent className="flex items-center gap-3 py-4">
              <AlertTriangle className="h-5 w-5 text-warning" />
              <p className="text-sm">
                Event harus disetujui terlebih dahulu sebelum dapat menugaskan wasit.
              </p>
            </CardContent>
          </Card>
        )}

        {isApproved && (
          <Card className="mb-6">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Surat Tugas Wasit (Resmi)</CardTitle>
              <CardDescription>Dokumen resmi terpisah dengan nomor surat dan QR verifikasi sendiri.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 break-words text-sm">
                {assignmentLetterDocument.data ? (
                  <>
                    <p className="font-medium">{assignmentLetterDocument.data.document_number}</p>
                    <p className="text-muted-foreground">
                      Diterbitkan {new Date(assignmentLetterDocument.data.issued_at).toLocaleDateString("id-ID")}
                    </p>
                  </>
                ) : (
                  <p className="text-muted-foreground">Surat Tugas belum diterbitkan.</p>
                )}
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                <Button
                  className="min-h-10 w-full sm:w-auto"
                  variant="outline"
                  onClick={() => issueAssignmentLetterMutation.mutate({ eventId: eventId || "" })}
                  disabled={issueAssignmentLetterMutation.isPending}
                >
                  <FileText className="mr-2 h-4 w-4" />
                  {assignmentLetterDocument.data ? "Perbarui Surat Tugas Wasit" : "Terbitkan Surat Tugas Wasit"}
                </Button>
                {assignmentLetterDocument.data && (
                  <Button
                    className="min-h-10 w-full sm:w-auto"
                    onClick={() => {
                      const document = assignmentLetterDocument.data;
                      if (!document) return;
                      const payload = buildRefereeAssignmentLetterPayload(
                        document,
                        document.verification_token,
                        new URL(`/verify/${encodeURIComponent(document.verification_token)}`, window.location.origin).toString(),
                      );
                      void downloadRefereeAssignmentLetterPdf(payload, `${document.document_number.replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`);
                    }}
                  >
                    <FileText className="mr-2 h-4 w-4" />
                    Unduh Surat Tugas Wasit (PDF)
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column - Event Info & Assigned Referees */}
          <div className="lg:col-span-1 space-y-4">
            {/* Event Information */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                      <Trophy className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-base">Informasi Event</CardTitle>
                    </div>
                  </div>
                  <StatusBadge status={isApproved ? "success" : "warning"}>
                    {event.status}
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <h3 className="font-semibold text-lg">{event.name}</h3>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Calendar className="h-4 w-4" />
                  <span>{formatEventDateRangeFull(event)}</span>
                </div>
                {event.location && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <MapPin className="h-4 w-4" />
                    <span>{event.location}</span>
                  </div>
                )}
                {event.kabupaten_kota && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Users className="h-4 w-4" />
                    <span>{event.kabupaten_kota.name}</span>
                  </div>
                )}
                {event.category && (
                  <Badge variant="secondary">{event.category}</Badge>
                )}
                <div className="pt-2 border-t">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Wasit Ditugaskan</span>
                    <Badge variant="secondary">{activeAssignments.length}</Badge>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Assigned Referees */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  Wasit Ditugaskan
                </CardTitle>
                <CardDescription>
                  {assignmentsLoading
                    ? "Memuat..."
                    : assignments?.length === 0
                    ? "Belum ada wasit yang ditugaskan"
                    : `${activeAssignments.length} wasit aktif ditugaskan`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {assignmentsLoading ? (
                  <div className="space-y-2">
                    {[1, 2].map((i) => (
                      <Skeleton key={i} className="h-16 w-full" />
                    ))}
                  </div>
                ) : assignments?.length === 0 ? (
                  <div className="text-center py-6 text-muted-foreground">
                    <Users className="h-10 w-10 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Pilih wasit dari daftar</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {assignments?.map((assignment) => (
                      <div
                        key={assignment.id}
                        className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <Avatar className="h-10 w-10 shrink-0">
                            <AvatarImage src={assignment.referee?.profile_photo_url || undefined} />
                            <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                              {getInitials(assignment.referee?.full_name || "?")}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-medium">{assignment.referee?.full_name}</p>
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              {assignment.referee?.license_level && (
                                <Badge
                                  variant="outline"
                                  className={`text-xs ${getLicenseBadgeColor(assignment.referee.license_level)}`}
                                >
                                  {assignment.referee.license_level}
                                </Badge>
                              )}
                              <Badge variant="outline" className="text-xs">
                                {assignment.status === "confirmed" ? "Dikonfirmasi" : assignment.status === "pending" ? "Menunggu Konfirmasi" : assignment.status === "declined" ? "Ditolak" : "Dibatalkan"}
                              </Badge>
                              <EligibilityWarnings summary={refereeEligibility.data?.[assignment.referee_id]} loading={refereeEligibility.isLoading} />
                              <Select
                                value={assignment.role}
                                onValueChange={(value: RefereeRole) =>
                                  handleRoleChange(assignment.id, value)
                                }
                              >
                                <SelectTrigger disabled={updateMutation.isPending} className="h-6 w-auto shrink-0 border-none bg-transparent px-2 text-xs">
                                  <div className="flex items-center gap-1">
                                    {assignment.role === "UTAMA" ? (
                                      <Crown className="h-3 w-3" />
                                    ) : (
                                      <User className="h-3 w-3" />
                                    )}
                                    <SelectValue />
                                  </div>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="UTAMA">
                                    <div className="flex items-center gap-2">
                                      <Crown className="h-3 w-3" />
                                      Utama
                                    </div>
                                  </SelectItem>
                                  <SelectItem value="CADANGAN">
                                    <div className="flex items-center gap-2">
                                      <User className="h-3 w-3" />
                                      Cadangan
                                    </div>
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => handleRemove(assignment)}
                          disabled={removeMutation.isPending || updateMutation.isPending}
                        >
                          <UserMinus className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column - Available Referees */}
          <div className="lg:col-span-2">
            <Card className="h-full">
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Pilih Wasit</CardTitle>
                      <CardDescription>
                        {isApproved
                          ? "Pilih wasit untuk ditugaskan ke event ini"
                          : "Setujui event terlebih dahulu"}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select
                        value={selectedRole}
                        onValueChange={(value: RefereeRole) => setSelectedRole(value)}
                        disabled={!isApproved}
                      >
                        <SelectTrigger className="w-32">
                          <SelectValue placeholder="Peran" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="UTAMA">
                            <div className="flex items-center gap-2">
                              <Crown className="h-3 w-3" />
                              Utama
                            </div>
                          </SelectItem>
                          <SelectItem value="CADANGAN">
                            <div className="flex items-center gap-2">
                              <User className="h-3 w-3" />
                              Cadangan
                            </div>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {isApproved && (
                    <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "smart" | "all")}>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <TabsList>
                          <TabsTrigger value="smart" className="flex items-center gap-1.5">
                            <Sparkles className="h-4 w-4" />
                            Rekomendasi ({filteredSmartSuggestions.length})
                          </TabsTrigger>
                          <TabsTrigger value="all" className="flex items-center gap-1.5">
                            <Users className="h-4 w-4" />
                            Semua ({filteredReferees.length})
                          </TabsTrigger>
                        </TabsList>

                        <div className="grid flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          <div className="relative sm:col-span-2 lg:col-span-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input
                              placeholder="Cari wasit..."
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              className="pl-9"
                            />
                          </div>

                          {isProvinceWideViewer && (
                            <Select value={filterRegionId} onValueChange={setFilterRegionId}>
                              <SelectTrigger aria-label="Filter asal kabupaten kota">
                                <SelectValue placeholder="Semua Wilayah" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Semua Wilayah</SelectItem>
                                {hasUnassignedRegion && (
                                  <SelectItem value={UNASSIGNED_REGION_FILTER}>Belum ditetapkan</SelectItem>
                                )}
                                {regionOptions.map((region) => (
                                  <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                          <Select value={filterLicenseStatus} onValueChange={setFilterLicenseStatus}>
                            <SelectTrigger aria-label="Filter status lisensi"><SelectValue placeholder="Semua lisensi" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">Semua lisensi</SelectItem>
                              <SelectItem value="active">Lisensi aktif</SelectItem>
                              <SelectItem value="inactive">Nonaktif</SelectItem>
                              <SelectItem value="unknown">Belum tercatat</SelectItem>
                            </SelectContent>
                          </Select>
                          <Select value={filterFitnessStatus} onValueChange={setFilterFitnessStatus}>
                            <SelectTrigger aria-label="Filter status tes fisik"><SelectValue placeholder="Semua tes fisik" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">Semua tes fisik</SelectItem>
                              <SelectItem value="passed">Lulus tahunan</SelectItem>
                              <SelectItem value="failed">Tes terakhir gagal</SelectItem>
                              <SelectItem value="due">Belum / kedaluwarsa</SelectItem>
                            </SelectContent>
                          </Select>
                          {activeTab === "smart" && (
                            <Select value={filterRecommendation} onValueChange={setFilterRecommendation}>
                              <SelectTrigger aria-label="Filter rekomendasi"><Filter className="mr-2 h-4 w-4" /><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Semua rekomendasi</SelectItem>
                                <SelectItem value="high">Sangat Cocok</SelectItem>
                                <SelectItem value="medium">Cukup Cocok</SelectItem>
                                <SelectItem value="low">Kurang Cocok</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </div>
                    </Tabs>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {!isApproved ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <AlertTriangle className="h-12 w-12 mx-auto mb-3 opacity-30" />
                    <p>Event harus disetujui untuk menugaskan wasit</p>
                  </div>
                ) : activeTab === "smart" ? (
                  // Smart suggestions tab
                  suggestionsLoading ? (
                    <div className="grid grid-cols-1 gap-3">
                      {[1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-40" />
                      ))}
                    </div>
                  ) : filteredSmartSuggestions.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
                      <p>Tidak ada rekomendasi tersedia</p>
                      <Button
                        variant="link"
                        onClick={() => setActiveTab("all")}
                        className="mt-1"
                      >
                        Lihat semua wasit
                      </Button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3">
                      {filteredSmartSuggestions.slice(0, visibleCount).map((referee) => (
                        <div key={referee.id} className="space-y-2">
                          <SmartSuggestionCard
                            referee={referee}
                            selected={selectedReferees.has(referee.id)}
                            onSelect={(selected) => handleSelectReferee(referee.id, selected)}
                            onAssign={() => handleAssign(referee)}
                            isAssigning={assignMutation.isPending}
                            disabled={!eligibilityReady}
                          />
                          <EligibilityWarnings summary={refereeEligibility.data?.[referee.id]} loading={refereeEligibility.isLoading} />
                        </div>
                      ))}
                      {filteredSmartSuggestions.length > visibleCount && (
                        <div className="flex flex-col items-center gap-2 pt-2">
                          <p className="text-xs text-muted-foreground">
                            Menampilkan {Math.min(visibleCount, filteredSmartSuggestions.length)} dari {filteredSmartSuggestions.length} wasit
                          </p>
                          <Button
                            variant="outline"
                            className="w-full sm:w-auto"
                            onClick={() => setVisibleCount((count) => count + INITIAL_VISIBLE_REFEREES)}
                          >
                            Muat lebih banyak (+40)
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  // All referees tab
                  refereesLoading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {[1, 2, 3, 4].map((i) => (
                        <Skeleton key={i} className="h-32" />
                      ))}
                    </div>
                  ) : refereesError ? (
                    <div className="text-center py-12 text-destructive">
                      <AlertTriangle className="h-12 w-12 mx-auto mb-3 opacity-50" />
                      <p>{refereesError.message}</p>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {refereesWithoutConflict.slice(0, visibleCount).map((referee) => (
                          <Card
                            key={referee.id}
                            className={`border-border hover:border-primary/30 transition-colors ${
                              selectedReferees.has(referee.id) ? "border-primary ring-2 ring-primary/20" : ""
                            }`}
                          >
                            <CardContent className="p-4">
                              <div className="flex items-start justify-between">
                                <div className="flex items-center gap-3">
                                  <input
                                    type="checkbox"
                                    checked={selectedReferees.has(referee.id)}
                                    onChange={(e) => handleSelectReferee(referee.id, e.target.checked)}
                                    className="mt-1"
                                  />
                                  <Avatar className="h-12 w-12">
                                    <AvatarImage src={referee.profile_photo_url || undefined} />
                                    <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                                      {getInitials(referee.full_name)}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <p className="font-semibold">{referee.full_name}</p>
                                  {referee.can_reassign && (
                                    <Badge variant="outline" className="mt-1 w-fit text-xs">Tugaskan Ulang</Badge>
                                  )}
                                    <div className="flex items-center gap-2 mt-0.5">
                                      {referee.license_level && (
                                        <Badge
                                          variant="outline"
                                          className={`text-xs ${getLicenseBadgeColor(referee.license_level)}`}
                                        >
                                          {referee.license_level}
                                        </Badge>
                                      )}
                                      <span className="text-xs text-muted-foreground">
                                        {referee.kabupaten_kota_name ?? "Belum ditetapkan"}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <EligibilityWarnings summary={refereeEligibility.data?.[referee.id]} loading={refereeEligibility.isLoading} />
                              <div className="flex items-center justify-end mt-3 pt-3 border-t">
                                <Button
                                  size="sm"
                                  onClick={() => handleAssign(referee)}
                                  disabled={assignMutation.isPending || !eligibilityReady}
                                >
                                  <UserPlus className="h-4 w-4 mr-1" />
                                  {referee.can_reassign ? "Tugaskan Ulang" : "Tugaskan"}
                                </Button>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>

                      {refereesWithoutConflict.length > visibleCount && (
                        <div className="flex flex-col items-center gap-2 pt-3">
                          <p className="text-xs text-muted-foreground">
                            Menampilkan {Math.min(visibleCount, refereesWithoutConflict.length)} dari {filteredReferees.length} wasit
                          </p>
                          <Button
                            variant="outline"
                            className="w-full sm:w-auto"
                            onClick={() => setVisibleCount((count) => count + INITIAL_VISIBLE_REFEREES)}
                          >
                            Muat lebih banyak (+40)
                          </Button>
                        </div>
                      )}

                      {refereesWithoutConflict.length === 0 && refereesWithConflict.length === 0 && (
                        <div className="text-center py-12 text-muted-foreground">
                          <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
                          <p>Tidak ada wasit tersedia</p>
                          {searchQuery && (
                            <Button
                              variant="link"
                              onClick={() => setSearchQuery("")}
                              className="mt-1"
                            >
                              Reset pencarian
                            </Button>
                          )}
                        </div>
                      )}

                      {/* Referees with conflicts */}
                      {refereesWithConflict.length > 0 && (
                        <div className="mt-6 pt-6 border-t">
                          <h4 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-warning" />
                            Wasit dengan Jadwal Bentrok ({refereesWithConflict.length})
                          </h4>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {refereesWithConflict.slice(0, visibleCount).map((referee) => (
                              <Card
                                key={referee.id}
                                className="border-border bg-muted/30 opacity-60"
                              >
                                <CardContent className="p-4">
                                  <div className="flex items-center gap-3">
                                    <Avatar className="h-10 w-10">
                                      <AvatarImage src={referee.profile_photo_url || undefined} />
                                      <AvatarFallback className="bg-muted text-muted-foreground font-semibold">
                                        {getInitials(referee.full_name)}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div className="flex-1">
                                      <p className="font-medium text-sm">{referee.full_name}</p>
                                      <p className="text-xs text-warning">
                                        Sudah bertugas di tanggal yang sama
                                      </p>
                                    </div>
                                  </div>
                                  <EligibilityWarnings summary={refereeEligibility.data?.[referee.id]} loading={refereeEligibility.isLoading} />
                                </CardContent>
                              </Card>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      {/* Batch Assignment Bar */}
      <BatchAssignmentBar
        selectedCount={selectedReferees.size}
        onAssign={handleBatchAssign}
        onClear={() => setSelectedReferees(new Set())}
        onSaveAsTemplate={() => setSaveTemplateOpen(true)}
        isAssigning={batchAssignMutation.isPending}
        disabled={!eligibilityReady}
      />

      {/* Confirmation Dialog */}
      <AlertDialog
        open={confirmDialog.open}
        onOpenChange={(open) => {
          setConfirmDialog((prev) => ({ ...prev, open }));
          if (!open) setCancellationReason("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmDialog.action === "assign"
                ? "Tugaskan Wasit?"
                : "Batalkan Penugasan?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDialog.action === "assign" ? (
                <>
                  Anda akan menugaskan{" "}
                  <span className="font-semibold">{confirmDialog.referee?.full_name}</span>{" "}
                  sebagai wasit{" "}
                  <span className="font-semibold">{selectedRole.toLowerCase()}</span> untuk
                  event ini.
                </>
              ) : (
                <>
                  Anda akan membatalkan penugasan{" "}
                  <span className="font-semibold">
                    {confirmDialog.assignment?.referee?.full_name}
                  </span>{" "}
                  dari event ini.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirmDialog.action === "remove" && (
            <Input
              aria-label="Alasan pembatalan"
              placeholder="Alasan pembatalan wajib diisi"
              maxLength={500}
              value={cancellationReason}
              onChange={(inputEvent) => setCancellationReason(inputEvent.target.value)}
            />
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmAction}
              disabled={
                assignMutation.isPending ||
                removeMutation.isPending ||
                (confirmDialog.action === "remove" && !cancellationReason.trim())
              }
              className={
                confirmDialog.action === "remove"
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : ""
              }
            >
              {assignMutation.isPending || removeMutation.isPending
                ? "Memproses..."
                : confirmDialog.action === "assign" ? "Tugaskan" : "Batalkan Penugasan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={finalizeOpen} onOpenChange={(open) => {
        if (open) setResendMode("new_or_failed");
        setFinalizeOpen(open);
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Selesaikan Penugasan Wasit?</AlertDialogTitle>
            <AlertDialogDescription>
              Sistem akan menyimpan lampiran wasit berstatus terkonfirmasi dan menunggu konfirmasi,
              menerbitkan atau memperbarui Surat Rekomendasi dan Surat Tugas Wasit, lalu mengirim notifikasi akhir
              ke penyelenggara beserta tautan Surat Tugas Wasit melalui WhatsApp pribadi masing-masing wasit.
              Penugasan yang dibatalkan atau ditolak tidak dimasukkan.
              <span className="mt-3 block">
                WhatsApp hanya dikirim ke wasit baru atau yang sebelumnya gagal terkirim agar tidak terjadi pesan ganda.
              </span>
              <label className="mt-3 flex items-start gap-2 text-foreground">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  checked={resendMode === "all"}
                  onChange={(event) => setResendMode(event.target.checked ? "all" : "new_or_failed")}
                />
                <span>Kirim ulang WhatsApp ke semua wasit (termasuk yang sudah terkirim)</span>
              </label>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              disabled={finalizeMutation.isPending}
              onClick={() => finalizeMutation.mutate({
                eventId: eventId || "",
                resendMode,
                referees: (assignments ?? []).map((assignment) => ({
                  ...assignment,
                  referee_id: assignment.referee_id,
                })),
              })}
            >
              {finalizeMutation.isPending ? "Memproses..." : "Selesaikan & Kirim"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Template Dialogs */}
      <SaveTemplateDialog
        open={saveTemplateOpen}
        onOpenChange={setSaveTemplateOpen}
        selectedReferees={selectedRefereesInfo}
      />

      <ApplyTemplateDialog
        open={applyTemplateOpen}
        onOpenChange={setApplyTemplateOpen}
        eventId={eventId || ""}
        onApply={() => {}}
      />
    </div>
  );
}

function EligibilityWarnings({
  summary,
  loading,
}: {
  summary: RefereeEligibilitySnapshot | undefined;
  loading: boolean;
}) {
  if (loading) {
    return <p className="text-xs text-muted-foreground">Memeriksa lisensi dan tes tahunan...</p>;
  }
  if (!summary) return null;
  if (summary.warnings.length === 0) {
    return <span className="inline-flex rounded-md border border-green-700/30 bg-green-700/10 px-2 py-0.5 text-xs font-medium text-green-800">Lisensi & tes memenuhi syarat</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5" role="status" aria-label="Peringatan kelayakan wasit">
      {summary.warnings.map((warning) => (
        <span key={warning} className="inline-flex rounded-md border border-amber-600/30 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-900">
          <AlertTriangle className="mr-1 h-3 w-3" />{warning}
        </span>
      ))}
    </div>
  );
}

export const Route = createFileRoute("/events/$id/assign-referees")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Penugasan Wasit \u2014 AFP Sulsel" },
      { name: "description", content: "Penugasan Wasit \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Penugasan Wasit \u2014 AFP Sulsel" },
      { property: "og:description", content: "Penugasan Wasit \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireAdmin requireProfileComplete>
      <RefereeAssignment />
    </ProtectedRoute>
  ),
});
