import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { useState } from "react";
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
 import { BulkEventActionsDialog } from "@/components/events/BulkEventActionsDialog";
import { useToast } from "@/hooks/use-toast";
import {
  useEvents,
  useApproveEvent,
  useRejectEvent,
  useEventApprovals,
  useKabupatenBookedDates,
  type Event,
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
import {
  getAuthorizedApprovalEvents,
  getSelectableApprovalEvents,
  removeSucceededEventSelections,
  summarizeEventApprovalBatch,
} from "@/lib/eventApprovalBatch";
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";

function Approvals() {
  const { toast } = useToast();
  const { user, role, profile, kabupatenKotaId, isAdminProvinsi } = useAuth();
  
  const [activeTab, setActiveTab] = useState("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterKabKota, setFilterKabKota] = useState("all");
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [approvalNotes, setApprovalNotes] = useState("");
   const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set());
   const [bulkAction, setBulkAction] = useState<"approve" | "reject" | null>(null);
   const [showBulkDialog, setShowBulkDialog] = useState(false);

  // Apply regional filter for admin kab/kota
  const regionalFilter = isAdminProvinsi() ? undefined : kabupatenKotaId || undefined;
  
  const { data: pendingEvents, isLoading: pendingLoading } = useEvents({ 
    status: "DIAJUKAN",
    kabupatenKotaId: regionalFilter
  });
  const { data: approvedEvents, isLoading: approvedLoading } = useEvents({ 
    status: "DISETUJUI",
    kabupatenKotaId: regionalFilter
  });
  const { data: rejectedEvents, isLoading: rejectedLoading } = useEvents({ 
    status: "DITOLAK",
    kabupatenKotaId: regionalFilter
  });
  
  const { data: kabupatenKotaList } = useKabupatenKota();
  const approveEvent = useApproveEvent();
  const rejectEvent = useRejectEvent();
  const reissueRecommendation = useReissueEventRecommendation();
  const { data: applicantContact } = useEventApplicantContact(selectedEvent?.id);
  const { data: eventCategories } = useEventCategories(selectedEvent?.id ?? "");
  const { data: eventApprovals } = useEventApprovals(selectedEvent?.id ?? "");
  const { data: recommendationDocument } = useEventRecommendationDocument(selectedEvent?.id ?? "");
  const { data: bookedRanges = [] } = useKabupatenBookedDates(selectedEvent?.kabupaten_kota_id ?? null, selectedEvent?.id);

  const filteredPendingEvents = pendingEvents?.filter((event) => {
    const matchesSearch = event.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesKabKota = !isAdminProvinsi() || filterKabKota === "all" || event.kabupaten_kota?.id === filterKabKota;
    return matchesSearch && matchesKabKota;
  }) || [];
  const selectablePendingEvents = getSelectableApprovalEvents(
    filteredPendingEvents,
    role,
    profile?.kabupaten_kota_id,
  );

  const historyEvents = [...(approvedEvents || []), ...(rejectedEvents || [])].sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  const filteredHistoryEvents = historyEvents.filter((event) => {
    const matchesSearch = event.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesKabKota = !isAdminProvinsi() || filterKabKota === "all" || event.kabupaten_kota?.id === filterKabKota;
    return matchesSearch && matchesKabKota;
  });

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
     if (selectablePendingEvents.length > 0 && selectablePendingEvents.every((event) => selectedEventIds.has(event.id))) {
       setSelectedEventIds((previous) => {
         const next = new Set(previous);
         selectablePendingEvents.forEach((event) => next.delete(event.id));
         return next;
       });
     } else {
       setSelectedEventIds((previous) => new Set([...previous, ...selectablePendingEvents.map((event) => event.id)]));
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
       const selectedEvents = filteredPendingEvents.filter(e => selectedEventIds.has(e.id));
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
    if (selectedEvent && user && canRejectEvent(role, profile?.kabupaten_kota_id, selectedEvent) && rejectReason.trim()) {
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

  const pendingCount = filteredPendingEvents.length;
  const approvedCount = approvedEvents?.length || 0;
  const rejectedCount = rejectedEvents?.length || 0;
  const isLoading = pendingLoading || approvedLoading || rejectedLoading;

  return (
    <AppLayout title="Persetujuan Event">
      <div className="mobile-review-height flex min-h-0 flex-col lg:flex-row animate-fade-in">
        {/* Left Panel - Event List */}
        <div className={`min-h-0 w-full lg:w-[420px] xl:w-[480px] shrink-0 border-r border-border flex-col bg-muted/30 ${selectedEvent ? "hidden lg:flex" : "flex"}`}>
          {/* Summary Cards */}
          <div className="p-4 border-b border-border bg-background">
            <div className="grid grid-cols-3 gap-3">
              <Card className="bg-warning/10 border-warning/20">
                <CardContent className="p-3 text-center">
                  <Clock className="h-5 w-5 mx-auto mb-1 text-warning" />
                  <p className="text-2xl font-bold text-warning">{pendingCount}</p>
                  <p className="text-xs text-muted-foreground">Menunggu</p>
                </CardContent>
              </Card>
              <Card className="bg-success/10 border-success/20">
                <CardContent className="p-3 text-center">
                  <CheckCircle className="h-5 w-5 mx-auto mb-1 text-success" />
                  <p className="text-2xl font-bold text-success">{approvedCount}</p>
                  <p className="text-xs text-muted-foreground">Disetujui</p>
                </CardContent>
              </Card>
              <Card className="bg-destructive/10 border-destructive/20">
                <CardContent className="p-3 text-center">
                  <XCircle className="h-5 w-5 mx-auto mb-1 text-destructive" />
                  <p className="text-2xl font-bold text-destructive">{rejectedCount}</p>
                  <p className="text-xs text-muted-foreground">Ditolak</p>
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
                   checked={selectablePendingEvents.length > 0 && selectablePendingEvents.every((event) => selectedEventIds.has(event.id))}
                   onCheckedChange={handleToggleAll}
                   className="mt-0"
                 />
                 <span className="text-sm text-muted-foreground flex-1">
                   {selectedEventIds.size > 0 
                     ? `${selectedEventIds.size} event dipilih`
                     : "Pilih semua"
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
                  placeholder="Cari event..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <Select value={filterKabKota} onValueChange={setFilterKabKota}>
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
          </div>

          {/* Tabs */}
          <div className="px-4 pt-3 bg-background">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="w-full grid grid-cols-2">
                <TabsTrigger value="pending" className="relative">
                  Menunggu
                  {pendingCount > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.5 text-xs bg-warning text-warning-foreground rounded-full">
                      {pendingCount}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="history">Riwayat</TabsTrigger>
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
                      <p className="font-medium">Tidak ada event menunggu</p>
                      <p className="text-sm">Semua pengajuan sudah diproses</p>
                    </div>
                  ) : (
                    <ResponsiveDataTable
                      ariaLabel="Antrean persetujuan event"
                      rows={filteredPendingEvents}
                      getRowId={(event) => event.id}
                      emptyMessage="Tidak ada event menunggu persetujuan."
                      selectedIds={selectedEventIds}
                      onToggleRow={handleToggleEvent}
                      onToggleAll={(rowIds) => {
                        const allowedIds = rowIds.filter((rowId) => {
                          const event = filteredPendingEvents.find((item) => item.id === rowId);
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
                              <p className="mt-1 text-xs text-muted-foreground">{event.creator?.full_name || "Pengaju tidak tersedia"}</p>
                            </div>
                          ),
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingEvents)[number]>,
                        {
                          key: "region",
                          label: "Wilayah",
                          render: (event) => <span>{event.kabupaten_kota?.name || "-"}</span>,
                        } satisfies ResponsiveDataTableColumn<(typeof filteredPendingEvents)[number]>,
                        {
                          key: "date",
                          label: "Tanggal",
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
                    />
                  )}
                </>
              ) : (
                <>
                  {filteredHistoryEvents.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
                      <p className="font-medium">Tidak ada riwayat</p>
                    </div>
                  ) : (
                    filteredHistoryEvents.map((event) => (
                      <Card
                        key={event.id}
                        className="cursor-pointer transition-colors hover:border-primary/50"
                        onClick={() => setSelectedEvent(event)}
                      >
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex-1 min-w-0">
                              <h3 className="font-semibold text-sm truncate">{event.name}</h3>
                              <p className="text-xs text-muted-foreground">
                                {event.creator?.full_name || "Unknown"}
                              </p>
                            </div>
                            <StatusBadge status={event.status === "DISETUJUI" ? "success" : "error"}>
                              {event.status === "DISETUJUI" ? "Disetujui" : "Ditolak"}
                            </StatusBadge>
                          </div>
                          <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {event.kabupaten_kota?.name || "-"}
                            </span>
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {format(new Date(event.start_date ?? event.date), "d MMM yyyy", { locale: localeId })}
                            </span>
                          </div>
                        </CardContent>
                      </Card>
                    ))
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
              disabled={rejectEvent.isPending || rejectReason.trim().length < 5}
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
  ssr: false,
  head: () => ({
    meta: [
      { title: "Persetujuan Event \u2014 AFP Sulsel" },
      { name: "description", content: "Persetujuan Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Persetujuan Event \u2014 AFP Sulsel" },
      { property: "og:description", content: "Persetujuan Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota"]} requireProfileComplete>
      <Approvals />
    </ProtectedRoute>
  ),
});
