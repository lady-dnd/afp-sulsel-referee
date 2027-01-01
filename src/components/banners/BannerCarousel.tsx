import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getBannerMediaUrl, getBannerPopupLastSeen, recordBannerMetric, useActiveBanners, type ActiveBanner } from "@/hooks/useAppBanners";
import { Skeleton } from "@/components/ui/skeleton";
import { useNavigate } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";

interface BannerCarouselApi {
  selectedScrollSnap: () => number;
  scrollNext: () => void;
  scrollTo: (index: number) => void;
  on: (event: string, callback: () => void) => void;
  off: (event: string, callback: () => void) => void;
}

interface BannerCarouselProps {
  placement: "home" | "dashboard" | "events" | "learning";
  regionId?: string;
  role?: string;
  className?: string;
  mode?: "all" | "sponsors" | "non-sponsors";
  title?: string;
}

const categoryLabel: Record<ActiveBanner["category"], string> = {
  flyer_turnamen: "Flyer Turnamen",
  course_cpd: "Kursus & CPD",
  sponsorship: "Sponsor",
  official: "Pengumuman Resmi",
  general: "Informasi",
};

const emptyBanners: ActiveBanner[] = [];

export function BannerCarousel({ placement, regionId, role, className = "", mode = "all", title }: BannerCarouselProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const banners = useActiveBanners(placement, regionId, role);
  const activeRows = banners.data ?? emptyBanners;
  const rows = useMemo(() => mode === "sponsors"
    ? activeRows.filter((banner) => banner.is_sponsor || banner.category === "sponsorship")
    : mode === "non-sponsors"
      ? activeRows.filter((banner) => !banner.is_sponsor && banner.category !== "sponsorship")
      : activeRows, [activeRows, mode]);
  const [popup, setPopup] = useState<ActiveBanner | null>(null);
  const [detailBanner, setDetailBanner] = useState<ActiveBanner | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [carouselApi, setCarouselApi] = useState<BannerCarouselApi | null>(null);
  const [paused, setPaused] = useState(false);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const popupStorageScope = user?.id ?? "anonymous";
  const recordedImpressions = useRef(new Set<string>());
  const popupSessionKey = `afp-banner-popup-shown:${placement}:${popupStorageScope}`;

  const popups = useMemo(() => rows.filter((banner) => banner.is_popup), [rows]);

  useEffect(() => {
    let cancelled = false;
    const entries = rows.flatMap((banner) => [
      ...(banner.desktop_image_path ? [[`${banner.id}:desktop`, banner] as const] : []),
      ...(banner.mobile_image_path ? [[`${banner.id}:mobile`, banner] as const] : []),
    ]);
    void Promise.all(entries.map(async ([key, banner]) => [key, await getBannerMediaUrl(banner, key.endsWith(":desktop") ? "desktop" : "mobile")] as const)).then((results) => {
      if (cancelled) return;
      const nextUrls: Record<string, string> = {};
      for (const [key, url] of results) {
        if (url) nextUrls[key] = url;
      }
      setMediaUrls(nextUrls);
    });
    return () => { cancelled = true; };
  }, [rows]);

  useEffect(() => {
    if (popups.length === 0) return;
    if (window.sessionStorage.getItem(popupSessionKey) === "1") return;
    let cancelled = false;

    const findCandidate = async () => {
      for (const banner of popups) {
        const key = `afp-banner-popup-${popupStorageScope}-${banner.id}`;
        const localLast = window.localStorage.getItem(key);
        let lastSeen: number | null = localLast ? Number(localLast) : null;

        try {
          const serverLast = await getBannerPopupLastSeen(banner.id);
          if (serverLast) lastSeen = Math.max(lastSeen ?? 0, new Date(serverLast).getTime());
        } catch {
          // Anonymous/offline users continue using the local frequency fallback.
        }

        if (!lastSeen) {
          if (!cancelled) {
            window.sessionStorage.setItem(popupSessionKey, "1");
            setPopup(banner);
          }
          return;
        }

        const elapsedHours = (Date.now() - lastSeen) / 3_600_000;
        if (elapsedHours >= banner.popup_frequency_hours) {
          if (!cancelled) {
            window.sessionStorage.setItem(popupSessionKey, "1");
            setPopup(banner);
          }
          return;
        }
      }
    };

    void findCandidate();
    return () => { cancelled = true; };
  }, [popups, popupStorageScope, popupSessionKey]);

  useEffect(() => {
    if (!carouselApi || rows.length === 0) return;
    const onSelect = () => {
      const index = carouselApi.selectedScrollSnap();
      setSelectedIndex(index);
      const visibleBanner = rows[index];
      if (visibleBanner && document.visibilityState === "visible") {
        const key = `${placement}:${visibleBanner.id}`;
        if (!recordedImpressions.current.has(key)) {
          recordedImpressions.current.add(key);
          void recordBannerMetric(visibleBanner.id, "impression", placement);
        }
      }
    };
    onSelect();
    carouselApi.on("select", onSelect);
    carouselApi.on("reInit", onSelect);
    return () => {
      carouselApi.off("select", onSelect);
      carouselApi.off("reInit", onSelect);
    };
  }, [carouselApi, placement, rows]);

  useEffect(() => {
    if (!carouselApi || rows.length < 2 || paused) return;
    const timer = window.setInterval(() => carouselApi.scrollNext(), 5000);
    return () => window.clearInterval(timer);
  }, [carouselApi, paused, rows.length]);

  const closePopup = () => {
    if (popup) {
      window.localStorage.setItem(`afp-banner-popup-${popupStorageScope}-${popup.id}`, String(Date.now()));
      void recordBannerMetric(popup.id, "dismiss", placement);
    }
    setPopup(null);
  };

  const openBanner = (banner: ActiveBanner) => {
    if (!banner.cta_url) return;
    void recordBannerMetric(banner.id, "click", placement);
    if (/^https:\/\//.test(banner.cta_url)) {
      window.open(banner.cta_url, "_blank", "noopener,noreferrer");
    } else if (/^\/(?!\/)/.test(banner.cta_url)) {
      navigate(banner.cta_url);
    }
  };

  if (banners.isLoading) {
    const skeleton = <Skeleton className={`h-[220px] w-[84%] rounded-lg ${className}`} />;
    return title ? <div className="space-y-3"><h2 className="text-base font-semibold">{title}</h2>{skeleton}</div> : skeleton;
  }

  if (rows.length === 0) {
    if (!title) return null;
    return (
      <section aria-label={title} className="space-y-2">
        <h2 className="text-base font-semibold">{title}</h2>
        <p role="status" className="text-sm text-muted-foreground">
          {banners.isError ? "Sponsor belum dapat dimuat." : "Belum ada sponsor aktif saat ini."}
        </p>
      </section>
    );
  }

  const renderMedia = (banner: ActiveBanner, popupMedia = false) => {
    const desktopUrl = mediaUrls[`${banner.id}:desktop`];
    const mobileUrl = mediaUrls[`${banner.id}:mobile`];
    if (!desktopUrl && !mobileUrl) return null;
    return (
      <picture
        className={popupMedia
          ? "block w-full max-h-[min(55vh,420px)] overflow-hidden bg-muted"
          : "block h-[clamp(140px,28vw,220px)] w-full shrink-0 overflow-hidden bg-muted sm:h-[200px] lg:h-[240px]"
        }
      >
        {mobileUrl && (
          <source media="(max-width: 639px)" srcSet={mobileUrl} />
        )}
        <img
          src={desktopUrl ?? mobileUrl}
          alt={banner.title}
          className={popupMedia
            ? "h-auto max-h-[min(55vh,420px)] w-full object-contain"
            : "h-full w-full object-contain"
          }
        />
      </picture>
    );
  };

  return (
    <>
      {title && <h2 className="text-base font-semibold">{title}</h2>}
      <Carousel
        className={className}
        aria-label={title ?? "Banner"}
        setApi={(api) => setCarouselApi(api as unknown as BannerCarouselApi)}
        opts={{ align: "start", loop: rows.length > 1 }}
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
      >
        <CarouselContent className="-ml-3">
          {rows.map((banner) => (
            <CarouselItem key={banner.id} className="flex basis-[84%] pl-3 sm:basis-[68%] lg:basis-[48%]">
              <article
                role={banner.cta_url ? "link" : undefined}
                tabIndex={banner.cta_url ? 0 : undefined}
                onClick={() => openBanner(banner)}
                onKeyDown={(event) => {
                  if (banner.cta_url && (event.key === "Enter" || event.key === " ")) openBanner(banner);
                }}
                className="relative mx-auto flex min-h-[320px] w-full flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm"
              >
                {renderMedia(banner)}
                <span className="absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-background/90 px-2.5 py-1 text-[10px] font-bold text-foreground shadow-sm">
                  {banner.is_sponsor ? "Sponsor" : categoryLabel[banner.category]}
                </span>
                  <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
                    <div className="min-w-0">
                      {banner.is_sponsor && banner.sponsor_label && (
                        <span className="mb-1 block truncate text-xs text-muted-foreground">{banner.sponsor_label}</span>
                      )}
                      <h2 className="line-clamp-2 break-words text-base font-semibold">{banner.title}</h2>
                      {banner.summary && <p className="mt-1 line-clamp-4 break-words text-sm text-muted-foreground">{banner.summary}</p>}
                    </div>
                    <div className="mt-auto flex flex-wrap justify-end gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-center"
                        onClick={(event) => { event.stopPropagation(); setDetailBanner(banner); }}
                      >
                        Lihat Detail
                      </Button>
                    {banner.cta_url && banner.cta_label && (
                      <Button
                        size="sm"
                        className="h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-center"
                        onClick={(event) => { event.stopPropagation(); openBanner(banner); }}
                      >
                        {banner.cta_label}
                        {/^https:\/\//.test(banner.cta_url) && <ExternalLink className="ml-2 h-4 w-4" />}
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            </CarouselItem>
          ))}
        </CarouselContent>
        {rows.length > 1 && <><CarouselPrevious className="left-2 hidden sm:flex" /><CarouselNext className="right-2 hidden sm:flex" /></>}
      </Carousel>
      {rows.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5" aria-label="Indikator banner">
          {rows.map((banner, index) => (
            <button
              key={banner.id}
              type="button"
              aria-label={`Pindah ke banner ${index + 1}`}
              onClick={() => carouselApi?.scrollTo(index)}
              className={index === selectedIndex ? "h-2 w-5 rounded-full bg-primary" : "h-2 w-2 rounded-full bg-muted-foreground/35"}
            />
          ))}
        </div>
      )}

      <Dialog open={Boolean(popup)} onOpenChange={(open) => { if (!open) closePopup(); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100%-2rem)] overflow-y-auto overscroll-contain p-0 sm:max-w-xl" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{popup?.title}</DialogTitle>
          {popup && (
            <>
              {renderMedia(popup, true)}
              <div className="space-y-3 p-4">
                <div className="pr-8">
                  <p className="text-xs font-semibold text-primary">{popup.is_sponsor ? "Sponsor" : categoryLabel[popup.category]}</p>
                  <h2 className="mt-1 break-words whitespace-normal text-lg font-semibold">{popup.title}</h2>
                  {popup.summary && <p className="mt-1 break-words whitespace-normal text-sm text-muted-foreground">{popup.summary}</p>}
                </div>
                {popup.cta_url && popup.cta_label && (
                  <Button className="h-auto min-h-10 w-full whitespace-normal break-words py-2 text-center" onClick={() => openBanner(popup)}>
                    {popup.cta_label}
                    {/^https:\/\//.test(popup.cta_url) && <ExternalLink className="ml-2 h-4 w-4" />}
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

      <Dialog open={Boolean(detailBanner)} onOpenChange={(open) => { if (!open) setDetailBanner(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100%-2rem)] overflow-y-auto overscroll-contain p-0 sm:max-w-xl" aria-describedby={undefined}>
          <DialogTitle className="sr-only">{detailBanner?.title}</DialogTitle>
          {detailBanner && (
            <>
              {renderMedia(detailBanner, true)}
              <div className="space-y-3 p-4">
                <div className="max-h-[min(35vh,280px)] overflow-y-auto pr-2">
                  <p className="text-xs font-semibold text-primary">{detailBanner.is_sponsor ? "Sponsor" : categoryLabel[detailBanner.category]}</p>
                  {detailBanner.is_sponsor && detailBanner.sponsor_label && (
                    <p className="mt-1 break-words text-sm text-muted-foreground">{detailBanner.sponsor_label}</p>
                  )}
                  <h2 className="mt-1 break-words text-lg font-semibold">{detailBanner.title}</h2>
                  {detailBanner.summary && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{detailBanner.summary}</p>}
                </div>
                {detailBanner.cta_url && detailBanner.cta_label && (
                  <Button className="h-auto min-h-10 w-full whitespace-normal break-words py-2 text-center" onClick={() => openBanner(detailBanner)}>
                    {detailBanner.cta_label}
                    {/^https:\/\//.test(detailBanner.cta_url) && <ExternalLink className="ml-2 h-4 w-4" />}
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
