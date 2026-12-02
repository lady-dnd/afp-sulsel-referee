import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Building2, CalendarDays, FileText, ShieldCheck, UsersRound } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Link, useNavigate } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import { useEvents } from "@/hooks/useEvents";
import { useOrganizationSquad } from "@/hooks/useOrganizationSquad";
import { useOrganizationTeams } from "@/hooks/useOrganizationTeams";
import { useUpdateOrganizationProfile } from "@/hooks/useOrganizationProfile";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PlayerRow } from "@/integrations/supabase/playerTypes";
import { toast } from "sonner";

function OrganizationDashboard() {
  const { role, kabupatenKotaId } = useAuth();
  const navigate = useNavigate();
  const summary = useMyOrganizationSummary();
  const entity = summary.data;
  const squad = useOrganizationSquad(entity?.entity_type, entity?.entity_id);
  const players = squad;
  const teams = useOrganizationTeams(entity?.entity_type, entity?.entity_id);
  const activeEvents = useEvents({ status: "DISETUJUI", kabupatenKotaId });
  const updateProfile = useUpdateOrganizationProfile();
  const [registerOpen, setRegisterOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerRow | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileAddress, setProfileAddress] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profileLogoUrl, setProfileLogoUrl] = useState("");
  const isClub = role === "manajer_klub";

  useEffect(() => {
    if (role === "official_sekolah") {
      navigate("/school-dashboard", { replace: true });
    } else if (role === "manajer_klub") {
      navigate("/club-dashboard", { replace: true });
    }
  }, [role, navigate]);

  const openProfileDialog = () => {
    if (!entity) return;
    setProfileAddress(entity.address ?? "");
    setProfilePhone(entity.phone ?? "");
    setProfileEmail(entity.email ?? "");
    setProfileLogoUrl(entity.logo_url ?? "");
    setProfileOpen(true);
  };

  const saveProfile = async () => {
    if (!entity) return;
    try {
      await updateProfile.mutateAsync({
        entityType: entity.entity_type,
        entityId: entity.entity_id,
        address: profileAddress,
        phone: profilePhone,
        email: profileEmail,
        logoUrl: profileLogoUrl,
      });
      setProfileOpen(false);
      toast.success("Profil organisasi berhasil diperbarui.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Profil organisasi gagal diperbarui.");
    }
  };

  return (
    <AppLayout title="Organisasi Saya">
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        {summary.isError && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">Profil organisasi gagal dimuat. Silakan muat ulang halaman.</div>}

        {!summary.isLoading && !summary.isError && !entity && (
          <Card>
            <CardHeader><CardTitle>Profil Resmi Entitas Belum Terdaftar</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4">
                <p className="text-sm">Entitas Anda masih kosong. Silakan daftarkan profil resmi sekolah atau klub binaan Anda terlebih dahulu agar dapat mengelola skuad pemain secara terverifikasi dan berpartisipasi dalam turnamen resmi AFP Sulsel.</p>
              </div>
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
                <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold">{entity.name}</h1>{entity.is_verified ? <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-emerald-600 dark:text-emerald-400"><ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" /><div className="text-left"><p className="text-xs font-bold tracking-wider uppercase">TERVERIFIKASI RESMI</p><p className="text-[10px] font-medium text-emerald-700/80 dark:text-emerald-300/80">AFK / AFP SULAWESI SELATAN</p></div></div> : <Badge variant="secondary" className="border border-amber-500/40 bg-amber-400/20 text-amber-900 dark:text-amber-200">Menunggu Verifikasi AFK</Badge>}</div>
                <p className="mt-1 text-xs text-muted-foreground">{entity.entity_type === "school" ? `NPSN ${entity.npsn ?? "belum tersedia"}` : `Kode ${entity.code ?? "belum tersedia"}`}</p>
                <p className="text-sm text-muted-foreground">{entity.region_name ?? "Wilayah belum diatur"} · {entity.phone ?? "Kontak belum diisi"}</p>
                {entity.address && <p className="mt-1 text-sm text-muted-foreground">{entity.address}</p>}
                {entity.is_verified ? <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-300">Legalitas entitas sah. Hak pendaftaran turnamen serta penerbitan ID Card dan barcode pemain aktif penuh.</p> : <p className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">Dokumen pendaftaran entitas Anda telah diterima dan sedang dalam antrean verifikasi oleh Pengurus AFK/AFP. Anda sudah dapat mulai menginput draf data pemain binaan.</p>}
                {!entity.is_verified && entity.verification_notes && <p className="mt-1 text-sm text-destructive">Catatan: {entity.verification_notes}</p>}
              </div>
              {!entity.is_verified && <Button disabled className="shrink-0">Entitas Sedang Diverifikasi</Button>}
              <div className="grid grid-cols-2 gap-3 text-center"><div className="rounded-md border border-border p-3"><p className="text-2xl font-semibold">{entity.total_players}</p><p className="text-xs text-muted-foreground">Pemain Binaan</p></div><div className="rounded-md border border-border p-3"><p className="text-2xl font-semibold">{entity.verified_players}</p><p className="text-xs text-muted-foreground">Lolos Verifikasi</p></div></div>
            </CardContent>
          </Card>
        )}

        <Tabs defaultValue="squad">
          <TabsList className="grid h-auto w-full grid-cols-3"><TabsTrigger value="squad">Skuad Pemain</TabsTrigger><TabsTrigger value="tournaments">Turnamen</TabsTrigger><TabsTrigger value="legal">Legalitas &amp; Berkas</TabsTrigger></TabsList>
          <TabsContent value="squad" className="space-y-3">
            <div className="flex justify-end"><Button onClick={() => { if (!entity) { toast.warning("Daftarkan entitas terlebih dahulu sebelum mengafiliasikan pemain binaan."); return; } navigate(entity.entity_type === "club" ? `/players?clubId=${entity.entity_id}` : `/players?schoolId=${entity.entity_id}`); }}><UsersRound className="mr-2 h-4 w-4" />Tambah Pemain Binaan Baru</Button></div>
            <Card><CardContent className="p-0"><div className="divide-y divide-border">{(players.data ?? []).map((player) => (<button key={player.id} type="button" onClick={() => setSelectedPlayer(player)} className="grid w-full gap-2 p-4 text-left transition-colors hover:bg-muted sm:grid-cols-[1fr_150px]"><div><p className="font-medium">{player.full_name}</p><p className="text-sm text-muted-foreground">{player.primary_position ?? "Posisi belum diisi"}</p></div><Badge variant={player.verification_status === "verified" ? "default" : player.verification_status === "rejected" ? "destructive" : "secondary"}>{player.verification_status === "verified" ? "Lolos Verifikasi" : player.verification_status === "rejected" ? "Ditolak" : "Menunggu Verifikasi AFK"}</Badge></button>))}{!players.data?.length && <p className="p-6 text-sm text-muted-foreground">Belum ada pemain binaan menunggu atau tercatat.</p>}</div></CardContent></Card>
          </TabsContent>
          <TabsContent value="tournaments" className="space-y-5">
            {!entity && <div role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">Pendaftaran turnamen terkunci hingga profil entitas resmi didaftarkan.</div>}
            {entity && !entity.is_verified && <div role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">Pendaftaran turnamen akan aktif setelah verifikasi entitas oleh Pengurus AFK/AFP selesai.</div>}
            <section className="space-y-3"><h2 className="font-semibold">Partisipasi Turnamen Tim Anda</h2>{(teams.data ?? []).map((team) => <Card key={team.team_id}><CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium">{team.team_name}</p><p className="text-sm text-muted-foreground">{team.event_name} · {team.category_name} · {team.roster_count} pemain</p>{team.screening_notes && <p className="mt-1 text-sm text-destructive">Alasan: {team.screening_notes}</p>}</div><div className="flex items-center gap-2"><Badge variant={team.is_approved ? "default" : "secondary"}>{team.is_approved ? "Disetujui Panitia" : team.team_status}</Badge><Button variant="outline" size="sm" onClick={() => navigate(`/events/${team.event_id}`)}>Lihat Event</Button></div></CardContent></Card>)}{!teams.data?.length && <p className="text-sm text-muted-foreground">Belum ada tim terdaftar.</p>}</section>
            <section className="space-y-3"><h2 className="font-semibold">Turnamen Terbuka Tersedia</h2>{(activeEvents.data ?? []).map((event) => <Card key={event.id}><CardContent className="flex items-center justify-between gap-3 pt-6"><div><p className="font-medium">{event.name}</p><p className="text-sm text-muted-foreground">{event.location ?? "Lokasi belum ditentukan"}</p></div><Button disabled={!entity?.is_verified} onClick={() => navigate(`/events/${event.id}/register-team`)}><CalendarDays className="mr-2 h-4 w-4" />Daftarkan Tim</Button></CardContent></Card>)}</section>
          </TabsContent>
          <TabsContent value="legal">
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Legalitas &amp; Berkas</CardTitle></CardHeader><CardContent><p className="text-sm text-muted-foreground">Perbarui profil kontak dan logo entitas. Status legalitas hanya dapat diubah oleh Admin AFK/AFP.</p>{entity && <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" onClick={openProfileDialog}>Perbarui Profil Organisasi</Button><Link to={entity.entity_type === "club" ? "/clubs" : "/schools"}><Button variant="outline"><FileText className="mr-2 h-4 w-4" />Buka Profil Entitas</Button></Link></div>}</CardContent></Card>
          </TabsContent>
        </Tabs>

        <Dialog open={Boolean(selectedPlayer)} onOpenChange={(open) => { if (!open) setSelectedPlayer(null); }}>
          <DialogContent>
            <DialogHeader><DialogTitle>Rincian Pemain Binaan</DialogTitle><DialogDescription>Data identitas dan status keabsahan pemain.</DialogDescription></DialogHeader>
            {selectedPlayer && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                    {selectedPlayer.photo_url ? <img src={selectedPlayer.photo_url} alt={selectedPlayer.full_name} className="h-full w-full object-cover" /> : <UsersRound className="h-7 w-7 text-primary" />}
                  </div>
                  <div><p className="font-semibold">{selectedPlayer.full_name}</p><p className="text-sm text-muted-foreground">{selectedPlayer.primary_position ?? "Posisi belum diisi"}</p></div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><p className="text-xs text-muted-foreground">NIK tersamar</p><p className="font-mono text-sm">{selectedPlayer.nik ? `${selectedPlayer.nik.slice(0, 4)}****${selectedPlayer.nik.slice(-4)}` : "-"}</p></div>
                  <div><p className="text-xs text-muted-foreground">Tempat, tanggal lahir</p><p className="text-sm">{selectedPlayer.birth_place}, {selectedPlayer.date_of_birth}</p></div>
                </div>
                <Badge variant={selectedPlayer.verification_status === "verified" ? "default" : selectedPlayer.verification_status === "rejected" ? "destructive" : "secondary"}>{selectedPlayer.verification_status === "verified" ? "Lolos Verifikasi" : selectedPlayer.verification_status === "rejected" ? "Ditolak" : "Menunggu Verifikasi AFK"}</Badge>
                {selectedPlayer.verification_status === "rejected" && selectedPlayer.rejection_reason && (
                  <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Alasan penolakan: {selectedPlayer.rejection_reason}</div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>Perbarui Profil Organisasi</DialogTitle><DialogDescription>Perbarui data kontak dan logo. Status legalitas tetap diatur Admin AFK/AFP.</DialogDescription></DialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2"><Label htmlFor="organization-address">Alamat</Label><Input id="organization-address" value={profileAddress} onChange={(event) => setProfileAddress(event.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="organization-phone">Telepon</Label><Input id="organization-phone" value={profilePhone} onChange={(event) => setProfilePhone(event.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="organization-email">Email</Label><Input id="organization-email" type="email" value={profileEmail} onChange={(event) => setProfileEmail(event.target.value)} /></div>
              <div className="space-y-2 sm:col-span-2"><Label htmlFor="organization-logo">URL Logo</Label><Input id="organization-logo" value={profileLogoUrl} onChange={(event) => setProfileLogoUrl(event.target.value)} placeholder="URL logo organisasi" /></div>
            </div>
            <div className="flex justify-end"><Button onClick={() => void saveProfile()} disabled={updateProfile.isPending}>{updateProfile.isPending ? "Menyimpan..." : "Simpan Profil"}</Button></div>
          </DialogContent>
        </Dialog>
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
