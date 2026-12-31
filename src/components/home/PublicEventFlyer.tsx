import { useState } from "react";
import { CalendarDays, MapPin } from "lucide-react";
import { getPublicEventFlyerUrl, type PublicEventDetail } from "@/hooks/usePublicEvents";
import type { PublicEvent } from "@/lib/publicCalendar";

interface PublicEventFlyerProps {
  event: PublicEvent | PublicEventDetail;
  className?: string;
  popup?: boolean;
}

export function PublicEventFlyer({ event, className = "", popup = false }: PublicEventFlyerProps) {
  const [failed, setFailed] = useState(false);
  const flyerUrl = getPublicEventFlyerUrl(event);

  if (!flyerUrl || failed) {
    return (
      <div className={`relative flex aspect-[4/5] items-center justify-center overflow-hidden bg-muted ${popup ? "sm:aspect-[16/10]" : ""} ${className}`}>
        <div className="absolute inset-0 border-[12px] border-primary/10" />
        <div className="relative max-w-[80%] text-center">
          <CalendarDays className="mx-auto h-10 w-10 text-primary" />
          <p className="mt-3 text-sm font-bold text-foreground">{event.name}</p>
          {(("kabupaten_kota" in event && event.kabupaten_kota?.name) || ("kabupaten_kota_name" in event && event.kabupaten_kota_name)) && (
            <p className="mt-2 flex items-center justify-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{"kabupaten_kota_name" in event ? event.kabupaten_kota_name : ("kabupaten_kota" in event ? event.kabupaten_kota?.name : null)}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-muted ${className}`}>
      <img
        src={flyerUrl}
        alt={`Flyer ${event.name}`}
        onError={() => setFailed(true)}
        className={`aspect-[4/5] h-auto w-full object-contain ${popup ? "sm:aspect-[16/10]" : ""}`}
      />
    </div>
  );
}
