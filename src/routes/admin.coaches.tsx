import { createFileRoute } from "@tanstack/react-router";
import { useDeferredValue, useState } from "react";
import { Eye, MessageCircle, Search, UsersRound } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import {
  useAdminCoachDirectory,
  type AdminCoachDirectoryItem,
  type AdminCoachDirectoryStatus,
} from "@/hooks/useAdminCoaches";
import { useKabupatenKotaList } from "@/hooks/useOrganization";

function normalizeWhatsAppNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits.startsWith("8") ? `62${digits}` : digits;
}

function CoachDetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{value || "Belum diisi"}</dd>
    </div>
  );
}

function AdminCoachesPage() {
  const { role, kabupatenKotaId } = useAuth();
  const isProvinceAdmin = role === "admin_provinsi";
  const [regionId, setRegionId] = useState("");
  const [status, setStatus] = useState<AdminCoachDirectoryStatus>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selectedCoach, setSelectedCoach] = useState<AdminCoachDirectoryItem | null>(null);
  const deferredSearch = useDeferredValue(search);
  const regions = useKabupatenKotaList();
  const directory = useAdminCoachDirectory({
    regionId: isProvinceAdmin ? regionId || undefined : undefined,
    status,
    search: deferredSearch,
    page,
    pageSize: 50,
  });
  const total = directory.data?.total ?? 0;
  const pageSize = directory.data?.limit ?? 50;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const lockedRegionName = regions.data?.find((region) => region.id === kabupatenKotaId)?.name;
  const selectedPhone = selectedCoach ? normalizeWhatsAppNumber(selectedCoach.phone) : "";

  return (
    <AppLayout title="Direktori Pelatih">
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <UsersRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Direktori Pelatih</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Pelatih terdaftar pada organisasi di wilayah kerja Anda.
              </p>
            </div>
          </div>
          <Badge variant="outline">
            {isProvinceAdmin ? "AFP Sulawesi Selatan" : (lockedRegionName ?? "Wilayah AFK")}
          </Badge>
        </header>

        <section
          aria-label="Filter direktori"
          className="grid gap-3 md:grid-cols-[minmax(16rem,1fr)_13rem_16rem]"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              placeholder="Cari nama, telepon, atau lisensi"
              aria-label="Cari pelatih"
              className="pl-9"
            />
          </div>
          <Select
            value={status}
            onValueChange={(value) => {
              setStatus(value as AdminCoachDirectoryStatus);
              setPage(0);
            }}
          >
            <SelectTrigger aria-label="Filter status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua status</SelectItem>
              <SelectItem value="active">Aktif</SelectItem>
              <SelectItem value="inactive">Tidak aktif</SelectItem>
            </SelectContent>
          </Select>
          {isProvinceAdmin ? (
            <Select
              value={regionId || "all"}
              onValueChange={(value) => {
                setRegionId(value === "all" ? "" : value);
                setPage(0);
              }}
            >
              <SelectTrigger aria-label="Filter kabupaten/kota">
                <SelectValue placeholder="Semua kabupaten/kota" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua kabupaten/kota</SelectItem>
                {regions.data?.map((region) => (
                  <SelectItem key={region.id} value={region.id}>
                    {region.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div className="flex min-h-10 items-center rounded-md border border-border px-3 text-sm text-muted-foreground">
              Wilayah terkunci: {lockedRegionName ?? "AFK Anda"}
            </div>
          )}
        </section>

        <div className="overflow-x-auto rounded-md border border-border">
          <Table aria-label="Daftar pelatih">
            <TableHeader>
              <TableRow>
                <TableHead>Pelatih</TableHead>
                <TableHead>Lisensi</TableHead>
                <TableHead>Organisasi</TableHead>
                <TableHead>Wilayah</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-44 text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {directory.isLoading ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    role="status"
                    className="h-24 text-center text-muted-foreground"
                  >
                    Memuat direktori pelatih...
                  </TableCell>
                </TableRow>
              ) : directory.isError ? (
                <TableRow>
                  <TableCell colSpan={6} role="alert" className="h-24 text-center text-destructive">
                    Direktori gagal dimuat. Periksa akses atau muat ulang halaman.
                  </TableCell>
                </TableRow>
              ) : directory.data?.items.length ? (
                directory.data.items.map((coach) => {
                  const whatsappNumber = normalizeWhatsAppNumber(coach.phone);
                  return (
                    <TableRow key={coach.id}>
                      <TableCell className="min-w-52">
                        <div className="font-medium">{coach.full_name}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{coach.phone}</div>
                      </TableCell>
                      <TableCell className="min-w-40">
                        <div>{coach.license_type || "Belum dicatat"}</div>
                        {coach.license_number && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            {coach.license_number}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="min-w-48">
                        {coach.organizations.join(", ") || "-"}
                      </TableCell>
                      <TableCell>{coach.regions.join(", ")}</TableCell>
                      <TableCell>
                        <Badge variant={coach.is_active ? "secondary" : "outline"}>
                          {coach.is_active ? "Aktif" : "Tidak aktif"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedCoach(coach)}
                            aria-label={`Lihat detail ${coach.full_name}`}
                          >
                            <Eye className="mr-2 h-4 w-4" />
                            Detail
                          </Button>
                          <Button
                            size="icon"
                            variant="outline"
                            aria-label={`WhatsApp ${coach.full_name}`}
                            title={`WhatsApp ${coach.full_name}`}
                            disabled={!whatsappNumber}
                            onClick={() =>
                              window.open(
                                `https://wa.me/${whatsappNumber}`,
                                "_blank",
                                "noopener,noreferrer",
                              )
                            }
                          >
                            <MessageCircle className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                    Belum ada pelatih untuk filter ini.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            {total
              ? `${page * pageSize + 1}-${Math.min((page + 1) * pageSize, total)} dari ${total} pelatih`
              : "0 pelatih"}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0 || directory.isFetching}
              onClick={() => setPage((current) => current - 1)}
            >
              Sebelumnya
            </Button>
            <span className="tabular-nums">
              Halaman {page + 1} dari {pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page + 1 >= pageCount || directory.isFetching}
              onClick={() => setPage((current) => current + 1)}
            >
              Berikutnya
            </Button>
          </div>
        </footer>
      </div>

      <Dialog
        open={Boolean(selectedCoach)}
        onOpenChange={(open) => !open && setSelectedCoach(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Detail pelatih</DialogTitle>
            <DialogDescription>
              Informasi pelatih pada organisasi di wilayah yang ditampilkan.
            </DialogDescription>
          </DialogHeader>
          {selectedCoach && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                <h2 className="text-base font-semibold">{selectedCoach.full_name}</h2>
                <Badge variant={selectedCoach.is_active ? "secondary" : "outline"}>
                  {selectedCoach.is_active ? "Aktif" : "Tidak aktif"}
                </Badge>
              </div>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                <CoachDetailField label="Telepon" value={selectedCoach.phone} />
                <CoachDetailField
                  label="Peran"
                  value={selectedCoach.roles
                    .map((item) => (item === "HEAD_COACH" ? "Pelatih kepala" : "Asisten pelatih"))
                    .join(", ")}
                />
                <CoachDetailField
                  label="Jenis lisensi"
                  value={selectedCoach.license_type ?? "Belum dicatat"}
                />
                <CoachDetailField
                  label="Nomor lisensi"
                  value={selectedCoach.license_number ?? "Belum dicatat"}
                />
                <CoachDetailField
                  label="Organisasi"
                  value={selectedCoach.organizations.join(", ")}
                />
                <CoachDetailField label="Kabupaten/Kota" value={selectedCoach.regions.join(", ")} />
              </dl>
              {selectedPhone && (
                <Button asChild>
                  <a href={`https://wa.me/${selectedPhone}`} target="_blank" rel="noreferrer">
                    <MessageCircle className="mr-2 h-4 w-4" />
                    Hubungi via WhatsApp
                  </a>
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

export const Route = createFileRoute("/admin/coaches")({
  ssr: false,
  head: () => ({ meta: [{ title: "Direktori Pelatih - AFP Sulsel" }] }),
  component: () => (
    <ProtectedRoute requireRole={["admin_provinsi", "admin_kab_kota"]} requireProfileComplete>
      <AdminCoachesPage />
    </ProtectedRoute>
  ),
});
