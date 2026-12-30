import { useEffect, useMemo, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getBannerPopupLastSeen, recordBannerMetric, useActiveBanners, type ActiveBanner } from "@/hooks/useAppBanners";

interface BannerCarouselProps {
  placement: "home" | "dashboard" | "events" | "learning";
  regionId?: string;
  role?: string;
  className?: string;
}

const categoryLabel: Record<ActiveBanner["category"], string> = {
  flyer_turnamen: "Flyer Turnamen",
  course_cpd: "Kursus & CPD",
  sponsorship: "Sponsor",
  official: "Pengumuman Resmi",
  general: "Informasi",
};

export function BannerCarousel({ placement, regionId, role, className = "" }: BannerCarouselProps) {
  const banners = useActiveBanners(placement, regionId, role);
  const rows = banners.data ?? [];
  const [popup, setPopup] = useState<ActiveBanner | null>(null);

  const popups = useMemo(() => rows.filter((banner) => banner.is_popup), [rows]);

  useEffect(() => {
    if (popups.length === 0) return;
    let cancelled = false;

    const findCandidate = async () => {
      for (const banner of popups) {
        const key = `afp-banner-popup-${banner.id}`;
        const localLast = window.localStorage.getItem(key);
        let lastSeen: number | null = localLast ? Number(localLast) : null;

        try {
          const serverLast = await getBannerPopupLastSeen(banner.id);
          if (serverLast) lastSeen = Math.max(lastSeen ?? 0, new Date(serverLast).getTime());
        } catch {
          // Anonymous/offline users continue using the local frequency fallback.
        }

        if (!lastSeen) {
          if (!cancelled) setPopup(banner);
          return;
        }

        const elapsedHours = (Date.now() - lastSeen) / 3_600_000;
        if (elapsedHours >= banner.popup_frequency_hours) {
          if (!cancelled) setPopup(banner);
          return;
        }
      }
    };

    void findCandidate();
    return () => { cancelled = true; };
  }, [popups]);

  useEffect(() => {
    rows.forEach((banner) => void recordBannerMetric(banner.id, "impression"));
  }, [rows]);

  const closePopup = () => {
    if (popup) {
      window.localStorage.setItem(`afp-banner-popup-${popup.id}`, String(Date.now()));
      void recordBannerMetric(popup.id, "dismiss");
    }
    setPopup(null);
  };

  const openBanner = (banner: ActiveBanner) => {
    void recordBannerMetric(banner.id, "click");
  };

  if (banners.isLoading || rows.length === 0) return null;

  const renderMedia = (banner: ActiveBanner) => {
    if (!banner.desktop_image_path && !banner.mobile_image_path) return null;
    return (
    <picture>
      {banner.mobile_image_path && (
        <source media="(max-width: 639px)" srcSet={`/api/public/banner-media/${banner.id}/mobile`} />
      )}
      <img
        src={banner.desktop_image_path ? `/api/public/banner-media/${banner.id}/desktop` : `/api/public/banner-media/${banner.id}/mobile`}
        alt={banner.title}
        className="h-auto max-h-[420px] w-full object-contain sm:max-h-[320px]"
      />
    </picture>
    );
  };

  return (
    <>
      <Carousel className={className} opts={{ align: "start", loop: rows.length > 1 }}>
        <CarouselContent>
          {rows.map((banner) => (
            <CarouselItem key={banner.id}>
              <article className="overflow-hidden rounded-md border border-border bg-card">
                {renderMedia(banner)}
                {(banner.summary || banner.cta_label) && (
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-primary">{banner.is_sponsor ? "Sponsor" : categoryLabel[banner.category]}</span>
                        {banner.is_sponsor && banner.sponsor_label && (
                          <span className="text-xs text-muted-foreground">{banner.sponsor_label}</span>
                        )}
                      </div>
                      <h2 className="text-base font-semibold">{banner.title}</h2>
                      {banner.summary && <p className="mt-1 text-sm text-muted-foreground">{banner.summary}</p>}
                    </div>
                    {banner.cta_url && banner.cta_label && (
                      <Button asChild size="sm" className="shrink-0" onClick={() => openBanner(banner)}>
                        {/^https:\/\//.test(banner.cta_url) ? (
                          <a href={banner.cta_url} target="_blank" rel="noopener noreferrer">
                            {banner.cta_label}<ExternalLink className="ml-2 h-4 w-4" />
                          </a>
                        ) : (
                          <a href={banner.cta_url} onClick={() => openBanner(banner)}>{banner.cta_label}</a>
                        )}
                      </Button>
                    )}
                  </div>
                )}
              </article>
            </CarouselItem>
          ))}
        </CarouselContent>
        {rows.length > 1 && <><CarouselPrevious className="left-2" /><CarouselNext className="right-2" /></>}
      </Carousel>

      <Dialog open={Boolean(popup)} onOpenChange={(open) => { if (!open) closePopup(); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] overflow-hidden p-0 sm:max-w-xl" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{popup?.title}</DialogTitle>
          {popup && (
            <>
              {renderMedia(popup)}
              <div className="space-y-3 p-4">
                <div className="pr-8">
                  <p className="text-xs font-semibold text-primary">{popup.is_sponsor ? "Sponsor" : categoryLabel[popup.category]}</p>
                  <h2 className="mt-1 text-lg font-semibold">{popup.title}</h2>
                  {popup.summary && <p className="mt-1 text-sm text-muted-foreground">{popup.summary}</p>}
                </div>
                {popup.cta_url && popup.cta_label && (
                  <Button asChild className="w-full" onClick={() => openBanner(popup)}>
                    {/^https:\/\//.test(popup.cta_url) ? (
                      <a href={popup.cta_url} target="_blank" rel="noopener noreferrer">{popup.cta_label}</a>
                    ) : (
                      <a href={popup.cta_url}>{popup.cta_label}</a>
                    )}
                  </Button>
                )}
              </div>
              <button type="button" onClick={closePopup} className="absolute right-3 top-3 rounded-full bg-background/90 p-2 text-foreground shadow" aria-label="Tutup pengumuman">
                <X className="h-4 w-4" />
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
