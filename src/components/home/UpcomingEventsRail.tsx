import { useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { CalendarDays, MapPin } from "lucide-react";
import { Link } from "@/lib/navigation";
import { usePublicEvents } from "@/hooks/usePublicEvents";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PublicEventFlyer } from "@/components/home/PublicEventFlyer";
import { PublicEventQuickViewDialog } from "@/components/home/PublicEventQuickViewDialog";
import type { PublicEvent } from "@/lib/publicCalendar";

export function UpcomingEventsRail({ regionId }: { regionId?: string }) {
  const { data: events = [], isLoading } = usePublicEvents();
  const [selectedEvent, setSelectedEvent] = useState<PublicEvent | null>(null);
  const [carouselApi, setCarouselApi] = useState<any>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!carouselApi) return;
    const onSelect = () => setSelectedIndex(carouselApi.selectedScrollSnap());
    onSelect();
    carouselApi.on("select", onSelect);
    carouselApi.on("reInit", onSelect);
    return () => {
      carouselApi.off("select", onSelect);
      carouselApi.off("reInit", onSelect);
    };
  }, [carouselApi]);

  const upcomingEvents = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return events
      .filter((event) => event.status !== "SELESAI")
      .filter((event) => !regionId || event.kabupaten_kota_id === regionId)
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

  if (upcomingEvents.length === 0) {
    return (
      <section aria-labelledby="upcoming-events-heading" id="agenda-event-terdekat">
        <div className="mb-3"><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Agenda</p><h2 id="upcoming-events-heading" className="mt-0.5 text-lg font-bold">Event Terdekat</h2></div>
        <div className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">Belum ada event mendatang di wilayah ini.</div>
      </section>
    );
  }

  return (
    <section aria-labelledby="upcoming-events-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Agenda</p>
          <h2 id="upcoming-events-heading" className="mt-0.5 text-lg font-bold">Event Terdekat</h2>
        </div>
        <Link to="#kalender-publik" className="text-sm font-semibold text-primary hover:underline">
          Lihat Semua
        </Link>
      </div>

      <Carousel className="w-full" setApi={(api) => setCarouselApi(api)} opts={{ align: "start", loop: upcomingEvents.length > 3 }}>
        <CarouselContent className="-ml-3">
          {upcomingEvents.map((event) => {
            const eventDate = parseISO(event.start_date ?? event.date);
            const dateLabel = isValid(eventDate)
              ? format(eventDate, "d MMM yyyy", { locale: localeId })
              : "Tanggal belum tersedia";

            return (
              <CarouselItem key={event.id} className="basis-[82%] pl-3 sm:basis-[46%] lg:basis-[30%]">
                <article className="h-full overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-primary/40">
                  <button type="button" className="block w-full text-left" onClick={() => setSelectedEvent(event)}>
                    <div className="relative">
                      <PublicEventFlyer event={event} />
                      <Badge variant="outline" className="absolute left-3 top-3 bg-background/95 shadow-sm">
                        {event.status === "DISETUJUI" ? "Disetujui" : event.status === "SELESAI" ? "Selesai" : "Dalam Pengajuan"}
                      </Badge>
                    </div>
                  </button>
                  <div className="p-3">
                    {event.category && <p className="mb-1 truncate text-[11px] font-medium text-primary">{event.category}</p>}
                    <h3 className="line-clamp-2 min-h-10 text-sm font-bold leading-5">{event.name}</h3>
                    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                      <p className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-primary" />{dateLabel}</p>
                      <p className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-primary" /><span className="truncate">{event.kabupaten_kota?.name ?? event.location ?? "Lokasi belum tersedia"}</span></p>
                    </div>
                    <Link to={`/turnamen/${event.id}`} className="mt-3 inline-flex text-xs font-semibold text-primary hover:underline">Detail</Link>
                  </div>
                </article>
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
      {upcomingEvents.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5" aria-label="Indikator event terdekat">
          {upcomingEvents.map((event, index) => (
            <button key={event.id} type="button" aria-label={`Pindah ke event ${index + 1}`} onClick={() => carouselApi?.scrollTo(index)} className={index === selectedIndex ? "h-2 w-5 rounded-full bg-primary" : "h-2 w-2 rounded-full bg-muted-foreground/35"} />
          ))}
        </div>
      )}
      <PublicEventQuickViewDialog event={selectedEvent} open={Boolean(selectedEvent)} onOpenChange={(open) => { if (!open) setSelectedEvent(null); }} />
    </section>
  );
}
