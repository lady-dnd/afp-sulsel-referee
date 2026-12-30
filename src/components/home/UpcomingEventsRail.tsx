import { useMemo } from "react";
import { format, isValid, parseISO } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { CalendarDays, MapPin } from "lucide-react";
import { Link } from "@/lib/navigation";
import { usePublicEvents } from "@/hooks/usePublicEvents";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

interface UpcomingEventsRailProps {
  regionId?: string;
}

export function UpcomingEventsRail({ regionId }: UpcomingEventsRailProps) {
  const { data: events = [], isLoading } = usePublicEvents();

  const upcomingEvents = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return events
      .filter((event) => event.status !== "SELESAI" && (!regionId || event.kabupaten_kota_id === regionId))
      .map((event) => ({ event, date: parseISO(event.start_date ?? event.date) }))
      .filter(({ date }) => isValid(date) && date >= today)
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .slice(0, 8)
      .map(({ event }) => event);
  }, [events, regionId]);

  if (isLoading) {
    return (
      <section aria-label="Agenda event terdekat">
        <div className="mb-3 flex items-center justify-between">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-8 w-20" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Skeleton className="h-36 rounded-lg" />
          <Skeleton className="h-36 rounded-lg" />
        </div>
      </section>
    );
  }

  if (upcomingEvents.length === 0) return null;

  return (
    <section aria-labelledby="upcoming-events-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Agenda</p>
          <h2 id="upcoming-events-heading" className="mt-0.5 text-lg font-bold">Event Terdekat</h2>
        </div>
        <Link to="/events/calendar" className="text-sm font-semibold text-primary hover:underline">
          Lihat Semua
        </Link>
      </div>

      <Carousel className="w-full" opts={{ align: "start", loop: upcomingEvents.length > 3 }}>
        <CarouselContent className="-ml-3">
          {upcomingEvents.map((event) => {
            const eventDate = parseISO(event.start_date ?? event.date);
            const dateLabel = isValid(eventDate)
              ? format(eventDate, "d MMM yyyy", { locale: localeId })
              : "Tanggal belum tersedia";

            return (
              <CarouselItem key={event.id} className="basis-[82%] pl-3 sm:basis-[46%] lg:basis-[30%]">
                <Link
                  to={`/events/${event.id}`}
                  className="block h-full min-h-36 rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-accent/30"
                >
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <Badge variant="outline" className={event.status === "DISETUJUI" ? "border-success/30 bg-success/10 text-success" : "border-warning/30 bg-warning/10 text-warning-foreground"}>
                      {event.status === "DISETUJUI" ? "Disetujui" : "Dalam Pengajuan"}
                    </Badge>
                    {event.category && (
                      <span className="max-w-28 truncate text-[11px] text-muted-foreground">{event.category}</span>
                    )}
                  </div>
                  <h3 className="line-clamp-2 min-h-12 text-sm font-bold leading-6">{event.name}</h3>
                  <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-primary" />{dateLabel}</p>
                    <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-primary" /><span className="truncate">{event.kabupaten_kota?.name ?? event.location ?? "Lokasi belum tersedia"}</span></p>
                  </div>
                </Link>
              </CarouselItem>
            );
          })}
        </CarouselContent>
        {upcomingEvents.length > 1 && (
          <>
            <CarouselPrevious className="hidden sm:flex" />
            <CarouselNext className="hidden sm:flex" />
          </>
        )}
      </Carousel>
    </section>
  );
}
