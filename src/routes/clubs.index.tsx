import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Eye, Search } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@/lib/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import { useOrganizationVerifications, useVerifiedClubs, useVerifyEntity, type OrganizationVerificationQueueStatus, type OrganizationVerificationStatus } from "@/hooks/useOrganizations";
import { OrganizationVerificationDetailsDialog } from "@/components/organization/OrganizationVerificationDetailsDialog";
import { OrganizationDirectoryTable, type OrganizationDirectoryItem } from "@/components/organization/OrganizationDirectoryTable";
import type { OrganizationVerificationItem } from "@/hooks/useOrganizations";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";

function ClubsPage() {
  const { isAdminProvinsi, role, kabupatenKotaId } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const [regionFilter, setRegionFilter] = useState(
    role === "admin_kab_kota" ? kabupatenKotaId ?? "" : "",
  );
  const [search, setSearch] = useState("");
  const [verificationStatus, setVerificationStatus] = useState<OrganizationVerificationQueueStatus>("pending");
  const clubs = useVerifiedClubs(regionFilter || undefined);
  const verifications = useOrganizationVerifications("club", verificationStatus, regionFilter || undefined);
  const verifyEntity = useVerifyEntity();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [selectedVerification, setSelectedVerification] = useState<OrganizationVerificationItem | null>(null);
  const isAdmin = isAdminProvinsi() || role === "admin_kab_kota";

  const handleVerification = async (entityId: string, status: OrganizationVerificationStatus) => {
    const verificationNotes = status === "rejected" ? (notes[entityId] ?? "").trim() : undefined;
    if (status === "rejected" && !verificationNotes) {
      toast.error("Masukkan alasan yang perlu diperbaiki sebelum menolak klub.");
      return;
    }
    if (verificationNotes && verificationNotes.length > 1000) {
      toast.error("Catatan verifikasi maksimal 1000 karakter.");
      return;
    }
    try {
      await verifyEntity.mutateAsync({ entityType: "club", entityId, status, notes: verificationNotes });
      toast.success(status === "verified" ? "Klub disetujui." : status === "rejected" ? "Klub ditolak." : "Klub dikembalikan ke antrean.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Keputusan klub gagal disimpan.");
    }
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = (clubs.data ?? []).filter((club) => club.name.toLowerCase().includes(normalizedSearch) || (club.code ?? "").toLowerCase().includes(normalizedSearch));
  const directoryItems: OrganizationDirectoryItem[] = filtered.map((club) => ({
    id: club.id,
    name: club.name,
    identifier: club.code,
    regionId: club.kabupaten_kota_id,
    address: club.address,
    phone: club.phone,
    email: club.email,
    createdAt: club.created_at,
  }));
  const regionNames = new Map(regions.map((region) => [region.id, region.name]));
  const lockedRegionName = regions.find((region) => region.id === kabupatenKotaId)?.name;

  return (
    <AppLayout title="Klub & Sekolah" eyebrow="Direktori organisasi" description="Kelola klub, sekolah, dan organisasi futsal.">
      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-2xl font-semibold">Portal Klub</h1><p className="text-sm text-muted-foreground">Direktori klub resmi terverifikasi AFP Sulsel.</p></div>
          <span className="inline-flex rounded-md border border-border px-3 py-2 text-xs text-muted-foreground">
            {role === "admin_kab_kota" ? `Wilayah AFK: ${lockedRegionName ?? "Belum diatur"}` : "AFP Sulawesi Selatan"}
          </span>
        </div>
        <Tabs defaultValue="directory">
          <TabsList className={`grid h-auto w-full ${isAdmin ? "grid-cols-2" : "grid-cols-1"}`}>
            <TabsTrigger value="directory">Direktori</TabsTrigger>{isAdmin && <TabsTrigger value="verify">Verifikasi</TabsTrigger>}
          </TabsList>
          <TabsContent value="directory" className="space-y-4">
            <Card><CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">{role === "manajer_klub" ? "Kelola profil resmi, legalitas, dan skuad binaan klub Anda di Dashboard Klub" : "Ingin mendaftarkan Klub Futsal Anda ke AFK/AFP Sulsel? Masuk atau daftar akun sebagai Manajer Klub."}</p>
              {role === "manajer_klub" ? <Link to="/club-dashboard"><Button variant="outline">Dashboard Klub</Button></Link> : <Link to="/login"><Button variant="outline">Masuk atau daftar</Button></Link>}
            </CardContent></Card>
            <div className="grid gap-3 md:grid-cols-[1fr_240px]">
              <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama atau kode klub" /></div>
              <Select value={role === "admin_kab_kota" ? (kabupatenKotaId ?? "") : regionFilter} onValueChange={setRegionFilter} disabled={role === "admin_kab_kota"}><SelectTrigger><SelectValue placeholder="Semua kabupaten/kota" /></SelectTrigger><SelectContent>{regions.map((region) => <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>)}</SelectContent></Select>
            </div>
            <OrganizationDirectoryTable
              entityLabel="Klub"
              identifierLabel="Kode klub"
              items={directoryItems}
              regionNames={regionNames}
              isLoading={clubs.isLoading}
              isError={clubs.isError}
              emptyMessage={normalizedSearch ? "Tidak ada klub yang sesuai dengan pencarian." : "Belum ada klub terverifikasi di wilayah ini."}
            />
          </TabsContent>
          {isAdmin && <TabsContent value="verify" className="space-y-3">
            <Tabs value={verificationStatus} onValueChange={(value) => setVerificationStatus(value as OrganizationVerificationQueueStatus)}>
              <TabsList>
                <TabsTrigger value="pending">Menunggu</TabsTrigger>
                <TabsTrigger value="rejected">Ditolak</TabsTrigger>
              </TabsList>
              {(["pending", "rejected"] as const).map((status) => <TabsContent key={status} value={status} className="space-y-3">
                <ResponsiveDataTable
                  ariaLabel="Antrean verifikasi klub"
                  rows={verifications.data ?? []}
                  getRowId={(club) => club.id}
                  isLoading={verifications.isLoading}
                  isError={verifications.isError}
                  errorMessage="Antrean verifikasi klub gagal dimuat."
                  emptyMessage={status === "pending" ? "Tidak ada klub menunggu verifikasi." : "Tidak ada klub yang ditolak."}
                  columns={[
                    { key: "club", label: "Klub", className: "min-w-52", render: (club) => <div><p className="font-medium">{club.name}</p><p className="text-xs text-muted-foreground">{club.code ?? "Kode klub belum tersedia"}</p></div> } satisfies ResponsiveDataTableColumn<OrganizationVerificationItem>,
                    { key: "region", label: "Wilayah", render: (club) => <span>{regions.find((region) => region.id === club.kabupaten_kota_id)?.name || "-"}</span> } satisfies ResponsiveDataTableColumn<OrganizationVerificationItem>,
                    { key: "notes", label: "Catatan", className: "min-w-56", render: (club) => <Textarea aria-label={`Catatan verifikasi ${club.name}`} maxLength={1000} value={notes[club.id] ?? club.verification_notes ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [club.id]: event.target.value }))} placeholder="Alasan penolakan (wajib saat menolak)" /> } satisfies ResponsiveDataTableColumn<OrganizationVerificationItem>,
                    { key: "status", label: "Status", render: () => <span className="text-sm">{status === "pending" ? "Menunggu" : "Ditolak"}</span> } satisfies ResponsiveDataTableColumn<OrganizationVerificationItem>,
                  ]}
                  renderMobileCard={(club) => (
                    <Card className="shadow-none"><CardContent className="space-y-3 p-4"><div><p className="font-semibold">{club.name}</p><p className="text-xs text-muted-foreground">{club.code ?? "Kode klub belum tersedia"}</p></div><p className="text-sm text-muted-foreground">{regions.find((region) => region.id === club.kabupaten_kota_id)?.name || "Wilayah belum tersedia"}</p><Textarea aria-label={`Catatan verifikasi ${club.name}`} maxLength={1000} value={notes[club.id] ?? club.verification_notes ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [club.id]: event.target.value }))} placeholder="Alasan penolakan (wajib saat menolak)" /><div className="grid grid-cols-2 gap-2"><Button size="sm" variant="outline" onClick={() => setSelectedVerification(club)}><Eye className="mr-1 h-4 w-4" />Detail</Button><Button size="sm" disabled={verifyEntity.isPending} onClick={() => void handleVerification(club.id, "verified")}>Setujui</Button><Button size="sm" variant={status === "pending" ? "destructive" : "outline"} className="col-span-2" disabled={verifyEntity.isPending} onClick={() => void handleVerification(club.id, status === "pending" ? "rejected" : "pending")}>{status === "pending" ? "Tolak" : "Kembalikan ke antrean"}</Button></div></CardContent></Card>
                  )}
                  rowActions={(club) => (
                    <><Button size="sm" variant="outline" onClick={() => setSelectedVerification(club)}><Eye className="mr-1 h-4 w-4" />Detail</Button><Button size="sm" disabled={verifyEntity.isPending} onClick={() => void handleVerification(club.id, "verified")}>Setujui</Button><Button size="sm" variant={status === "pending" ? "destructive" : "outline"} disabled={verifyEntity.isPending} onClick={() => void handleVerification(club.id, status === "pending" ? "rejected" : "pending")}>{status === "pending" ? "Tolak" : "Kembalikan ke antrean"}</Button></>
                  )}
                />
              </TabsContent>)}
            </Tabs>
          </TabsContent>}
        </Tabs>
        <OrganizationVerificationDetailsDialog
          item={selectedVerification}
          entityType="club"
          regionName={regions.find((region) => region.id === selectedVerification?.kabupaten_kota_id)?.name}
          open={Boolean(selectedVerification)}
          onOpenChange={(open) => {
            if (!open) setSelectedVerification(null);
          }}
        />
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/clubs/")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Klub Resmi - AFP Sulsel" },
    { name: "description", content: "Direktori klub resmi terverifikasi AFP Sulsel." },
    { property: "og:title", content: "Klub Resmi - AFP Sulsel" },
    { property: "og:description", content: "Kelola direktori dan legalitas klub AFP Sulsel." },
    { property: "og:type", content: "website" },
  ] }),
  component: ClubsPage,
});
