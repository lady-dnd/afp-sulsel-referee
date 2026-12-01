import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { School, Search } from "lucide-react";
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
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { usePendingEntityVerifications, useRegisterSchool, useVerifiedSchools, useVerifyEntity } from "@/hooks/useOrganizations";

function SchoolsPage() {
  const { isAdminProvinsi, role, kabupatenKotaId } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const [regionFilter, setRegionFilter] = useState("");
  const [search, setSearch] = useState("");
  const schools = useVerifiedSchools(regionFilter || undefined);
  const pending = usePendingEntityVerifications("school", regionFilter || undefined);
  const registerSchool = useRegisterSchool();
  const verifyEntity = useVerifyEntity();
  const [name, setName] = useState("");
  const [npsn, setNpsn] = useState("");
  const [tier, setTier] = useState("");
  const [regionId, setRegionId] = useState(kabupatenKotaId ?? "");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const isAdmin = isAdminProvinsi() || role === "admin_kab_kota";

  const filtered = (schools.data ?? []).filter((school) => school.name.toLowerCase().includes(search.toLowerCase()) || (school.npsn ?? "").includes(search));

  const submit = async () => {
    if (!name.trim() || !/^\d{8}$/.test(npsn) || !regionId || !tier) {
      toast.error("Lengkapi nama, jenjang, wilayah, dan NPSN 8 digit.");
      return;
    }
    try {
      await registerSchool.mutateAsync({ name, npsn, kabupaten_kota_id: regionId, address, phone, email });
      toast.success("Sekolah berhasil didaftarkan dan menunggu verifikasi.");
      setName(""); setNpsn(""); setAddress(""); setPhone(""); setEmail("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Pendaftaran sekolah gagal.");
    }
  };

  return (
    <AppLayout title="Sekolah & Akademi">
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div><h1 className="text-2xl font-semibold">Sekolah & Akademi Binaan</h1><p className="text-sm text-muted-foreground">Direktori, pendaftaran, dan verifikasi sekolah AFP Sulsel.</p></div>
        <Tabs defaultValue="directory">
          <TabsList className="grid h-auto w-full grid-cols-3"><TabsTrigger value="directory">Direktori</TabsTrigger><TabsTrigger value="register">Pendaftaran</TabsTrigger>{isAdmin && <TabsTrigger value="verify">Verifikasi</TabsTrigger>}</TabsList>
          <TabsContent value="directory" className="space-y-4">
            <div className="grid gap-3 md:grid-cols-[1fr_240px]"><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama atau NPSN" /></div><Select value={regionFilter} onValueChange={setRegionFilter}><SelectTrigger><SelectValue placeholder="Semua kabupaten/kota" /></SelectTrigger><SelectContent>{regions.map((region) => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{filtered.map((school) => <Card key={school.id}><CardHeader><CardTitle className="flex items-center gap-2 text-base"><School className="h-5 w-5 text-primary" />{school.name}</CardTitle></CardHeader><CardContent><div className="flex items-center justify-between gap-2"><Badge variant="secondary">NPSN {school.npsn ?? "-"}</Badge><Badge>Terverifikasi</Badge></div>{school.address && <p className="mt-3 text-sm text-muted-foreground">{school.address}</p>}</CardContent></Card>)}</div>
          </TabsContent>
          <TabsContent value="register"><Card><CardHeader><CardTitle>Pendaftaran Sekolah Baru</CardTitle></CardHeader><CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label>NPSN resmi</Label><Input inputMode="numeric" maxLength={8} value={npsn} onChange={(event) => setNpsn(event.target.value.replace(/\D/g, ""))} /></div>
            <div className="space-y-2"><Label>Nama sekolah</Label><Input value={name} onChange={(event) => setName(event.target.value)} /></div>
            <div className="space-y-2"><Label>Jenjang</Label><Select value={tier} onValueChange={setTier}><SelectTrigger><SelectValue placeholder="Pilih jenjang" /></SelectTrigger><SelectContent><SelectItem value="SD">SD</SelectItem><SelectItem value="SMP">SMP</SelectItem><SelectItem value="SMA">SMA</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label>Wilayah</Label><Select value={regionId} onValueChange={setRegionId}><SelectTrigger><SelectValue placeholder="Pilih wilayah" /></SelectTrigger><SelectContent>{regions.map((region) => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>Alamat</Label><Input value={address} onChange={(event) => setAddress(event.target.value)} /></div>
            <div className="space-y-2"><Label>Surat tugas pembina / kontak</Label><Input value={phone} onChange={(event) => setPhone(event.target.value)} /></div>
            <div className="space-y-2 md:col-span-2"><Label>Email</Label><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
            <div className="md:col-span-2 flex justify-end"><Button onClick={() => void submit()} disabled={registerSchool.isPending}>Daftarkan Sekolah</Button></div>
          </CardContent></Card></TabsContent>
          {isAdmin && <TabsContent value="verify" className="space-y-3">{(pending.data ?? []).map((school) => <Card key={school.id}><CardContent className="grid gap-3 pt-6 md:grid-cols-[1fr_1fr_auto_auto]"><div><p className="font-medium">{school.name}</p><p className="text-sm text-muted-foreground">{"npsn" in school ? school.npsn : ""}</p></div><Input value={notes[school.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [school.id]: event.target.value }))} placeholder="Catatan verifikasi" /><Button onClick={() => void verifyEntity.mutateAsync({ entityType: "school", entityId: school.id, isVerified: true, notes: notes[school.id] }).then(() => toast.success("Sekolah disetujui."))}>Setujui</Button><Button variant="destructive" onClick={() => void verifyEntity.mutateAsync({ entityType: "school", entityId: school.id, isVerified: false, notes: notes[school.id] }).then(() => toast.info("Penolakan dicatat."))}>Tolak</Button></CardContent></Card>)}{!pending.data?.length && <p className="text-sm text-muted-foreground">Tidak ada antrean verifikasi sekolah.</p>}</TabsContent>}
        </Tabs>
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/schools/")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Sekolah & Akademi - AFP Sulsel" },
    { name: "description", content: "Direktori, pendaftaran, dan verifikasi sekolah serta akademi binaan AFP Sulsel." },
    { property: "og:title", content: "Sekolah & Akademi - AFP Sulsel" },
    { property: "og:description", content: "Kelola direktori dan legalitas sekolah binaan AFP Sulsel." },
    { property: "og:type", content: "website" },
  ] }),
  component: () => <ProtectedRoute requireProfileComplete><SchoolsPage /></ProtectedRoute>,
});
