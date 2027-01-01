import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Copy, MapPin, Share2, Users } from "lucide-react";
import { PublicHeader } from "@/components/home/PublicHeader";
import { PublicEventFlyer } from "@/components/home/PublicEventFlyer";
import { usePublicEventDetail } from "@/hooks/usePublicEvents";
import { useAuth } from "@/contexts/AuthContext";
import { useParams, Link } from "@/lib/navigation";
import { isValidBrowserUuid } from "@/lib/uuid";
import { getPublicEventStatusLabel } from "@/lib/publicCalendar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

function PublicTournamentPage() {
  const { id } = useParams<{ id: string }>();
  const { isAuthenticated, role } = useAuth();
  const { data: event, isLoading, isError } = usePublicEventDetail(isValidBrowserUuid(id) ? id : undefined);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const publicUrl = `${window.location.origin}/turnamen/${id}`;
  const registerHref = isAuthenticated && (role === "manajer_klub" || role === "official_sekolah")
    ? `/events/${id}/register-team`
    : `/login?redirect=/events/${id}/register-team`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Tautan turnamen berhasil disalin");
    } catch {
      toast.error("Tautan tidak dapat disalin");
    }
  };

  const shareWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(publicUrl)}`, "_blank", "noopener,noreferrer");
  };

  if (!isValidBrowserUuid(id)) {
    return <PublicShell><EmptyState title="ID turnamen tidak valid" /></PublicShell>;
  }

  if (isLoading) {
    return <PublicShell><div className="grid gap-6 py-6 lg:grid-cols-[minmax(280px,420px)_1fr]"><Skeleton className="aspect-[4/5] w-full" /><div className="space-y-3"><Skeleton className="h-8 w-3/4" /><Skeleton className="h-24 w-full" /></div></div></PublicShell>;
  }

  if (isError || !event) {
    return <PublicShell><EmptyState title="Turnamen tidak ditemukan atau tidak dipublikasikan" /></PublicShell>;
  }

  const status = getPublicEventStatusLabel(event.status);
  const startDate = event.start_date ?? event.date;

  return (
    <>
      <PublicHeader />
      <main className="container pb-[calc(6rem+env(safe-area-inset-bottom))] pt-5 sm:pt-8">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="sm"><Link to="/"><ArrowLeft className="mr-2 h-4 w-4" />Beranda</Link></Button>
          <Button asChild variant="ghost" size="sm"><Link to="/#kalender-publik">Kalender Publik</Link></Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(280px,420px)_1fr]">
          <button type="button" className="block w-full cursor-zoom-in overflow-hidden rounded-lg border border-border text-left" onClick={() => setLightboxOpen(true)}>
            <PublicEventFlyer event={event} />
          </button>

          <section className="space-y-5">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2"><Badge variant="outline">{status.label}</Badge>{event.category && <Badge className="break-words" variant="secondary">{event.category}</Badge>}</div>
              <h1 className="break-words text-2xl font-bold sm:text-4xl">{event.name}</h1>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>{startDate}{event.end_date && event.end_date !== startDate ? ` s/d ${event.end_date}` : ""}</p>
                {event.location && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" />{event.location}</p>}
                {event.kabupaten_kota_name && <p>{event.kabupaten_kota_name}</p>}
              </div>
            </div>
            {event.public_description && <p className="break-words rounded-lg border border-border bg-card p-4 text-sm leading-6 text-muted-foreground">{event.public_description}</p>}

            <section>
              <h2 className="mb-3 text-lg font-bold">Kategori Pertandingan</h2>
              {event.categories.length === 0 ? (
                <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Belum ada kategori pertandingan aktif yang dipublikasikan.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {event.categories.map((category) => (
                    <article key={category.id} className="rounded-lg border border-border bg-card p-4">
                      <h3 className="break-words font-semibold">{category.name}</h3>
                      {category.gender && <p className="mt-1 text-xs text-muted-foreground">Kelompok: {category.gender}</p>}
                      <p className="mt-2 text-sm">{category.registered_teams_count}/{category.max_teams ?? 0} tim terdaftar</p>
                      {category.registration_fee !== null && <p className="text-sm text-muted-foreground">Biaya: Rp{Number(category.registration_fee).toLocaleString("id-ID")}</p>}
                      {category.registration_deadline && <p className="mt-1 text-xs text-muted-foreground">Batas pendaftaran: {category.registration_deadline}</p>}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </section>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="container flex gap-2 py-3">
          <Button asChild className="min-h-10 flex-1"><Link to={registerHref}><Users className="mr-2 h-4 w-4" />Daftarkan Tim</Link></Button>
          <Button className="h-10 w-10 shrink-0" type="button" variant="outline" size="icon" aria-label="Salin tautan" onClick={() => void copyLink()}><Copy className="h-4 w-4" /></Button>
          <Button className="h-10 w-10 shrink-0" type="button" variant="outline" size="icon" aria-label="Bagikan ke WhatsApp" onClick={shareWhatsApp}><Share2 className="h-4 w-4" /></Button>
        </div>
      </div>

      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}><DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto overscroll-contain sm:w-[calc(100%-2rem)]"><DialogTitle className="sr-only">Flyer {event.name}</DialogTitle><PublicEventFlyer event={event} /></DialogContent></Dialog>
    </>
  );
}

function PublicShell({ children }: { children: React.ReactNode }) {
  return <><PublicHeader /><main className="container py-6">{children}</main><PublicFooter /></>;
}

function EmptyState({ title }: { title: string }) {
  return <div className="mx-auto max-w-lg rounded-lg border border-border bg-card p-8 text-center"><h1 className="text-xl font-bold">{title}</h1><p className="mt-2 text-sm text-muted-foreground">Pastikan tautan sudah benar atau kembali ke kalender publik.</p><Button asChild className="mt-5"><Link to="/">Kembali ke Beranda</Link></Button></div>;
}

function PublicFooter() {
  return <footer className="mt-auto border-t bg-card py-6"><div className="container text-center text-xs text-muted-foreground">Asosiasi Futsal Provinsi Sulawesi Selatan</div></footer>;
}

export const Route = createFileRoute("/turnamen/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Detail Turnamen - AFP Sulsel" },
      { name: "description", content: "Informasi turnamen futsal publik, kategori pertandingan, jadwal, dan lokasi." },
      { property: "og:title", content: "Detail Turnamen - AFP Sulsel" },
      { property: "og:description", content: "Informasi turnamen futsal publik, kategori pertandingan, jadwal, dan lokasi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PublicTournamentPage,
});
