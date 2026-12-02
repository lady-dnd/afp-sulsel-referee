import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Building2, Search } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useMyOrganizationSummary } from "@/hooks/useOrganizationSummary";
import { usePendingEntityVerifications, useRegisterClub, useVerifiedClubs, useVerifyEntity } from "@/hooks/useOrganizations";

function ClubsPage() {
  const { isAdminProvinsi, role, kabupatenKotaId } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const organization = useMyOrganizationSummary();
  const existingEntity = organization.data;
  const [regionFilter, setRegionFilter] = useState("");
  const [search, setSearch] = useState("");
  const clubs = useVerifiedClubs(regionFilter || undefined);
  const pending = usePendingEntityVerifications("club", regionFilter || undefined);
  const registerClub = useRegisterClub();
  const verifyEntity = useVerifyEntity();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [regionId, setRegionId] = useState(kabupatenKotaId ?? "");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const isAdmin = isAdminProvinsi() || role === "admin_kab_kota";

  const filtered = (clubs.data ?? []).filter((club) => club.name.toLowerCase().includes(search.toLowerCase()) || (club.code ?? "").toLowerCase().includes(search.toLowerCase()));

  const submit = async () => {
    if (organization.isLoading || organization.isError) {
      toast.error("Status entitas belum dapat dipastikan. Muat ulang halaman sebelum mendaftar.");
      return;
    }
    if (existingEntity) {
      toast.error("Akun Anda sudah memiliki entitas terdaftar.");
      return;
    }
    if (!name.trim() || !/^[A-Z0-9][A-Z0-9-]{2,49}$/.test(code.trim().toUpperCase()) || !regionId) {
      toast.error("Lengkapi nama, wilayah, dan kode klub 3-50 karakter.");
      return;
    }
    try {
      await registerClub.mutateAsync({ name, code: code.trim().toUpperCase(), kabupaten_kota_id: regionId, address, phone, email });
      toast.success("Klub berhasil didaftarkan dan menunggu verifikasi.");
      setName(""); setCode(""); setAddress(""); setPhone(""); setEmail("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pendaftaran klub gagal.");
    }
  };

  return (
    <AppLayout title="Klub & Sekolah">
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div><h1 className="text-2xl font-semibold">Portal Klub</h1><p className="text-sm text-muted-foreground">Direktori, pendaftaran, dan verifikasi legalitas klub AFP Sulsel.</p></div>
        <Tabs defaultValue="directory">
          <TabsList className="grid h-auto w-full grid-cols-3">
            <TabsTrigger value="directory">Direktori</TabsTrigger><TabsTrigger value="register">Pendaftaran</TabsTrigger>{isAdmin && <TabsTrigger value="verify">Verifikasi</TabsTrigger>}
          </TabsList>
          <TabsContent value="directory" className="space-y-4">
            <div className="grid gap-3 md:grid-cols-[1fr_240px]">
              <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama atau kode klub" /></div>
              <Select value={regionFilter} onValueChange={setRegionFilter}><SelectTrigger><SelectValue placeholder="Semua kabupaten/kota" /></SelectTrigger><SelectContent>{regions.map((region) => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((club) => <Card key={club.id}><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-5 w-5 text-primary" />{club.name}</CardTitle></CardHeader><CardContent><div className="flex items-center justify-between gap-2"><Badge variant="secondary">{club.code ?? "Tanpa kode"}</Badge><Badge>Terverifikasi</Badge></div>{club.address && <p className="mt-3 text-sm text-muted-foreground">{club.address}</p>}</CardContent></Card>)}
              {!filtered.length && <p className="text-sm text-muted-foreground">Belum ada klub terverifikasi.</p>}
            </div>
          </TabsContent>
          <TabsContent value="register"><Card><CardHeader><CardTitle>Pendaftaran Klub Baru</CardTitle></CardHeader><CardContent className="space-y-4">
            {organization.isLoading && <p role="status" className="text-sm text-muted-foreground">Memeriksa status entitas...</p>}
            {organization.isError && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">Status entitas tidak dapat dipastikan. Pendaftaran dikunci; muat ulang halaman untuk mencoba kembali.</p>}
            {existingEntity && <div className="flex flex-col gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{existingEntity.entity_type === "club" ? `Klub Anda sudah terdaftar: ${existingEntity.name} - Kode: ${existingEntity.code ?? "belum tersedia"}.` : `Akun Anda sudah terhubung dengan entitas resmi: ${existingEntity.name}.`}</p><p className="text-sm text-muted-foreground">Pendaftaran entitas baru tidak tersedia untuk akun ini.</p></div><Link to="/my-organization"><Button variant="outline">Buka Dashboard Organisasi Saya</Button></Link></div>}
            <fieldset disabled={organization.isLoading || organization.isError || Boolean(existingEntity)} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label>Nama klub</Label><Input value={name} onChange={(event) => setName(event.target.value)} /></div>
            <div className="space-y-2"><Label>Kode klub unik</Label><Input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} /></div>
            <div className="space-y-2"><Label>Wilayah</Label><Select value={regionId} onValueChange={setRegionId}><SelectTrigger><SelectValue placeholder="Pilih wilayah" /></SelectTrigger><SelectContent>{regions.map((region) => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>Alamat</Label><Input value={address} onChange={(event) => setAddress(event.target.value)} /></div>
            <div className="space-y-2"><Label>Telepon</Label><Input value={phone} onChange={(event) => setPhone(event.target.value)} /></div>
            <div className="space-y-2"><Label>Email</Label><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
            <div className="md:col-span-2 flex justify-end"><Button onClick={() => void submit()} disabled={organization.isLoading || organization.isError || Boolean(existingEntity) || registerClub.isPending}>Daftarkan Klub</Button></div>
            </fieldset>
          </CardContent></Card></TabsContent>
          {isAdmin && <TabsContent value="verify" className="space-y-3">
            {(pending.data ?? []).map((club) => <Card key={club.id}><CardContent className="grid gap-3 pt-6 md:grid-cols-[1fr_1fr_auto_auto]"><div><p className="font-medium">{club.name}</p><p className="text-sm text-muted-foreground">{"code" in club ? club.code : ""}</p></div><Input value={notes[club.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [club.id]: event.target.value }))} placeholder="Catatan verifikasi" /><Button onClick={() => void verifyEntity.mutateAsync({ entityType: "club", entityId: club.id, isVerified: true, notes: notes[club.id] }).then(() => toast.success("Klub disetujui."))}>Setujui</Button><Button variant="destructive" onClick={() => void verifyEntity.mutateAsync({ entityType: "club", entityId: club.id, isVerified: false, notes: notes[club.id] }).then(() => toast.info("Penolakan dicatat."))}>Tolak</Button></CardContent></Card>)}
            {!pending.data?.length && <p className="text-sm text-muted-foreground">Tidak ada antrean verifikasi klub.</p>}
          </TabsContent>}
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/clubs/")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Klub Resmi - AFP Sulsel" },
    { name: "description", content: "Direktori, pendaftaran, dan verifikasi klub resmi AFP Sulsel." },
    { property: "og:title", content: "Klub Resmi - AFP Sulsel" },
    { property: "og:description", content: "Kelola direktori dan legalitas klub AFP Sulsel." },
    { property: "og:type", content: "website" },
  ] }),
  component: () => <ProtectedRoute requireProfileComplete><ClubsPage /></ProtectedRoute>,
});
