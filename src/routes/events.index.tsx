import { createFileRoute } from "@tanstack/react-router";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { lazy, Suspense, useDeferredValue, useState, useMemo, useEffect } from "react";
import { Plus, Search, Filter, Calendar, MapPin, ChevronRight, CalendarDays, RefreshCw, FileCheck } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "@/lib/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { usePagedEvents, usePendingEventsCount, getEventStatusDisplay, EventStatus } from "@/hooks/useEvents";
import { EventFilterSheet, EventFilters } from "@/components/events/EventFilterSheet";
import { EventListSkeleton } from "@/components/events/EventCardSkeleton";
import { EventEmptyState } from "@/components/events/EventEmptyState";
import { useAutoCompleteEvents, useManualAutoComplete } from "@/hooks/useAutoCompleteEvents";
import { useAuth } from "@/contexts/AuthContext";
import { formatEventDateRange } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import { useOrganizationCompetitions } from "@/hooks/useOrganizationCompetitions";
import { BannerCarousel } from "@/components/banners/BannerCarousel";

const EventApprovalWorkspace = lazy(() =>
  import("./approvals").then((module) => ({ default: module.EventApprovalWorkspace })),
);

const statusTabs = [
  { value: "all", label: "Semua" },
  { value: "DIAJUKAN", label: "Diajukan" },
  { value: "DISETUJUI", label: "Disetujui" },
  { value: "DITOLAK", label: "Ditolak" },
  { value: "SELESAI", label: "Selesai" },
];

function ParticipantCompetitions() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const summary = useMyOrganizationSummary();
  const entityType = summary.data?.entity_type;
  const entityId = summary.data?.entity_id;
  const competitions = useOrganizationCompetitions({
    userId: user?.id,
    entityType,
    entityId,
    regionId: summary.data?.kabupaten_kota_id,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery.trim());
  const visibleCompetitions = useMemo(() =>
    (competitions.data ?? []).filter((competition) =>
      competition.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
    ), [competitions.data, searchQuery]);

  return (
    <AppLayout title="Turnamen Futsal">
      <div className="mx-auto max-w-5xl space-y-4 p-4 pb-10 sm:p-6">
        <div>
          <h1 className="text-xl font-semibold">Kompetisi Terbuka</h1>
          <p className="text-sm text-muted-foreground">Turnamen yang belum diikuti dan diselenggarakan oleh penyelenggara lain.</p>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Cari turnamen atau liga" />
        </div>
        <ResponsiveDataTable
          ariaLabel="Daftar kompetisi terbuka"
          rows={visibleCompetitions}
          getRowId={(competition) => competition.id}
          isLoading={competitions.isLoading}
          isError={competitions.isError}
          errorMessage="Daftar kompetisi tidak dapat dimuat."
          emptyMessage={searchQuery ? "Tidak ada kompetisi yang cocok dengan pencarian." : "Belum ada kompetisi terbuka."}
          columns={[
            { key: "name", label: "Turnamen", className: "min-w-64", render: (competition) => <div><p className="font-semibold">{competition.name}</p><p className="mt-1 text-xs text-muted-foreground">{competition.location ?? "Venue belum ditentukan"}</p></div> } satisfies ResponsiveDataTableColumn<(typeof visibleCompetitions)[number]>,
            { key: "date", label: "Tanggal", render: (competition) => <span>{formatEventDateRange({ start_date: competition.start_date, end_date: competition.end_date, date: competition.date })}</span> } satisfies ResponsiveDataTableColumn<(typeof visibleCompetitions)[number]>,
            { key: "region", label: "Wilayah", render: (competition) => <span>{competition.kabupaten_kota_name ?? "Wilayah belum ditentukan"}</span> } satisfies ResponsiveDataTableColumn<(typeof visibleCompetitions)[number]>,
            { key: "eligibility", label: "Kelayakan", render: (competition) => <Badge variant={competition.region_eligibility === "ELIGIBLE" ? "default" : "secondary"}>{competition.region_eligibility === "ELIGIBLE" ? "Dapat Mendaftar" : "Tidak Memenuhi Wilayah"}</Badge> } satisfies ResponsiveDataTableColumn<(typeof visibleCompetitions)[number]>,
          ]}
          renderMobileCard={(competition) => (
            <Card className="shadow-none"><CardContent className="p-4"><p className="font-semibold">{competition.name}</p><p className="mt-1 text-sm text-muted-foreground">{formatEventDateRange({ start_date: competition.start_date, end_date: competition.end_date, date: competition.date })}</p><p className="mt-1 text-sm text-muted-foreground">{competition.location ?? "Venue belum ditentukan"} - {competition.kabupaten_kota_name ?? "Wilayah belum ditentukan"}</p>{competition.region_eligibility === "NOT_ELIGIBLE" && <p className="mt-2 text-sm text-destructive">{competition.region_eligibility_reason}</p>}<Button className="mt-3 w-full" disabled={!summary.data?.is_verified || competition.region_eligibility !== "ELIGIBLE"} onClick={() => navigate(`/events/${competition.id}/register-team`)}>Daftarkan Tim</Button></CardContent></Card>
          )}
          rowActions={(competition) => <Button size="sm" disabled={!summary.data?.is_verified || competition.region_eligibility !== "ELIGIBLE"} onClick={() => navigate(`/events/${competition.id}/register-team`)}>Daftarkan Tim</Button>}
        />
      </div>
    </AppLayout>
  );
}

function ParticipantOrAdminEvents() {
  const { role } = useAuth();
  const [searchParams] = useSearchParams();
  const isAssociationAdmin = role === "admin_provinsi" || role === "admin_kab_kota";
  if (isAssociationAdmin && searchParams.get("view") === "review") {
    return (
      <Suspense fallback={<div className="p-6 text-center text-sm text-muted-foreground">Memuat workspace event...</div>}>
        <EventApprovalWorkspace />
      </Suspense>
    );
  }
  return role === "manajer_klub" || role === "official_sekolah"
    ? <ParticipantCompetitions />
    : <Events />;
}

function Events() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAdminProvinsi, role, user, kabupatenKotaId } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState(searchParams.get("status") || "all");
  const [currentPage, setCurrentPage] = useState(1);
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const deferredSearchQuery = useDeferredValue(searchQuery.trim());
  const pageSize = 25;
  const [filters, setFilters] = useState<EventFilters>({
    kabupatenKotaId: searchParams.get("kabupatenKotaId") || null,
    category: null,
  });
  
  // Auto-complete events check on page load
  useAutoCompleteEvents();

  useEffect(() => {
    const status = searchParams.get("status");
    if (status && statusTabs.some((tab) => tab.value === status)) {
      setActiveTab(status);
    }
  }, [searchParams]);

  useEffect(() => {
    const kabupatenKotaId = searchParams.get("kabupatenKotaId");
    setFilters((current) => ({
      ...current,
      kabupatenKotaId: kabupatenKotaId || null,
    }));
  }, [searchParams]);
  
  const { data: pendingEventCount = 0 } = usePendingEventsCount(
    isAdminProvinsi() ? undefined : kabupatenKotaId || undefined,
  );
  const { data: eventPage, isLoading, isError } = usePagedEvents({
    page: currentPage,
    pageSize,
    status: activeTab === "all" ? undefined : activeTab as EventStatus,
    kabupatenKotaId: filters.kabupatenKotaId,
    category: filters.category,
    search: deferredSearchQuery,
    organizerUserId: role === "panitia" ? user?.id : null,
    sort: "event_date_newest",
  });
  const filteredEvents = eventPage?.events ?? [];
  const totalCount = eventPage?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const activePage = Math.min(currentPage, pageCount);
  const { mutate: runAutoComplete, isPending: autoCompleting } = useManualAutoComplete();

  useEffect(() => {
    if (!isLoading && currentPage > pageCount) setCurrentPage(pageCount);
  }, [currentPage, isLoading, pageCount]);

  const activeFilterCount = [filters.kabupatenKotaId, filters.category].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0;

  return (
    <AppLayout title="Event" eyebrow="Pengelolaan event" description="Kelola jadwal, status, dan kegiatan event futsal.">
      <div className="p-4 space-y-4 animate-fade-in">
        <BannerCarousel placement="events" role={role ?? undefined} />

        {/* Search and Filter */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Cari nama event atau pemohon..."
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
              className="pl-9 h-11"
            />
          </div>
          {(role === "admin_provinsi" || role === "admin_kab_kota") && (
            <Button
              variant="outline"
              size="icon"
              onClick={() => navigate("/events?view=review")}
              title="Antrean review event"
              aria-label="Buka antrean review event"
              className="h-11 w-11 relative"
            >
              <FileCheck className="h-4 w-4" />
              {pendingEventCount > 0 && (
                <Badge variant="destructive" className="absolute -top-1 -right-1 h-5 min-w-5 px-1 flex items-center justify-center text-xs">
                  {pendingEventCount}
                </Badge>
              )}
            </Button>
          )}
          <Button variant="outline" size="icon" onClick={() => navigate("/events/calendar")} title="Lihat Kalender" className="h-11 w-11">
            <CalendarDays className="h-4 w-4" />
          </Button>
          {isAdminProvinsi() && (
            <Button 
              variant="outline" 
              size="icon" 
              className="h-11 w-11"
              onClick={() => runAutoComplete()}
              disabled={autoCompleting}
              title="Auto-complete event yang sudah lewat"
            >
              <RefreshCw className={cn("h-4 w-4", autoCompleting && "animate-spin")} />
            </Button>
          )}
          <Button 
            variant={hasActiveFilters ? "default" : "outline"} 
            size="icon" 
            className="h-11 w-11 relative"
            onClick={() => setShowFilterSheet(true)}
          >
            <Filter className="h-4 w-4" />
            {hasActiveFilters && (
              <Badge 
                variant="secondary" 
                className="absolute -top-1 -right-1 h-5 w-5 p-0 flex items-center justify-center text-xs bg-primary-foreground text-primary"
              >
                {activeFilterCount}
              </Badge>
            )}
          </Button>
        </div>


        {/* Scrollable Tabs */}
        <ScrollArea className="w-full whitespace-nowrap">
          <div className="flex gap-2 pb-2">
            {statusTabs.map((tab) => (
              <button
                key={tab.value}
                onClick={() => {
                  setActiveTab(tab.value);
                  setCurrentPage(1);
                  const next = new URLSearchParams(searchParams);
                  if (tab.value === "all") {
                    next.delete("status");
                  } else {
                    next.set("status", tab.value);
                  }
                  setSearchParams(next, { replace: true });
                }}
                className={cn(
                  "inline-flex items-center justify-center px-4 py-2 rounded-full text-sm font-medium transition-colors min-h-[40px] min-w-[80px]",
                  activeTab === tab.value
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/80 active:bg-muted/60"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <ScrollBar orientation="horizontal" className="h-1" />
        </ScrollArea>

        {/* Event List */}
        <ResponsiveDataTable
          ariaLabel="Daftar event"
          rows={filteredEvents}
          getRowId={(event) => event.id}
          isLoading={isLoading}
          isError={isError}
          errorMessage="Daftar event tidak dapat dimuat."
          emptyMessage={searchQuery || hasActiveFilters || activeTab !== "all" ? "Tidak ada event yang cocok dengan pencarian atau filter." : "Belum ada event tersedia."}
          columns={[
            {
              key: "name",
              label: "Turnamen",
              className: "min-w-64",
              render: (event) => (
                <div>
                  <p className="font-semibold">{event.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{event.location || "Lokasi belum ditentukan"}</p>
                </div>
              ),
            } satisfies ResponsiveDataTableColumn<(typeof filteredEvents)[number]>,
            {
              key: "date",
              label: "Tanggal",
              className: "min-w-40",
              render: (event) => <span>{formatEventDateRange(event)}</span>,
            } satisfies ResponsiveDataTableColumn<(typeof filteredEvents)[number]>,
            {
              key: "region",
              label: "Wilayah",
              render: (event) => <span>{event.kabupaten_kota?.name || "Belum ditentukan"}</span>,
            } satisfies ResponsiveDataTableColumn<(typeof filteredEvents)[number]>,
            {
              key: "status",
              label: "Status",
              render: (event) => {
                const statusDisplay = getEventStatusDisplay(event.status as EventStatus);
                return <StatusBadge status={statusDisplay.variant}>{statusDisplay.label}</StatusBadge>;
              },
            } satisfies ResponsiveDataTableColumn<(typeof filteredEvents)[number]>,
            {
              key: "category",
              label: "Kategori",
              render: (event) => <span className="capitalize">{event.category || "Umum"}</span>,
            } satisfies ResponsiveDataTableColumn<(typeof filteredEvents)[number]>,
          ]}
          renderMobileCard={(event) => {
            const statusDisplay = getEventStatusDisplay(event.status as EventStatus);
            const isMyEvent = role === "panitia" && (event.organizer_user_id === user?.id || event.created_by === user?.id);
            return (
              <Card className="shadow-none">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{event.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{formatEventDateRange(event)}</p>
                    </div>
                    <StatusBadge status={statusDisplay.variant}>{statusDisplay.label}</StatusBadge>
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">{event.location || "Lokasi belum ditentukan"} - {event.kabupaten_kota?.name || "Wilayah belum ditentukan"}</p>
                  {isMyEvent && <Badge variant="secondary" className="mt-3 bg-primary/10 text-primary">Penyelenggara Anda</Badge>}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {isMyEvent && <Button size="sm" asChild><Link to={`/tournament-control-center?eventId=${event.id}`}>Pusat Kendali</Link></Button>}
                    <Button size="sm" variant="outline" className={isMyEvent ? undefined : "col-span-2"} asChild><Link to={`/events/${event.id}`}><ChevronRight className="mr-1 h-4 w-4" />Lihat Detail</Link></Button>
                  </div>
                </CardContent>
              </Card>
            );
          }}
          rowActions={(event) => {
            const isMyEvent = role === "panitia" && (event.organizer_user_id === user?.id || event.created_by === user?.id);
            return (
              <>
                {isMyEvent && <Button size="sm" asChild><Link to={`/tournament-control-center?eventId=${event.id}`}>Pusat Kendali</Link></Button>}
                <Button size="sm" variant="outline" asChild><Link to={`/events/${event.id}`}>Lihat Detail</Link></Button>
              </>
            );
          }}
          page={activePage}
          pageSize={pageSize}
          total={totalCount}
          onPageChange={(page) => setCurrentPage(page)}
        />

        {/* FAB */}
        <Button
          size="lg"
          className="fixed bottom-24 right-4 md:bottom-8 rounded-full shadow-lg h-14 px-5 gap-2"
          onClick={() => navigate("/events/submit")}
        >
          <Plus className="h-5 w-5" />
          <span className="font-medium">Ajukan</span>
        </Button>

        {/* Filter Sheet */}
        <EventFilterSheet
          open={showFilterSheet}
          onOpenChange={setShowFilterSheet}
          filters={filters}
          onApplyFilters={(nextFilters) => {
            setFilters(nextFilters);
            setCurrentPage(1);
          }}
        />
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/events/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Event \u2014 AFP Sulsel" },
      { name: "description", content: "Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
      { property: "og:title", content: "Event \u2014 AFP Sulsel" },
      { property: "og:description", content: "Event \u2014 Sistem manajemen wasit Asosiasi Futsal Provinsi Sulawesi Selatan." },
    ],
  }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota", "panitia", "manajer_klub", "official_sekolah"]} requireProfileComplete>
      <ParticipantOrAdminEvents />
    </ProtectedRoute>
  ),
});
