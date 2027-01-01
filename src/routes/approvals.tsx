import { createFileRoute } from "@tanstack/react-router";
import { createContentRouteHead } from "@/lib/route-metadata";
import { useDeferredValue, useEffect, useState } from "react";
 import { ArrowLeft, Search, Calendar, MapPin, CheckCircle, XCircle, Clock, Users, FileText, ChevronRight, Loader2, CheckSquare, Square } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
 import { Checkbox } from "@/components/ui/checkbox";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";
import { Link, Navigate, useSearchParams } from "@/lib/navigation";
 import { BulkEventActionsDialog } from "@/components/events/BulkEventActionsDialog";
import { useToast } from "@/hooks/use-toast";
import {
  usePagedEvents,
  usePendingEventsCount,
  getEventStatusDisplay,
  useApproveEvent,
  useRejectEvent,
  useEventApprovals,
  useKabupatenBookedDates,
  type Event,
  type EventStatus,
} from "@/hooks/useEvents";
import {
  useEventRecommendationDocument,
  useReissueEventRecommendation,
} from "@/hooks/useEventApprovalActions";
import { useEventApplicantContact } from "@/hooks/useEventApplicantContact";
import { useEventCategories } from "@/hooks/useEventCategories";
import { EventApprovalDossier } from "@/components/events/EventApprovalDossier";
import { useKabupatenKota } from "@/hooks/useUsers";
import { useAuth } from "@/contexts/AuthContext";
import { canAddRegionalAdvisory, canApproveEvent, canRejectEvent } from "@/lib/eventPermissions";
import { isEventRejectionReasonValid } from "@/lib/eventApprovalValidation";
import {
  getAuthorizedApprovalEvents,
  getSelectableApprovalEvents,
  removeSucceededEventSelections,
  summarizeEventApprovalBatch,
} from "@/lib/eventApprovalBatch";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";

const APPROVAL_PAGE_SIZE = 25;

export function EventApprovalWorkspace() {
  const { toast } = useToast();
  const { user, role, profile, kabupatenKotaId, isAdminProvinsi } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  
  const [activeTab, setActiveTab] = useState<"pending" | "all">(() => searchParams.get("queue") === "all" ? "all" : "pending");
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") ?? "");
  const [filterKabKota, setFilterKabKota] = useState(() => searchParams.get("kabupatenKotaId") ?? "all");
  const [filterStatus, setFilterStatus] = useState<"all" | EventStatus>(() => {
    const status = searchParams.get("status");
    return status && ["DIAJUKAN", "DISETUJUI", "DITOLAK", "SELESAI"].includes(status)
      ? status as EventStatus
      : "all";
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [approvalNotes, setApprovalNotes] = useState("");
   const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set());
   const [bulkAction, setBulkAction] = useState<"approve" | "reject" | null>(null);
   const [showBulkDialog, setShowBulkDialog] = useState(false);
  const deferredSearchQuery = useDeferredValue(searchQuery.trim());
  const updateSearchParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const regionalFilter = isAdminProvinsi()
    ? filterKabKota === "all" ? null : filterKabKota
    : kabupatenKotaId;
  const requestedStatus: EventStatus | undefined = activeTab === "pending"
    ? "DIAJUKAN"
    : filterStatus === "all" ? undefined : filterStatus;
  const { data: eventPage, isLoading, isError } = usePagedEvents({
    page: currentPage,
    pageSize: APPROVAL_PAGE_SIZE,
    status: requestedStatus,
    kabupatenKotaId: regionalFilter,
    search: deferredSearchQuery,
    sort: activeTab === "pending" ? "submission_oldest" : "submission_newest",
  });
  const eventRows = eventPage?.events ?? [];
  const totalCount = eventPage?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / APPROVAL_PAGE_SIZE));
  const activePage = Math.min(currentPage, pageCount);
  const { data: pendingCount = 0, isLoading: pendingCountLoading } = usePendingEventsCount(regionalFilter ?? undefined);
  const selectablePageEvents = activeTab === "pending"
    ? getSelectableApprovalEvents(eventRows, role, profile?.kabupaten_kota_id)
    : [];
  const filteredPendingEvents = activeTab === "pending" ? eventRows : [];
  const filteredHistoryEvents = activeTab === "all" ? eventRows : [];

  useEffect(() => {
    if (!isLoading && currentPage > pageCount) setCurrentPage(pageCount);
  }, [currentPage, isLoading, pageCount]);

  useEffect(() => {
    setActiveTab(searchParams.get("queue") === "all" ? "all" : "pending");
    setSearchQuery(searchParams.get("q") ?? "");
    setFilterKabKota(searchParams.get("kabupatenKotaId") ?? "all");
    const status = searchParams.get("status");
    setFilterStatus(status && ["DIAJUKAN", "DISETUJUI", "DITOLAK", "SELESAI"].includes(status)
      ? status as EventStatus
      : "all");
    setCurrentPage(1);
    setSelectedEventIds(new Set());
  }, [searchParams]);
  
  const { data: kabupatenKotaList } = useKabupatenKota();
  const approveEvent = useApproveEvent();
  const rejectEvent = useRejectEvent();
  const reissueRecommendation = useReissueEventRecommendation();
  const { data: applicantContact } = useEventApplicantContact(selectedEvent?.id);
  const { data: eventCategories } = useEventCategories(selectedEvent?.id ?? "");
  const { data: eventApprovals } = useEventApprovals(selectedEvent?.id ?? "");
  const { data: recommendationDocument } = useEventRecommendationDocument(selectedEvent?.id ?? "");
  const { data: bookedRanges = [] } = useKabupatenBookedDates(selectedEvent?.kabupaten_kota_id ?? null, selectedEvent?.id);

   const handleToggleEvent = (eventId: string) => {
     setSelectedEventIds(prev => {
       const newSet = new Set(prev);
       if (newSet.has(eventId)) {
         newSet.delete(eventId);
       } else {
         newSet.add(eventId);
       }
       return newSet;
     });
   };

   const handleToggleAll = () => {
     if (selectablePageEvents.length > 0 && selectablePageEvents.every((event) => selectedEventIds.has(event.id))) {
       setSelectedEventIds((previous) => {
         const next = new Set(previous);
         selectablePageEvents.forEach((event) => next.delete(event.id));
         return next;
       });
     } else {
       setSelectedEventIds((previous) => new Set([...previous, ...selectablePageEvents.map((event) => event.id)]));
     }
   };

   const handleBulkAction = (action: "approve" | "reject") => {
     if (selectedEventIds.size === 0) {
       toast({
         title: "Tidak ada event dipilih",
         description: "Pilih minimal satu event untuk melakukan aksi massal",
         variant: "destructive",
       });
       return;
     }
     setBulkAction(action);
     setShowBulkDialog(true);
   };

   const handleBulkConfirm = async (notes?: string) => {
     if (!user || !bulkAction) return;

     try {
      const selectedEvents = eventRows.filter((event) => selectedEventIds.has(event.id));
       const authorizedEvents = getAuthorizedApprovalEvents(
         selectedEvents,
         bulkAction,
         role,
         profile?.kabupaten_kota_id,
       );
       const excludedCount = selectedEvents.length - authorizedEvents.length;

       if (authorizedEvents.length === 0) {
         if (excludedCount > 0) {
           toast({
             title: "Tidak ada event dalam kewenangan",
             description: `${excludedCount} event tidak dapat diproses oleh role atau wilayah Anda.`,
             variant: "warning",
           });
         }
         setShowBulkDialog(false);
         setBulkAction(null);
         return;
       }
       const results = await Promise.allSettled(
         authorizedEvents.map((event) => bulkAction === "approve"
           ? approveEvent.mutateAsync({ eventId: event.id, notes: notes || "", userId: user.id })
           : rejectEvent.mutateAsync({ eventId: event.id, notes: notes || "Ditolak secara massal", userId: user.id })),
       );
       const { succeededIds, failedItems } = summarizeEventApprovalBatch(authorizedEvents, results);
       setSelectedEventIds((previous) => removeSucceededEventSelections(previous, succeededIds));

       if (failedItems.length === 0 && excludedCount === 0) {
         toast({
           title: bulkAction === "approve" ? "Event Disetujui" : "Event Ditolak",
           description: `${succeededIds.length} event berhasil diproses.`,
         });
       } else if (succeededIds.length > 0) {
         const failureDetails = failedItems.slice(0, 3).map((item) => `${item.name}: ${item.reason}`).join("; ");
         const additionalFailures = failedItems.length > 3 ? `; dan ${failedItems.length - 3} kegagalan lainnya` : "";
         const excludedDetails = excludedCount > 0 ? ` ${excludedCount} event di luar kewenangan tidak diproses.` : "";
         toast({
           title: "Sebagian Berhasil Diproses",
           description: `${succeededIds.length} berhasil, ${failedItems.length} gagal.${excludedDetails}${failureDetails ? ` ${failureDetails}${additionalFailures}.` : ""} Event gagal tetap dipilih.`,
           variant: "warning",
         });
       } else {
         toast({
           title: "Gagal Memproses Event",
           description: failedItems.length > 0
             ? `Seluruh ${failedItems.length} event gagal diproses. ${failedItems[0].name}: ${failedItems[0].reason}`
             : `${excludedCount} event tidak dapat diproses karena berada di luar kewenangan Anda.`,
           variant: "destructive",
         });
       }

       setShowBulkDialog(false);
       setBulkAction(null);
     } catch (error) {
       toast({
         title: "Gagal",
         description: `Gagal memproses event: ${error}`,
         variant: "destructive",
       });
     }
   };

  const handleApprove = async () => {
    if (selectedEvent && user && canApproveEvent(role, profile?.kabupaten_kota_id, selectedEvent)) {
      try {
        await approveEvent.mutateAsync({ 
          eventId: selectedEvent.id, 
          notes: approvalNotes, 
          userId: user.id 
        });
        toast({
          title: "Event Disetujui",
          description: `"${selectedEvent.name}" telah berhasil disetujui.`,
        });
        setShowApproveDialog(false);
        setApprovalNotes("");
        setSelectedEvent(null);
      } catch (error) {
        toast({
          title: "Gagal Menyetujui",
          description: "Terjadi kesalahan saat menyetujui event.",
          variant: "destructive",
        });
      }
    }
  };

  const handleReject = async () => {
    if (selectedEvent && user && canRejectEvent(role, profile?.kabupaten_kota_id, selectedEvent) && isEventRejectionReasonValid(rejectReason)) {
      try {
        await rejectEvent.mutateAsync({ 
          eventId: selectedEvent.id, 
          notes: rejectReason, 
          userId: user.id 
        });
        toast({
          title: "Event Ditolak",
          description: `"${selectedEvent.name}" telah ditolak.`,
          variant: "destructive",
        });
        setShowRejectDialog(false);
        setRejectReason("");
        setSelectedEvent(null);
      } catch (error) {
        toast({
          title: "Gagal Menolak",
          description: "Terjadi kesalahan saat menolak event.",
          variant: "destructive",
        });
      }
    }
  };

  const handleReissueRecommendation = async () => {
    if (!selectedEvent || !user || role !== "admin_provinsi") return;
    await reissueRecommendation.mutateAsync({ eventId: selectedEvent.id, userId: user.id });
  };

  return (
    <AppLayout title="Event">
      <div className="mobile-review-height flex min-h-0 flex-col lg:flex-row animate-fade-in">
        {/* Left Panel - Event List */}
        <div className={`min-h-0 w-full lg:w-[420px] xl:w-[480px] shrink-0 border-r border-border flex-col bg-muted/30 ${selectedEvent ? "hidden lg:flex" : "flex"}`}>
          {/* Summary Cards */}
          <div className="p-4 border-b border-border bg-background">
            <div className="mb-3 flex justify-end gap-2">
              <Button size="sm" variant="outline" asChild><Link to="/events">Daftar Event</Link></Button>
              <Button size="sm" asChild><Link to="/events/submit">Ajukan Event</Link></Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Card className="bg-warning/10 border-warning/20">
                <CardContent className="p-3 text-center">
                  <Clock className="h-5 w-5 mx-auto mb-1 text-warning" />
                  <p className="text-2xl font-bold text-warning">{pendingCountLoading ? "…" : pendingCount}</p>
                  <p className="text-xs text-muted-foreground">Menunggu</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-3 text-center">
                  <FileText className="h-5 w-5 mx-auto mb-1 text-muted-foreground" />
                  <p className="text-2xl font-bold">{totalCount}</p>
                  <p className="text-xs text-muted-foreground">Hasil pada tampilan</p>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="p-4 space-y-3 border-b border-border bg-background">
             {/* Bulk Actions Bar - Only show when there are pending events */}
             {activeTab === "pending" && filteredPendingEvents.length > 0 && (
               <div className="flex flex-wrap items-center gap-2 p-3 bg-muted/50 rounded-lg border border-border">
                 <Checkbox
                   checked={selectablePageEvents.length > 0 && selectablePageEvents.every((event) => selectedEventIds.has(event.id))}
                   onCheckedChange={handleToggleAll}
                   className="mt-0 md:hidden"
                   aria-label="Pilih semua pengajuan di halaman ini"
                 />
                 <span className="text-sm text-muted-foreground flex-1">
                   {selectedEventIds.size > 0 
                     ? `${selectedEventIds.size} event dipilih`
                     : `Pilih halaman ini (${selectablePageEvents.length})`
                   }
                 </span>
                 {selectedEventIds.size > 0 && (
                   <div className="flex gap-2">
                     <Button
                       size="sm"
                       variant="outline"
                       onClick={() => handleBulkAction("approve")}
                       className="h-8"
                     >
                       <CheckCircle className="h-3 w-3 mr-1" />
                       Setujui
                     </Button>
                     <Button
                       size="sm"
                       variant="outline"
                       onClick={() => handleBulkAction("reject")}
                       className="h-8 text-destructive hover:text-destructive"
                     >
                       <XCircle className="h-3 w-3 mr-1" />
                       Tolak
                     </Button>
                   </div>
                 )}
               </div>
             )}

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Cari event, pengaju, organisasi..."
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setCurrentPage(1);
                    setSelectedEventIds(new Set());
                    updateSearchParam("q", event.target.value || null);
                  }}
                  className="pl-9"
                />
              </div>
            </div>
            {isAdminProvinsi() && (
              <Select value={filterKabKota} onValueChange={(value) => {
                setFilterKabKota(value);
                setCurrentPage(1);
                setSelectedEventIds(new Set());
                  updateSearchParam("kabupatenKotaId", value === "all" ? null : value);
              }}>
                <SelectTrigger>
                  <MapPin className="h-4 w-4 mr-2 text-muted-foreground" />
                  <SelectValue placeholder="Filter Kab/Kota" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Kab/Kota</SelectItem>
                  {kabupatenKotaList?.map((kk) => (
                    <SelectItem key={kk.id} value={kk.id}>{kk.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {activeTab === "all" && (
              <Select value={filterStatus} onValueChange={(value) => {
                setFilterStatus(value as typeof filterStatus);
                setCurrentPage(1);
                setSelectedEventIds(new Set());
                updateSearchParam("status", value === "all" ? null : value);
              }}>
                <SelectTrigger aria-label="Filter status event">
                  <SelectValue placeholder="Semua status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua status</SelectItem>
                  <SelectItem value="DIAJUKAN">Diajukan</SelectItem>
                  <SelectItem value="DISETUJUI">Disetujui</SelectItem>
                  <SelectItem value="DITOLAK">Ditolak</SelectItem>
                  <SelectItem value="SELESAI">Selesai</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Tabs */}
          <div className="px-4 pt-3 bg-background">
            <Tabs value={activeTab} onValueChange={(value) => {
              setActiveTab(value as typeof activeTab);
              setCurrentPage(1);
              setSelectedEventIds(new Set());
              updateSearchParam("queue", value === "all" ? "all" : null);
            }}>
              <TabsList className="w-full grid grid-cols-2">
                <TabsTrigger value="pending" className="relative">
                  Menunggu
                  {pendingCount > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.5 text-xs bg-warning text-warning-foreground rounded-full">
                      {pendingCount}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="all">Semua Event</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Event List */}
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-4 space-y-2">
              {isLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : activeTab === "pending" ? (
                <>
                  {filteredPendingEvents.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <Clock className="h-12 w-12 mx-auto mb-3 opacity-30" />
                      <p className="font-medium">{pendingCount > 0 ? "Tidak ada hasil pengajuan" : "Tidak ada event menunggu"}</p>
                      <p className="text-sm">{pendingCount > 0 ? "Ubah kata kunci pencarian untuk melihat pengajuan lain" : "Semua pengajuan sudah diproses"}</p>
                    </div>
                  ) : (
                    <ResponsiveDataTable
                      ariaLabel="Antrean persetujuan event"
                      rows={eventRows}
                      getRowId={(event) => event.id}
                      emptyMessage="Tidak ada event menunggu persetujuan."
                      selectedIds={selectedEventIds}
                      onToggleRow={handleToggleEvent}
                      onToggleAll={(rowIds) => {
                        const allowedIds = rowIds.filter((rowId) => {
                          const event = eventRows.find((item) => item.id === rowId);
                          return event ? canApproveEvent(role, profile?.kabupaten_kota_id, event) : false;
                        });
                        const allAllowedSelected = allowedIds.length > 0 && allowedIds.every((rowId) => selectedEventIds.has(rowId));
                        allowedIds.forEach((rowId) => {
                          if (allAllowedSelected ? selectedEventIds.has(rowId) : !selectedEventIds.has(rowId)) {
                            handleToggleEvent(rowId);
                          }
                        });
                      }}
                      columns={[
                        {
                          key: "event",
                          label: "Event",
                          className: "min-w-52",
                          render: (event) => (
                            <div>
                              <p className="font-semibold">{event.name}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{event.applicant_name || event.creator?.full_name || "Pengaju tidak tersedia"}</p>
                              {event.applicant_organization && <p className="text-xs text-muted-foreground">{event.applicant_organization}</p>}
                            </div>
                          ),
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingEvents)[number]>,
                        {
                          key: "region",
                          label: "Wilayah",
                          render: (event) => <span>{event.kabupaten_kota?.name || "-"}</span>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingEvents)[number]>,
                        {
                          key: "submitted",
                          label: "Diajukan",
                          render: (event) => <span>{format(new Date(event.created_at), "d MMM yyyy, HH:mm", { locale: localeId })}</span>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingEvents)[number]>,
                        {
                          key: "date",
                          label: "Mulai",
                          render: (event) => <span>{format(new Date(event.start_date ?? event.date), "d MMM yyyy", { locale: localeId })}</span>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingEvents)[number]>,
                        {
                          key: "status",
                          label: "Status",
                          render: () => <StatusBadge status="warning">Menunggu Review</StatusBadge>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingEvents)[number]>,
                      ]}
                      renderMobileCard={(event) => (
                        <Card className={selectedEventIds.has(event.id) ? "ring-2 ring-primary" : "shadow-none"}>
                          <CardContent className="p-4">
                            <div className="flex items-start gap-3">
                              <Checkbox checked={selectedEventIds.has(event.id)} onCheckedChange={() => handleToggleEvent(event.id)} disabled={!canApproveEvent(role, profile?.kabupaten_kota_id, event)} />
                              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelectedEvent(event)}>
                                <p className="font-semibold">{event.name}</p>
                                <p className="mt-1 text-xs text-muted-foreground">{event.kabupaten_kota?.name || "-"} - {format(new Date(event.start_date ?? event.date), "d MMM yyyy", { locale: localeId })}</p>
                              </button>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              <Button size="sm" variant="outline" onClick={() => setSelectedEvent(event)}>Detail</Button>
                              <Button size="sm" onClick={() => { setSelectedEvent(event); setShowApproveDialog(true); }} disabled={!canApproveEvent(role, profile?.kabupaten_kota_id, event)}>Setujui</Button>
                              <Button size="sm" variant="destructive" className="col-span-2" onClick={() => { setSelectedEvent(event); setShowRejectDialog(true); }} disabled={!canApproveEvent(role, profile?.kabupaten_kota_id, event)}>Tolak</Button>
                            </div>
                          </CardContent>
                        </Card>
                      )}
                      rowActions={(event) => (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setSelectedEvent(event)}>Detail</Button>
                          <Button size="sm" onClick={() => { setSelectedEvent(event); setShowApproveDialog(true); }} disabled={!canApproveEvent(role, profile?.kabupaten_kota_id, event)}>Setujui</Button>
                          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setSelectedEvent(event); setShowRejectDialog(true); }} disabled={!canApproveEvent(role, profile?.kabupaten_kota_id, event)}>Tolak</Button>
                        </>
                      )}
                      page={activePage}
                      pageSize={APPROVAL_PAGE_SIZE}
                      total={totalCount}
                      onPageChange={(page) => {
                        setCurrentPage(page);
                        setSelectedEventIds(new Set());
                      }}
                    />
                  )}
                </>
              ) : (
                <>
                  {filteredHistoryEvents.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
                      <p className="font-medium">Tidak ada event yang cocok dengan filter.</p>
                    </div>
                  ) : (
                    <ResponsiveDataTable
                      ariaLabel="Semua event"
                      rows={eventRows}
                      getRowId={(event) => event.id}
                      emptyMessage="Tidak ada event yang cocok dengan filter."
                      columns={[
                        {
                          key: "event",
                          label: "Event / Pengaju",
                          className: "min-w-56",
                          render: (event) => (
                            <div>
                              <p className="font-semibold">{event.name}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{event.applicant_name || event.creator?.full_name || "Pengaju tidak tersedia"}</p>
                            </div>
                          ),
                        },
                        {
                          key: "region",
                          label: "Wilayah",
                          render: (event) => <span>{event.kabupaten_kota?.name || "-"}</span>,
                        },
                        {
                          key: "date",
                          label: "Tanggal Event",
                          render: (event) => <span>{format(new Date(event.start_date ?? event.date), "d MMM yyyy", { locale: localeId })}</span>,
                        },
                        {
                          key: "status",
                          label: "Status",
                          render: (event) => (
                            <StatusBadge status={getEventStatusDisplay(event.status).variant}>
                              {getEventStatusDisplay(event.status).label}
                            </StatusBadge>
                          ),
                        },
                      ]}
                      renderMobileCard={(event) => (
                        <Card className="shadow-none">
                          <CardContent className="flex items-start justify-between gap-3 p-4">
                            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelectedEvent(event)}>
                              <p className="font-semibold">{event.name}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{event.applicant_name || event.creator?.full_name || "Pengaju tidak tersedia"}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{event.kabupaten_kota?.name || "-"} · {format(new Date(event.start_date ?? event.date), "d MMM yyyy", { locale: localeId })}</p>
                            </button>
                            <StatusBadge status={getEventStatusDisplay(event.status).variant}>
                              {getEventStatusDisplay(event.status).label}
                            </StatusBadge>
                          </CardContent>
                        </Card>
                      )}
                      rowActions={(event) => (
                        <Button size="sm" variant="outline" onClick={() => setSelectedEvent(event)}>Detail</Button>
                      )}
                      page={activePage}
                      pageSize={APPROVAL_PAGE_SIZE}
                      total={totalCount}
                      onPageChange={(page) => setCurrentPage(page)}
                    />
                  )}
                </>
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Right Panel - Event Detail */}
        <div className={`min-h-0 min-w-0 flex-1 flex-col bg-background ${selectedEvent ? "flex" : "hidden lg:flex"}`}>
          {selectedEvent && <div className="shrink-0 border-b p-2 lg:hidden"><Button variant="ghost" className="min-h-11" onClick={() => setSelectedEvent(null)}><ArrowLeft className="mr-2 h-4 w-4" />Kembali ke Daftar</Button></div>}
          {selectedEvent ? (
            (() => {
              const canApproveSelected = canApproveEvent(role, profile?.kabupaten_kota_id, selectedEvent);
              const canRejectSelected = canRejectEvent(role, profile?.kabupaten_kota_id, selectedEvent);
              const canAddAdvisory = canAddRegionalAdvisory(role, profile?.kabupaten_kota_id, selectedEvent);
              const authorityWarning = role === "admin_kab_kota"
                && selectedEvent.tournament_scope !== "LOKAL_KABUPATEN"
                ? "Turnamen berskala Lintas Wilayah/Provinsi wajib ditinjau dan disetujui langsung oleh Admin Provinsi (AFP Sulsel)."
                : null;

              return <EventApprovalDossier
                event={selectedEvent}
                contact={applicantContact ?? null}
                categories={eventCategories}
                approvals={eventApprovals}
                bookedRanges={bookedRanges}
                kabupatenKotaList={kabupatenKotaList}
                onApproveClick={() => setShowApproveDialog(true)}
                onRejectClick={() => setShowRejectDialog(true)}
                isApproving={approveEvent.isPending}
                isRejecting={rejectEvent.isPending}
                canApprove={canApproveSelected}
                canReject={canRejectSelected}
                role={role}
                authorityWarning={authorityWarning}
                recommendationDocument={recommendationDocument ?? null}
                onReissueClick={handleReissueRecommendation}
                isReissuing={reissueRecommendation.isPending}
                canAddRegionalAdvisory={canAddAdvisory}
                canManageOrganizer={isAdminProvinsi()}
              />;
            })()
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <FileText className="h-16 w-16 mx-auto mb-4 opacity-30" />
                <p className="font-medium">Pilih event untuk melihat detail</p>
                <p className="text-sm">Klik salah satu event di daftar sebelah kiri</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Approve Dialog */}
      <Dialog open={showApproveDialog} onOpenChange={setShowApproveDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Setujui Event</DialogTitle>
            <DialogDescription>
              Apakah Anda yakin ingin menyetujui event "{selectedEvent?.name}"?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {selectedEvent && (
              <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                <p><span className="text-muted-foreground">PIC:</span> {selectedEvent.applicant_name || "-"}</p>
                <p><span className="text-muted-foreground">WhatsApp:</span> {applicantContact?.applicant_phone || "-"}</p>
                <p className="mt-2 text-muted-foreground">Nomor surat rekomendasi resmi akan diterbitkan otomatis setelah persetujuan.</p>
              </div>
            )}
            <div>
              <Label>Catatan / Disposisi Persetujuan (Opsional)</Label>
              <Textarea
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                placeholder="Tambahkan catatan untuk persetujuan ini..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowApproveDialog(false)}>
              Batal
            </Button>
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
              Berikan alasan penolakan untuk event "{selectedEvent?.name}".
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {[
                "Jadwal bentrok dengan agenda resmi asosiasi di wilayah ini.",
                "Dokumen proposal atau perizinan belum lengkap.",
                "Cakupan peserta tidak memenuhi regulasi kompetisi.",
              ].map((template) => (
                <Button key={template} type="button" size="sm" variant="outline" onClick={() => setRejectReason(template)}>
                  {template}
                </Button>
              ))}
            </div>
            <div>
              <Label>Alasan Penolakan *</Label>
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Jelaskan alasan penolakan event ini..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRejectDialog(false)}>
              Batal
            </Button>
            <Button 
              variant="destructive" 
              onClick={handleReject} 
              disabled={rejectEvent.isPending || !isEventRejectionReasonValid(rejectReason)}
            >
              {rejectEvent.isPending ? "Menolak..." : "Tolak Event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

       {/* Bulk Actions Dialog */}
       <BulkEventActionsDialog
         open={showBulkDialog}
         onOpenChange={setShowBulkDialog}
         action={bulkAction}
         eventCount={selectedEventIds.size}
         onConfirm={handleBulkConfirm}
         isLoading={approveEvent.isPending || rejectEvent.isPending}
       />
    </AppLayout>
  );
}

export const Route = createFileRoute("/approvals")({
  head: () => createContentRouteHead("Persetujuan Event - AFP Sulsel", "Tinjau pengajuan event dan kelengkapan persetujuan."),
  ssr: false,
  component: () => <Navigate to="/events?view=review" replace />,
});
