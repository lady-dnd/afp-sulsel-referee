import { Copy, ExternalLink, Share2, Users } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { usePublicEventDetail } from "@/hooks/usePublicEvents";
import { getPublicEventStatusLabel, type PublicEvent } from "@/lib/publicCalendar";
import { PublicEventFlyer } from "@/components/home/PublicEventFlyer";
import { toast } from "sonner";

interface Props {
  event: PublicEvent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PublicEventQuickViewDialog({ event, open, onOpenChange }: Props) {
  const { isAuthenticated, role } = useAuth();
  const { data: detail } = usePublicEventDetail(open ? event?.id : undefined);

  if (!event) return null;

  const publicUrl = `${window.location.origin}/turnamen/${event.id}`;
  const registerAllowed = role === "manajer_klub" || role === "official_sekolah";
  const registerHref = isAuthenticated && registerAllowed
    ? `/events/${event.id}/register-team`
    : `/login?redirect=/events/${event.id}/register-team`;
  const status = getPublicEventStatusLabel(event.status);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Tautan turnamen berhasil disalin");
    } catch {
      toast.error("Tautan tidak dapat disalin. Salin URL dari address bar.");
    }
  };

  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: event.name, url: publicUrl });
        return;
      } catch {
        return;
      }
    }
    await copyLink();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-[calc(100%-1rem)] overflow-y-auto p-0 sm:max-w-xl">
        <DialogHeader className="sr-only"><DialogTitle>{event.name}</DialogTitle></DialogHeader>
        <PublicEventFlyer event={detail ?? event} popup />
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{status.label}</Badge>
            {event.category && <Badge variant="secondary">{event.category}</Badge>}
          </div>
          <div>
            <h2 className="text-xl font-bold">{event.name}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{event.location ?? event.kabupaten_kota?.name ?? "Lokasi belum tersedia"}</p>
          </div>
          {(detail?.public_description || detail?.categories?.length) && (
            <div className="space-y-2 text-sm">
              {detail.public_description && <p className="text-muted-foreground">{detail.public_description}</p>}
              {detail.categories.length > 0 && <p className="font-medium">{detail.categories.length} kategori aktif · {detail.categories.filter((category) => category.is_active).length} kategori terbuka</p>}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button asChild className="sm:col-span-2">
              <Link to={`/turnamen/${event.id}`}>Lihat Detail Lengkap</Link>
            </Button>
            <Button asChild variant="outline"><Link to={registerHref}><Users className="mr-2 h-4 w-4" />Daftarkan Tim</Link></Button>
            <Button type="button" variant="outline" onClick={() => void shareLink()}><Share2 className="mr-2 h-4 w-4" />Bagikan</Button>
            <Button type="button" variant="ghost" className="sm:col-span-2" onClick={() => void copyLink()}><Copy className="mr-2 h-4 w-4" />Salin Tautan</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
