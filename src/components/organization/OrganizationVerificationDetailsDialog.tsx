import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useOrganizationVerificationDocument,
  useOrganizationVerificationHistory,
  type OrganizationVerificationItem,
} from "@/hooks/useOrganizations";
import { useSignedUrl } from "@/hooks/useSignedUrl";

interface OrganizationVerificationDetailsDialogProps {
  item: OrganizationVerificationItem | null;
  entityType: "school" | "club";
  regionName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function DetailField({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{value?.trim() || "Belum diisi"}</dd>
    </div>
  );
}

export function OrganizationVerificationDetailsDialog({
  item,
  entityType,
  regionName,
  open,
  onOpenChange,
}: OrganizationVerificationDetailsDialogProps) {
    const verificationDocumentPath = useOrganizationVerificationDocument(entityType, item?.id);
    const verificationDocument = useSignedUrl(verificationDocumentPath.data ?? null, "organization-verification");
    const verificationHistory = useOrganizationVerificationHistory(entityType, item?.id);

  if (!item) return null;

  const entityLabel = entityType === "school" ? "Sekolah" : "Klub";
  const identifier = entityType === "school" ? item.npsn : item.code;
  const identifierLabel = entityType === "school" ? "NPSN" : "Kode klub";
  const createdAt = new Date(item.created_at);
  const createdAtLabel = Number.isNaN(createdAt.getTime())
    ? "Tanggal tidak tersedia"
    : new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(createdAt);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Detail {entityLabel}</DialogTitle>
          <DialogDescription>Informasi pendaftaran untuk pemeriksaan verifikasi.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <h3 className="text-base font-semibold">{item.name}</h3>
            <Badge variant={item.verification_status === "rejected" ? "destructive" : "secondary"}>
              {item.verification_status === "rejected" ? "Ditolak" : "Menunggu verifikasi"}
            </Badge>
          </div>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <DetailField label={identifierLabel} value={identifier} />
            <DetailField label="Kabupaten/Kota" value={regionName ?? item.kabupaten_kota_id} />
            <DetailField label="Alamat" value={item.address} />
            <DetailField label="Telepon" value={item.phone} />
            <DetailField label="Email" value={item.email} />
            <DetailField label="Didaftarkan" value={createdAtLabel} />
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">Dokumen pendukung</dt>
              <dd className="break-words text-sm">
                {verificationDocumentPath.isLoading || verificationDocument.isLoading
                  ? "Memuat dokumen..."
                  : verificationDocumentPath.isError || verificationDocument.isError
                    ? "Dokumen tidak dapat dibuka saat ini."
                  : verificationDocument.data
                    ? <a className="text-primary underline" href={verificationDocument.data} target="_blank" rel="noreferrer">Buka dokumen privat</a>
                    : "Belum ada dokumen terlampir"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <DetailField label="Catatan verifikasi" value={item.verification_notes} />
            </div>
          </dl>
          <section className="border-t pt-4">
            <h3 className="text-sm font-semibold">Riwayat Keputusan</h3>
            {verificationHistory.isError && <p role="alert" className="mt-2 text-sm text-destructive">Riwayat tidak dapat dimuat.</p>}
            <ol className="mt-2 space-y-3">
              {(verificationHistory.data ?? []).map((entry) => {
                const action = entry.action === "organization_verification_rejected"
                  ? "Ditolak"
                  : entry.action === "organization_verification_approved"
                    ? "Disetujui"
                  : entry.action === "organization_verification_resubmitted"
                    ? "Diajukan ulang"
                    : entry.action === "organization_verification_requeued"
                      ? "Dikembalikan ke antrean"
                      : entry.action === "organization_verification_submitted"
                        ? "Didaftarkan"
                        : entry.action === "organization_verification_snapshot"
                          ? "Status awal"
                          : "Status diperbarui";
                const reason = entry.new_data?.verification_notes ?? entry.old_data?.verification_notes;
                return (
                  <li key={entry.id} className="border-l-2 border-border pl-3 text-sm">
                    <p className="font-medium">{action}</p>
                    <p className="text-xs text-muted-foreground">{new Date(entry.created_at).toLocaleString("id-ID")}</p>
                    {typeof reason === "string" && reason && <p className="mt-1">Catatan: {reason}</p>}
                  </li>
                );
              })}
            </ol>
            {!verificationHistory.isLoading && !verificationHistory.isError && !verificationHistory.data?.length && (
              <p className="mt-2 text-sm text-muted-foreground">Belum ada riwayat keputusan.</p>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}