import { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Loader2,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useKabupatenKotaList } from "@/hooks/useOrganization";
import {
  createPlayerDocumentSignedUrl,
  usePlayerDetails,
  usePlayerAdminDirectory,
  useReviewPlayer,
  useReviewPlayerDocument,
} from "@/hooks/usePlayers";
import type { PlayerRow } from "@/integrations/supabase/playerTypes";
import type { PlayerAcademicTier, PlayerVerificationStatus } from "@/lib/playerIdentity";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

const documentLabels: Record<string, string> = {
  akta_kelahiran: "Akta kelahiran",
  kartu_keluarga: "Kartu Keluarga",
  kia: "KIA",
  ijazah_sd: "Ijazah SD",
  ijazah_smp: "Ijazah SMP",
  rapor: "Rapor terakhir",
  ktm: "KTM mahasiswa",
};

const statusLabels: Record<PlayerVerificationStatus, string> = {
  pending: "Menunggu",
  verified: "Terverifikasi",
  rejected: "Ditolak",
  suspended: "Ditangguhkan",
};

function PlayerReviewDialog({
  player,
  onClose,
}: {
  player: PlayerRow | null;
  onClose: () => void;
}) {
  const playerId = player?.id ?? "";
  const { data: details, isLoading, isError } = usePlayerDetails(playerId);
  const reviewDocument = useReviewPlayerDocument();
  const reviewPlayer = useReviewPlayer();
  const [fileUrls, setFileUrls] = useState<Record<string, string>>({});
  const [documentNotes, setDocumentNotes] = useState<Record<string, string>>({});
  const [rejectionReason, setRejectionReason] = useState("");
  const [busyDocumentId, setBusyDocumentId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const docs = details?.documents ?? [];
    void Promise.all(
      docs.map(async (document) => {
        try {
          const signedUrl = await createPlayerDocumentSignedUrl(document.file_url);
          return [document.id, signedUrl] as const;
        } catch {
          return [document.id, ""] as const;
        }
      }),
    ).then((entries) => {
      if (active) setFileUrls(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [details?.documents]);

  const documentsByType = useMemo(() => {
    const grouped = new Map<string, NonNullable<typeof details>["documents"]>();
    for (const document of details?.documents ?? []) {
      grouped.set(document.document_type, [
        ...(grouped.get(document.document_type) ?? []),
        document,
      ]);
    }
    return grouped;
  }, [details?.documents]);

  const handleDocumentReview = async (documentId: string, isValid: boolean) => {
    const notes = documentNotes[documentId]?.trim() ?? "";
    if (!isValid && !notes) {
      toast.error("Tuliskan alasan penolakan dokumen.");
      return;
    }
    setBusyDocumentId(documentId);
    try {
      await reviewDocument.mutateAsync({
        playerId,
        documentId,
        isValid,
        notes: notes || undefined,
      });
      toast.success(isValid ? "Dokumen ditandai valid." : "Dokumen ditolak.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Status dokumen gagal disimpan.");
    } finally {
      setBusyDocumentId(null);
    }
  };

  const birthCertificateValid = (documentsByType.get("akta_kelahiran") ?? []).some(
    (document) => document.is_valid === true,
  );
  const familyIdentityValid = ["kartu_keluarga", "kia"].some((type) =>
    (documentsByType.get(type) ?? []).some((document) => document.is_valid === true),
  );
  const requiredProofsValid = birthCertificateValid && familyIdentityValid;

  const handlePlayerReview = async (status: "verified" | "rejected") => {
    if (status === "verified" && !requiredProofsValid) {
      toast.error("Tandai akta kelahiran dan Kartu Keluarga atau KIA sebagai valid terlebih dahulu.");
      return;
    }
    if (status === "rejected" && !rejectionReason.trim()) {
      toast.error("Tuliskan alasan penolakan pemain.");
      return;
    }
    try {
      await reviewPlayer.mutateAsync({ playerId, status, rejectionReason });
      toast.success(
        status === "verified"
          ? "Pemain disahkan dan identitasnya dikunci."
          : "Pendaftaran pemain ditolak.",
      );
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Keputusan verifikasi gagal disimpan.");
    }
  };

  return (
    <Dialog
      open={Boolean(player)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Detail dan verifikasi pemain</DialogTitle>
          <DialogDescription>
            Bandingkan dokumen sumber dengan identitas yang didaftarkan. NIK hanya ditampilkan untuk
            verifikator berwenang.
          </DialogDescription>
        </DialogHeader>
        {!player || isLoading ? (
          <Skeleton className="h-72 w-full" />
        ) : isError || !details?.player ? (
          <p className="text-sm text-destructive" role="alert">
            Detail pemain atau dokumen gagal dimuat.
          </p>
        ) : (
          <div className="space-y-5">
            <section
              className="grid gap-3 rounded-md border border-border p-4 sm:grid-cols-2"
              aria-label="Identitas pemain terdaftar"
            >
              <div>
                <p className="text-xs text-muted-foreground">Nama pemain</p>
                <p className="font-semibold">{details.player.full_name}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">NIK</p>
                <p className="font-mono font-medium">{details.player.nik}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Tempat, tanggal lahir</p>
                <p className="font-medium">
                  {details.player.birth_place}, {details.player.date_of_birth}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">NISN</p>
                <p className="font-mono font-medium">{details.player.nisn || "-"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Organisasi pendaftar</p>
                <p className="font-medium">
                  {details.registeredSchool?.name ?? details.registeredClub?.name ?? "Belum tercatat"}
                </p>
              </div>
            </section>

            <section className="grid gap-3 rounded-md border border-border p-4 sm:grid-cols-2" aria-label="Afiliasi klub aktif">
              <div>
                <p className="text-xs text-muted-foreground">Afiliasi Klub Aktif</p>
                {details.activeClub?.clubs ? (
                  <div className="mt-2 flex items-center gap-3">
                    {details.activeClub.clubs.logo_url ? (
                      <img src={details.activeClub.clubs.logo_url} alt={details.activeClub.clubs.name} className="h-10 w-10 rounded-md border border-border object-cover" />
                    ) : null}
                    <p className="font-semibold">{details.activeClub.clubs.name}</p>
                  </div>
                ) : (
                  <p className="mt-2 font-medium">Tidak terdaftar di klub (Pemain Sekolah Mandiri)</p>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Riwayat Pendidikan Terbaru</p>
                <p className="mt-2 font-medium">{details.academicHistory[0]?.institution_name ?? "Belum tersedia"}</p>
              </div>
            </section>

            <section className="space-y-3" aria-label="Perbandingan dokumen identitas">
              <h3 className="font-semibold">Akta dan identitas keluarga</h3>
              <div className="grid gap-4 md:grid-cols-2">
                {["akta_kelahiran", "kartu_keluarga", "kia"].map((documentType) => {
                  const document = documentsByType.get(documentType)?.[0];
                  const url = document ? fileUrls[document.id] : "";
                  return (
                    <div
                      key={documentType}
                      className="space-y-3 rounded-md border border-border p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{documentLabels[documentType]}</p>
                          <p className="text-xs text-muted-foreground">
                            {document?.document_number || "Nomor dokumen tidak dicantumkan"}
                          </p>
                        </div>
                        <span className="text-xs font-medium">
                          {document
                            ? document.is_valid === true
                              ? "Valid"
                              : document.is_valid === false
                                ? "Ditolak"
                                : "Belum diperiksa"
                            : "Belum diunggah"}
                        </span>
                      </div>
                      <div className="flex min-h-44 items-center justify-center overflow-hidden rounded-sm bg-muted/40">
                        {!document ? (
                          <p className="px-4 text-center text-sm text-muted-foreground">
                            Dokumen wajib belum tersedia.
                          </p>
                        ) : !url ? (
                          <p className="px-4 text-center text-sm text-muted-foreground">
                            Pratinjau privat belum dapat dimuat.
                          </p>
                        ) : document.file_url.toLowerCase().endsWith(".pdf") ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 text-sm text-primary underline"
                          >
                            <FileText className="h-4 w-4" />
                            Buka dokumen PDF
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <img
                            src={url}
                            alt={documentLabels[documentType]}
                            className="max-h-64 w-full object-contain"
                          />
                        )}
                      </div>
                      {document && (
                        <>
                          <Label htmlFor={`document-note-${document.id}`} className="text-xs">
                            Catatan verifikator
                          </Label>
                          <Textarea
                            id={`document-note-${document.id}`}
                            value={documentNotes[document.id] ?? document.notes ?? ""}
                            onChange={(event) =>
                              setDocumentNotes((current) => ({
                                ...current,
                                [document.id]: event.target.value,
                              }))
                            }
                            rows={2}
                            maxLength={500}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={
                                busyDocumentId === document.id || document.is_valid === true
                              }
                              onClick={() => void handleDocumentReview(document.id, true)}
                            >
                              {busyDocumentId === document.id ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              ) : (
                                <BadgeCheck className="mr-2 h-4 w-4" />
                              )}
                              Tandai valid
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-destructive"
                              disabled={
                                busyDocumentId === document.id || document.is_valid === false
                              }
                              onClick={() => void handleDocumentReview(document.id, false)}
                            >
                              <XCircle className="mr-2 h-4 w-4" />
                              Tolak dokumen
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3" aria-label="Riwayat akademik pemain">
              <h3 className="font-semibold">Riwayat pendidikan</h3>
              {details.academicHistory.map((study) => (
                <div
                  key={study.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border py-2 text-sm"
                >
                  <span className="font-medium">
                    {study.tier} · {study.institution_name}
                  </span>
                  <span className="text-muted-foreground">
                    {study.year_start}
                    {study.year_end ? `–${study.year_end}` : "–sekarang"} · {study.status}
                  </span>
                </div>
              ))}
              {!details.academicHistory.length && (
                <p className="text-sm text-muted-foreground">Riwayat pendidikan belum diisi.</p>
              )}
            </section>

            <section className="space-y-2 border-t border-border pt-4">
              <Label htmlFor="player-rejection-reason">Alasan penolakan pemain</Label>
              <Textarea
                id="player-rejection-reason"
                value={rejectionReason}
                onChange={(event) => setRejectionReason(event.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Wajib diisi jika pendaftaran ditolak"
              />
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  className="text-destructive"
                  disabled={reviewPlayer.isPending}
                  onClick={() => void handlePlayerReview("rejected")}
                >
                  Tolak pendaftaran
                </Button>
                <Button
                  disabled={reviewPlayer.isPending || !requiredProofsValid}
                  onClick={() => void handlePlayerReview("verified")}
                >
                  {reviewPlayer.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="mr-2 h-4 w-4" />
                  )}
                  Sahkan pemain · kunci usia
                </Button>
              </div>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function KeabsahanVerificationTable() {
  const { role, kabupatenKotaId } = useAuth();
  const { data: regions = [] } = useKabupatenKotaList();
  const [status, setStatus] = useState<PlayerVerificationStatus | "all">("all");
  const [regionId, setRegionId] = useState(
    role === "admin_provinsi" ? "all" : kabupatenKotaId ?? "all",
  );
  const [tier, setTier] = useState<PlayerAcademicTier | "all">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerRow | null>(null);
  const isProvinceAdmin = role === "admin_provinsi";
  const { data: directory, isLoading, isError } = usePlayerAdminDirectory({
    status,
    regionId: regionId === "all" ? undefined : regionId,
    tier: tier === "all" ? undefined : tier,
    search,
    page,
    pageSize: 50,
  });
  const players = directory?.items ?? [];
  const totalPlayers = directory?.total ?? 0;
  const pageCount = Math.ceil(totalPlayers / 50);
  const regionNames = useMemo(
    () => new Map(regions.map((region) => [region.id, region.name])),
    [regions],
  );

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle>Direktori pemain</CardTitle>
              <CardDescription className="mt-1">
                Telusuri seluruh status pemain dan periksa dokumen untuk verifikasi AFP/AFK.
              </CardDescription>
            </div>
            <span className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" />
              NIK hanya tampil untuk verifikator
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="player-status-filter">Status</Label>
              <Select
                value={status}
                onValueChange={(value) => {
                  setStatus(value as PlayerVerificationStatus | "all");
                  setPage(0);
                }}
              >
                <SelectTrigger id="player-status-filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua status</SelectItem>
                  {Object.entries(statusLabels).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="player-tier-filter">Jenjang</Label>
              <Select
                value={tier}
                onValueChange={(value) => {
                  setTier(value as PlayerAcademicTier | "all");
                  setPage(0);
                }}
              >
                <SelectTrigger id="player-tier-filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua jenjang</SelectItem>
                  <SelectItem value="SD">SD</SelectItem>
                  <SelectItem value="SMP">SMP</SelectItem>
                  <SelectItem value="SMA">SMA</SelectItem>
                  <SelectItem value="MAHASISWA">Mahasiswa</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="player-region-filter">Wilayah</Label>
              <Select
                value={isProvinceAdmin ? regionId : (kabupatenKotaId ?? "all")}
                onValueChange={(value) => {
                  setRegionId(value);
                  setPage(0);
                }}
                disabled={!isProvinceAdmin}
              >
                <SelectTrigger id="player-region-filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua wilayah</SelectItem>
                  {regions.map((region) => (
                    <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="player-search">Cari nama, nomor, atau NIK</Label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="player-search"
                  className="pl-9"
                  value={search}
                  placeholder="Nama, nomor pemain, atau NIK"
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(0);
                  }}
                />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-3 font-medium">Nomor pemain</th>
                  <th className="px-3 py-3 font-medium">Identitas</th>
                  <th className="px-3 py-3 font-medium">Wilayah</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr><td colSpan={5} className="p-4"><Skeleton className="h-9 w-full" /></td></tr>
                ) : isError ? (
                  <tr><td colSpan={5} className="p-5 text-center text-destructive">Data pemain gagal dimuat.</td></tr>
                ) : players.length ? players.map((player) => (
                  <tr key={player.id}>
                    <td className="px-3 py-3 font-mono text-xs">{player.player_id_number}</td>
                    <td className="px-3 py-3">
                      <p className="font-medium">{player.full_name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">Lahir {player.date_of_birth}</p>
                    </td>
                    <td className="px-3 py-3">{regionNames.get(player.kabupaten_kota_id) ?? "-"}</td>
                    <td className="px-3 py-3">
                      <span className="rounded-sm border border-border px-2 py-1 text-xs">{statusLabels[player.verification_status]}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => setSelectedPlayer(player)}>Lihat detail</Button>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Tidak ada pemain untuk filter ini.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-xs text-muted-foreground">
              {totalPlayers === 0 ? "Tidak ada pemain" : `Menampilkan ${page * 50 + 1}–${Math.min((page + 1) * 50, totalPlayers)} dari ${totalPlayers} pemain`}. Dokumen dibuka melalui URL bertanda tangan berumur 5 menit.
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" size="icon" variant="outline" aria-label="Halaman sebelumnya" title="Halaman sebelumnya" disabled={page === 0 || isLoading} onClick={() => setPage((current) => Math.max(0, current - 1))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="tabular-nums text-xs text-muted-foreground">{pageCount === 0 ? 0 : page + 1} / {pageCount}</span>
              <Button type="button" size="icon" variant="outline" aria-label="Halaman berikutnya" title="Halaman berikutnya" disabled={page + 1 >= pageCount || isLoading} onClick={() => setPage((current) => current + 1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      <PlayerReviewDialog player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />
    </>
  );
}
