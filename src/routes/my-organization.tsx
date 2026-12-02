import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Building2, CalendarDays, FileText, ShieldCheck, UsersRound } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import { useEvents } from "@/hooks/useEvents";
import { useOrganizationSquad } from "@/hooks/useOrganizationSquad";

function OrganizationDashboard() {
  const { role, kabupatenKotaId } = useAuth();
  const summary = useMyOrganizationSummary();
  const entity = summary.data;
  const squad = useOrganizationSquad(entity?.entity_type, entity?.entity_id);
  const players = squad;
  const activeEvents = useEvents({ status: "DISETUJUI", kabupatenKotaId });
  const [registerOpen, setRegisterOpen] = useState(false);
  const isClub = role === "manajer_klub";

  return (
    <AppLayout title="Organisasi Saya">
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        {!summary.isLoading && !entity && (
          <Card>
            <CardHeader>
              <CardTitle>{isClub ? "Daftarkan Profil Resmi Klub Anda" : "Daftarkan Profil Resmi Sekolah Anda"}</CardTitle>
            </CardHeader>
            <CardContent>
              <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
                <DialogTrigger asChild><Button><Building2 className="mr-2 h-4 w-4" />Daftarkan Entitas</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Pilih Pendaftaran Entitas</DialogTitle><DialogDescription>Buka portal resmi untuk mengisi profil dan menunggu verifikasi AFK.</DialogDescription></DialogHeader>
                  <div className="grid gap-2"><Link to={isClub ? "/clubs" : "/schools"}><Button className="w-full">Lanjut ke Portal {isClub ? "Klub" : "Sekolah"}</Button></Link></div>
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>
        )}

        {entity && (
          <Card>
            <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                {entity.logo_url ? <img src={entity.logo_url} alt={entity.name} className="h-full w-full object-cover" /> : <Building2 className="h-8 w-8 text-primary" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold">{entity.name}</h1>{entity.is_verified ? <Badge>Terverifikasi AFK</Badge> : <Badge variant="secondary">Menunggu Verifikasi AFK</Badge>}</div>
                <p className="text-sm text-muted-foreground">{entity.region_name ?? "Wilayah belum diatur"} · {entity.phone ?? "Kontak belum diisi"}</p>
                {entity.address && <p className="mt-1 text-sm text-muted-foreground">{entity.address}</p>}
                {entity.is_verified ? <p className="mt-2 text-sm text-primary">Entitas resmi terdaftar dan legalitas sah.</p> : <p className="mt-2 text-sm text-muted-foreground">Dokumen sedang ditinjau oleh Admin AFK. Anda tetap dapat mulai menginput pemain binaan.</p>}
                {!entity.is_verified && entity.verification_notes && <p className="mt-1 text-sm text-destructive">Catatan: {entity.verification_notes}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3 text-center"><div className="rounded-md border border-border p-3"><p className="text-2xl font-semibold">{entity.total_players}</p><p className="text-xs text-muted-foreground">Pemain Binaan</p></div><div className="rounded-md border border-border p-3"><p className="text-2xl font-semibold">{entity.verified_players}</p><p className="text-xs text-muted-foreground">Lolos Verifikasi</p></div></div>
            </CardContent>
          </Card>
        )}

        <Tabs defaultValue="squad">
          <TabsList className="grid h-auto w-full grid-cols-3"><TabsTrigger value="squad">Skuad Pemain</TabsTrigger><TabsTrigger value="tournaments">Turnamen</TabsTrigger><TabsTrigger value="legal">Legalitas &amp; Berkas</TabsTrigger></TabsList>
          <TabsContent value="squad" className="space-y-3">
            <div className="flex justify-end"><Link to="/players" search={entity?.entity_type === "club" ? { clubId: entity.entity_id } : { schoolId: entity?.entity_id }}><Button><UsersRound className="mr-2 h-4 w-4" />Tambah Pemain Binaan Baru</Button></Link></div>
            <Card><CardContent className="p-0"><div className="divide-y divide-border">{(players.data ?? []).map((player) => (<div key={player.id} className="grid gap-2 p-4 sm:grid-cols-[1fr_150px]"><div><p className="font-medium">{player.full_name}</p><p className="text-sm text-muted-foreground">{player.primary_position ?? "Posisi belum diisi"}</p></div><Badge variant={player.verification_status === "verified" ? "default" : player.verification_status === "rejected" ? "destructive" : "secondary"}>{player.verification_status === "verified" ? "Lolos" : player.verification_status === "rejected" ? "Ditolak" : "Menunggu"}</Badge></div>))}{!players.data?.length && <p className="p-6 text-sm text-muted-foreground">Belum ada pemain binaan menunggu atau tercatat.</p>}</div></CardContent></Card>
          </TabsContent>
          <TabsContent value="tournaments" className="space-y-3">
            {(activeEvents.data ?? []).map((event) => <Card key={event.id}><CardContent className="flex items-center justify-between gap-3 pt-6"><div><p className="font-medium">{event.name}</p><p className="text-sm text-muted-foreground">{event.location ?? "Lokasi belum ditentukan"}</p></div><Link to="/events/$id/register-team" params={{ id: event.id }}><Button><CalendarDays className="mr-2 h-4 w-4" />Daftarkan Tim</Button></Link></CardContent></Card>)}
            {!activeEvents.data?.length && <p className="text-sm text-muted-foreground">Belum ada turnamen aktif yang dapat diikuti.</p>}
          </TabsContent>
          <TabsContent value="legal">
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Legalitas &amp; Berkas</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">Gunakan portal entitas untuk memperbarui logo, akta/SK legalitas, atau surat keterangan kepala sekolah.</p>{entity && <Link to={entity.entity_type === "club" ? "/clubs" : "/schools"}><Button variant="outline" className="mt-4"><FileText className="mr-2 h-4 w-4" />Buka Profil Entitas</Button></Link>}</CardContent></Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/my-organization")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Organisasi Saya - AFP Sulsel" },
    { name: "description", content: "Dashboard manajer klub dan official sekolah AFP Sulsel." },
    { property: "og:title", content: "Organisasi Saya - AFP Sulsel" },
    { property: "og:description", content: "Kelola entitas, pemain binaan, legalitas, dan partisipasi turnamen." },
    { property: "og:type", content: "website" },
  ] }),
  component: () => (
    <ProtectedRoute requireRole={["manajer_klub", "official_sekolah", "admin_provinsi", "admin_kab_kota"]} requireProfileComplete>
      <OrganizationDashboard />
    </ProtectedRoute>
  ),
});
