import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useState } from "react";
import { LoaderCircle, School, Search } from "lucide-react";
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
import { usePendingEntityVerifications, useRegisterSchool, useVerifiedSchools, useVerifyEntity } from "@/hooks/useOrganizations";
import {
  findUniqueSchoolByNpsn,
  getSchoolRegistrationFields,
  isSchoolInSulsel,
  searchSchoolsSulsel,
  type KemdikbudSchoolItem,
} from "@/lib/npsnService";

function SchoolsPage() {
  const { isAdminProvinsi, role, kabupatenKotaId } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const organization = useMyOrganizationSummary();
  const existingEntity = organization.data;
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
  const [schoolSearch, setSchoolSearch] = useState("");
  const [schoolResults, setSchoolResults] = useState<KemdikbudSchoolItem[]>([]);
  const [isSearchingSchools, setIsSearchingSchools] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const isAdmin = isAdminProvinsi() || role === "admin_kab_kota";

  const filtered = (schools.data ?? []).filter((school) => school.name.toLowerCase().includes(search.toLowerCase()) || (school.npsn ?? "").includes(search));

  const submit = async () => {
    if (organization.isLoading || organization.isError) {
      toast.error("Status entitas belum dapat dipastikan. Muat ulang halaman sebelum mendaftar.");
      return;
    }
    if (existingEntity) {
      toast.error("Akun Anda sudah memiliki entitas terdaftar.");
      return;
    }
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

  const selectSchool = (school: KemdikbudSchoolItem) => {
    const fields = getSchoolRegistrationFields(school, regions);
    setNpsn(fields.npsn);
    setName(fields.name);
    setAddress(fields.address);
    setTier(fields.tier);
    setRegionId(fields.regionId);
    setSchoolSearch("");
    setSchoolResults([]);
    setIsSearchingSchools(false);
    toast.info("Data sekolah dari Kemdikbud berhasil dimuat. Silakan periksa kelengkapan kontak.");
  };

  const handleSchoolSearchResults = useEffectEvent((query: string, results: KemdikbudSchoolItem[]) => {
    const exactSchool = findUniqueSchoolByNpsn(query, results);
    if (exactSchool && isSchoolInSulsel(exactSchool, regions)) {
      selectSchool(exactSchool);
      return;
    }
    setSchoolResults(results);
    setIsSearchingSchools(false);
  });

  useEffect(() => {
    const query = schoolSearch.trim();
    if (query.length < 3 && !/^\d{8}$/.test(query)) {
      setSchoolResults([]);
      setIsSearchingSchools(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => {
      setIsSearchingSchools(true);
      void searchSchoolsSulsel(query, controller.signal).then((results) => {
        if (active) handleSchoolSearchResults(query, results);
      });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  // Effect Events are intentionally omitted from the dependency list.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolSearch]);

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
          <TabsContent value="register"><Card><CardHeader><CardTitle>Pendaftaran Sekolah Baru</CardTitle></CardHeader><CardContent className="space-y-4">
            {organization.isLoading && <p role="status" className="text-sm text-muted-foreground">Memeriksa status entitas...</p>}
            {organization.isError && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">Status entitas tidak dapat dipastikan. Pendaftaran dikunci; muat ulang halaman untuk mencoba kembali.</p>}
            {existingEntity && <div className="flex flex-col gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">Akun Anda sudah terhubung dengan entitas resmi: {existingEntity.name} ({existingEntity.npsn ?? existingEntity.code ?? "kode belum tersedia"}).</p><p className="text-sm text-muted-foreground">Anda tidak perlu mendaftarkan entitas baru.</p></div><Link to="/school-dashboard"><Button variant="outline">Buka Dashboard Sekolah Saya</Button></Link></div>}
            <fieldset disabled={organization.isLoading || organization.isError || Boolean(existingEntity)} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2"><Label htmlFor="school-search">Cari sekolah resmi</Label><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="school-search" className="pl-9" value={schoolSearch} onChange={(event) => setSchoolSearch(event.target.value)} placeholder="Ketik 8 digit NPSN atau nama sekolah (contoh: 40312010 atau SMAN 1 Makassar)..." aria-controls="school-search-results" />{isSearchingSchools && <LoaderCircle className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" />}</div>
              {(schoolResults.length > 0 || (schoolSearch.trim().length >= 3 && !isSearchingSchools)) && <div id="school-search-results" role="listbox" className="max-h-60 overflow-y-auto rounded-md border border-border bg-background">{schoolResults.length ? schoolResults.map((school) => <button key={school.npsn} type="button" role="option" aria-selected="false" onClick={() => selectSchool(school)} className="flex w-full flex-col gap-1 border-b border-border p-3 text-left last:border-0 hover:bg-muted"><span className="font-medium">{school.nama}</span><span className="text-xs text-muted-foreground">NPSN {school.npsn} · {school.bentuk || "Jenjang tidak tersedia"} · {school.kabupaten_kota ?? "Wilayah tidak tersedia"}</span></button>) : <p className="p-3 text-sm text-muted-foreground">Tidak ada hasil. Data sekolah dapat diisi secara manual.</p>}</div>}
            </div>
            <div className="space-y-2"><Label>NPSN resmi</Label><Input inputMode="numeric" maxLength={8} value={npsn} onChange={(event) => setNpsn(event.target.value.replace(/\D/g, ""))} /></div>
            <div className="space-y-2"><Label>Nama sekolah</Label><Input value={name} onChange={(event) => setName(event.target.value)} /></div>
            <div className="space-y-2"><Label>Jenjang</Label><Select value={tier} onValueChange={setTier}><SelectTrigger><SelectValue placeholder="Pilih jenjang" /></SelectTrigger><SelectContent><SelectItem value="SD">SD</SelectItem><SelectItem value="SMP">SMP</SelectItem><SelectItem value="SMA">SMA</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label>Wilayah</Label><Select value={regionId} onValueChange={setRegionId}><SelectTrigger><SelectValue placeholder="Pilih wilayah" /></SelectTrigger><SelectContent>{regions.map((region) => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>Alamat</Label><Input value={address} onChange={(event) => setAddress(event.target.value)} /></div>
            <div className="space-y-2"><Label>Surat tugas pembina / kontak</Label><Input value={phone} onChange={(event) => setPhone(event.target.value)} /></div>
            <div className="space-y-2 md:col-span-2"><Label>Email</Label><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
            <div className="md:col-span-2 flex justify-end"><Button onClick={() => void submit()} disabled={organization.isLoading || organization.isError || Boolean(existingEntity) || registerSchool.isPending}>Daftarkan Sekolah</Button></div>
            </fieldset>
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
