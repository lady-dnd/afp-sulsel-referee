import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays, PlusCircle } from "lucide-react";
import { Link } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { isPendingApprovalAccount, resolveAuthenticatedRedirect } from "@/lib/routeUtils";
import { PublicEventCalendar } from "@/components/home/PublicEventCalendar";
import { BannerCarousel } from "@/components/banners/BannerCarousel";
import { RoleQuickMenu } from "@/components/home/RoleQuickMenu";
import { Header } from "@/components/layout/Header";
import { MobileNav } from "@/components/layout/MobileNav";

function PublicHomePage() {
  const { user, role, isAdmin, registrationStatus } = useAuth();
  const [regionId, setRegionId] = useState<string | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const saved = window.localStorage.getItem("afp-selected-region");
    return saved && saved !== "all" ? saved : undefined;
  });

  useEffect(() => {
    const handleRegionChange = (event: Event) => {
      const nextRegion = (event as CustomEvent<string>).detail;
      setRegionId(nextRegion && nextRegion !== "all" ? nextRegion : undefined);
    };
    window.addEventListener("afp-region-change", handleRegionChange);
    return () => window.removeEventListener("afp-region-change", handleRegionChange);
  }, []);
  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Public Top Bar */}
      <Header title="AFP Sulawesi Selatan" />

      {/* Hero Band */}
      <section className="gradient-primary text-primary-foreground">
        <div className="container py-8 sm:py-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs sm:text-sm font-medium uppercase tracking-wider text-primary-foreground/80">
              Asosiasi Futsal Provinsi Sulawesi Selatan
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-balance">
              Kalender Event Publik &amp; Cek Jadwal Kosong
            </h1>
            <p className="text-sm sm:text-base text-primary-foreground/90 max-w-2xl">
              Periksa jadwal event futsal resmi di 24 Kabupaten/Kota se-Sulawesi Selatan untuk
              menemukan tanggal yang masih kosong sebelum mengajukan rekomendasi penyelenggaraan
              event.
            </p>
            <div className="pt-2 flex flex-wrap gap-2.5">
              <Button asChild variant="secondary" size="sm" className="font-semibold">
                <a href="#kalender-publik">
                  <CalendarDays className="h-4 w-4 mr-1.5" />
                  Lihat Kalender Event
                </a>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="bg-transparent border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
              >
                <Link to="/events/submit">
                  <PlusCircle className="h-4 w-4 mr-1.5" />
                  Ajukan Event Baru
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Public Menu & Banner */}
      <main className="container space-y-6 py-5">
        <section aria-labelledby="public-quick-menu-heading">
          <div className="mb-3"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Layanan</p><h2 id="public-quick-menu-heading" className="mt-1 text-lg font-bold">Menu Cepat</h2></div>
          <RoleQuickMenu role={role} />
        </section>
        <BannerCarousel placement="home" regionId={regionId} />
      </main>

      {/* Public Event Calendar Section */}
      <main id="kalender-publik" className="flex-1 container py-6 sm:py-8">
        <PublicEventCalendar regionId={regionId} />
      </main>

      {/* Footer */}
      <MobileNav />
      <footer className="border-t bg-card py-6 md:pb-6 pb-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom,0px))]">
        <div className="container flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <p className="text-xs text-muted-foreground">
            © 2026 Asosiasi Futsal Provinsi Sulawesi Selatan — Sistem Manajemen Wasit &amp; Event
          </p>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <Link to="/review" className="hover:text-foreground transition-colors">
              Penilaian Wasit
            </Link>
            <Link to="/signup" className="hover:text-foreground transition-colors">
              Daftar Panitia
            </Link>
            <Link to="/login" className="hover:text-foreground transition-colors">
              Masuk
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Kalender Event Publik — AFP Sulawesi Selatan" },
      {
        name: "description",
        content:
          "Lihat kalender event futsal resmi dan cek ketersediaan jadwal kosong per kabupaten/kota di Sulawesi Selatan.",
      },
      { property: "og:title", content: "Kalender Event Publik — AFP Sulawesi Selatan" },
      {
        property: "og:description",
        content:
          "Lihat kalender event futsal resmi dan cek ketersediaan jadwal kosong per kabupaten/kota di Sulawesi Selatan.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PublicHomePage,
});
