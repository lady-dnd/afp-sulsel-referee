import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, Building2, UsersRound } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { KeabsahanVerificationTable } from "@/components/player/KeabsahanVerificationTable";
import { PlayerRegistrationForm } from "@/components/player/PlayerRegistrationForm";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import type { PlayerRow } from "@/integrations/supabase/playerTypes";
import { useMyManagedEntities } from "@/hooks/useOrganizations";
import { useOrganizationSquad } from "@/hooks/useOrganizationSquad";
import {
  createPlayerPhotoSignedUrl,
  usePlayerIdentityCorrections,
  useReviewPlayerIdentityCorrection,
} from "@/hooks/usePlayers";
import { Link } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ResponsiveDataTable, type ResponsiveDataTableColumn } from "@/components/ui/responsive-data-table";

function PlayersPage() {
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const { schoolId, clubId, action } = Route.useSearch();
  const managedEntities = useMyManagedEntities();
  const organizationManager = role === "manajer_klub" || role === "official_sekolah";
  const isSchool = role === "official_sekolah";
  const isClub = role === "manajer_klub";
  const backPath = isSchool ? "/school-dashboard" : isClub ? "/club-dashboard" : "/";
  const backLabel = isSchool
    ? "Kembali ke Dashboard Sekolah"
    : isClub
      ? "Kembali ke Dashboard Klub"
      : "Kembali";
  const entityType = isSchool ? "school" : "club";
  const primaryEntity =
    managedEntities.data?.find(
      (entity) => entity.entity_type === entityType && entity.is_verified,
    ) ?? managedEntities.data?.[0];
  const targetEntityId = (isSchool ? schoolId : clubId) || primaryEntity?.entity_id;
  const targetEntity =
    managedEntities.data?.find(
      (entity) => entity.entity_type === entityType && entity.entity_id === targetEntityId,
    ) ?? primaryEntity;
  const squad = useOrganizationSquad(
    organizationManager ? entityType : undefined,
    targetEntityId,
    true,
  );
  const [isRegistering, setIsRegistering] = useState(action === "new");

  return (
    <AppLayout title="Pemain Futsal" eyebrow="Manajemen organisasi" description="Kelola skuad pemain, identitas, dan status keanggotaan.">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:py-7">
        <header className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <UsersRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Identitas & Keabsahan Pemain</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Kelola data dan keabsahan pemain grassroots.
            </p>
          </div>
        </header>
        {organizationManager ? (
          <div className="space-y-4">
            {isRegistering ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => setIsRegistering(false)}>
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Kembali ke Katalog Skuad
                </Button>
                <PlayerRegistrationForm
                  prefill={{
                    schoolId: isSchool ? targetEntityId : undefined,
                    clubId: !isSchool ? targetEntityId : undefined,
                  }}
                  onComplete={() => {
                    void queryClient.invalidateQueries({ queryKey: ["organization-squad"] });
                    toast.success(
                      isSchool
                        ? "Siswa binaan berhasil ditambahkan ke skuad resmi sekolah!"
                        : "Pemain binaan berhasil didaftarkan ke skuad klub!",
                    );
                    setIsRegistering(false);
                  }}
                />
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link to={backPath}>
                    <Button variant="ghost" size="sm">
                      <ArrowLeft className="mr-2 h-4 w-4" />
                      {backLabel}
                    </Button>
                  </Link>
                  <Button onClick={() => setIsRegistering(true)}>
                    <UsersRound className="mr-2 h-4 w-4" />+ Tambah Pemain Binaan
                  </Button>
                </div>
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold">Katalog Skuad Binaan</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {targetEntity?.name ?? "Entitas organisasi"}
                      </p>
                    </div>
                  </div>
                  <Badge variant={targetEntity?.is_verified ? "default" : "secondary"}>
                    <BadgeCheck className="mr-1 h-3.5 w-3.5" />
                    {targetEntity?.is_verified
                      ? "Legalitas terverifikasi"
                      : "Legalitas menunggu verifikasi"}
                  </Badge>
                </header>
                <ResponsiveDataTable
                  ariaLabel="Katalog skuad pemain binaan"
                  rows={squad.data ?? []}
                  getRowId={(player) => player.id}
                  isLoading={squad.isLoading}
                  isError={squad.isError}
                  errorMessage="Data skuad belum dapat dimuat. Coba muat ulang halaman."
                  emptyMessage="Belum ada pemain binaan. Daftarkan atlet pertama untuk membangun skuad resmi."
                  columns={[
                    { key: "name", label: "Pemain", className: "min-w-52", render: (player) => <div><p className="font-medium">{player.full_name}</p><p className="mt-1 text-xs text-muted-foreground">NIK {player.nik}</p></div> } satisfies ResponsiveDataTableColumn<PlayerRow>,
                    { key: "nisn", label: "NISN", render: (player) => <span>{player.nisn || "-"}</span> } satisfies ResponsiveDataTableColumn<PlayerRow>,
                    { key: "position", label: "Posisi", render: (player) => <span>{player.primary_position || "Belum diisi"}</span> } satisfies ResponsiveDataTableColumn<PlayerRow>,
                    { key: "status", label: "Status", render: (player) => <Badge variant={player.verification_status === "verified" ? "default" : player.verification_status === "rejected" ? "destructive" : "secondary"}>{player.verification_status === "verified" ? "Terverifikasi" : player.verification_status === "pending" ? (isSchool ? "Menunggu verifikasi siswa" : "Menunggu verifikasi") : player.verification_status === "rejected" ? "Ditolak" : "Ditangguhkan"}</Badge> } satisfies ResponsiveDataTableColumn<PlayerRow>,
                  ]}
                  renderMobileCard={(player) => (
                    <Card className="shadow-none"><CardContent className="p-4"><p className="font-semibold">{player.full_name}</p><p className="mt-1 text-xs text-muted-foreground">NIK {player.nik} - NISN {player.nisn || "-"}</p><p className="mt-2 text-sm text-muted-foreground">Posisi: {player.primary_position || "Belum diisi"}</p><div className="mt-3 grid grid-cols-2 gap-2"><Button size="sm" variant="outline" asChild><Link to={`/players/verify/${encodeURIComponent(player.barcode_value)}`}>Verifikasi</Link></Button><Button size="sm" variant="outline" asChild><Link to="/players/id-card">ID Card</Link></Button></div></CardContent></Card>
                  )}
                  rowActions={(player) => (
                    <><Button size="sm" variant="outline" asChild><Link to={`/players/verify/${encodeURIComponent(player.barcode_value)}`}>Verifikasi</Link></Button><Button size="sm" variant="outline" asChild><Link to="/players/id-card">ID Card</Link></Button></>
                  )}
                />
              </>
            )}
          </div>
        ) : role === "admin_provinsi" ? (
          <ProvinceIdentityReview />
        ) : (
          <KeabsahanVerificationTable />
        )}
      </div>
    </AppLayout>
  );
}

export const Route = createFileRoute("/players/")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    schoolId: typeof search.schoolId === "string" ? search.schoolId : undefined,
    clubId: typeof search.clubId === "string" ? search.clubId : undefined,
    action: search.action === "new" ? "new" : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Pemain Futsal - AFP Sulsel" },
      {
        name: "description",
        content: "Daftarkan pemain dan kelola verifikasi identitas AFP Sulsel.",
      },
      { property: "og:title", content: "Pemain Futsal - AFP Sulsel" },
      { property: "og:description", content: "Pendaftaran dan verifikasi pemain grassroots." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: () => (
    <ProtectedRoute
      requireRole={["admin_provinsi", "admin_kab_kota", "manajer_klub", "official_sekolah"]}
      requireProfileComplete
    >
      <PlayersPage />
    </ProtectedRoute>
  ),
});

function ProvinceIdentityReview() {
  const corrections = usePlayerIdentityCorrections(true);
  const review = useReviewPlayerIdentityCorrection();

  return (
    <Tabs defaultValue="verification">
      <TabsList scrollable>
        <TabsTrigger value="verification">Verifikasi Pemain</TabsTrigger>
        <TabsTrigger value="correction">Pengajuan Koreksi Identitas</TabsTrigger>
      </TabsList>
      <TabsContent value="verification" className="mt-4">
        <KeabsahanVerificationTable />
      </TabsContent>
      <TabsContent value="correction" className="mt-4">
        <Card>
          <CardContent className="overflow-x-auto p-0">
            {corrections.isLoading ? (
              <p className="p-6 text-sm text-muted-foreground">Memuat antrean koreksi identitas...</p>
            ) : corrections.isError ? (
              <p role="alert" className="p-6 text-sm text-destructive">Antrean koreksi tidak dapat dimuat.</p>
            ) : (corrections.data ?? []).length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">Tidak ada pengajuan koreksi yang menunggu.</p>
            ) : (
              <table className="w-full min-w-[760px] text-sm">
                <thead className="border-b text-left text-muted-foreground"><tr><th className="p-3">Pemain</th><th className="p-3">Alasan</th><th className="p-3">Nilai Usulan</th><th className="p-3">Aksi</th></tr></thead>
                <tbody>
                  {(corrections.data ?? []).map((item) => (
                    <tr key={item.id} className="border-b last:border-0">
                      <td className="p-3"><p className="font-medium">{item.player_id}</p><p className="text-xs text-muted-foreground">{item.entity_type} · {item.entity_id}</p></td>
                      <td className="p-3">{item.reason}</td>
                      <td className="p-3"><pre className="whitespace-pre-wrap text-xs">{JSON.stringify(item.proposed_values, null, 2)}</pre></td>
                      <td className="p-3"><div className="flex gap-2"><Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ requestId: item.id, status: "approved" }, { onSuccess: () => toast.success("Koreksi identitas disetujui."), onError: (error) => toast.error(error instanceof Error ? error.message : "Gagal menyetujui koreksi.") })}>Setujui</Button><Button size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate({ requestId: item.id, status: "rejected" }, { onSuccess: () => toast.success("Koreksi identitas ditolak."), onError: (error) => toast.error(error instanceof Error ? error.message : "Gagal menolak koreksi.") })}>Tolak</Button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}

function SquadPlayerRow({ player, isSchool }: { player: PlayerRow; isSchool: boolean }) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (player.photo_url) {
      void createPlayerPhotoSignedUrl(player.photo_url)
        .then((url) => {
          if (active) setPhotoUrl(url);
        })
        .catch(() => {
          if (active) setPhotoUrl(null);
        });
    } else {
      setPhotoUrl(null);
    }
    return () => {
      active = false;
    };
  }, [player.barcode_value, player.photo_url, player.verification_status]);

  const statusLabel = {
    verified: "Terverifikasi",
    pending: "Menunggu verifikasi",
    rejected: "Ditolak",
    suspended: "Ditangguhkan",
  }[player.verification_status];

  return (
    <div className="grid gap-3 p-4 sm:grid-cols-[48px_1fr_auto] sm:items-center">
      <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={`Foto ${player.full_name}`}
            className="h-full w-full object-cover"
            onError={() => setPhotoUrl(null)}
          />
        ) : (
          <UsersRound className="h-5 w-5 text-muted-foreground" />
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{player.full_name}</span>
        <span className="block text-sm text-muted-foreground">
          NIK {player.nik} · NISN {player.nisn ?? "-"} ·{" "}
          {player.primary_position ?? "Posisi belum diisi"}
        </span>
      </span>
      <Badge
        variant={
          player.verification_status === "verified"
            ? "default"
            : player.verification_status === "rejected"
              ? "destructive"
              : "secondary"
        }
      >
        {isSchool && player.verification_status === "pending"
          ? "Menunggu verifikasi siswa"
          : statusLabel}
      </Badge>
    </div>
  );
}
