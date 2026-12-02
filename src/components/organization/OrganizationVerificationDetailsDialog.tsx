import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { OrganizationVerificationItem } from "@/hooks/useOrganizations";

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
              <DetailField label="Catatan verifikasi" value={item.verification_notes} />
            </div>
          </dl>
        </div>
      </DialogContent>
    </Dialog>
  );
}