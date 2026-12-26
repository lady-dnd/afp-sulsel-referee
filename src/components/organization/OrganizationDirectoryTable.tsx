import { useState } from "react";
import { Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export interface OrganizationDirectoryItem {
  id: string;
  name: string;
  identifier: string | null;
  regionId: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  createdAt: string;
}

interface OrganizationDirectoryTableProps {
  entityLabel: "Sekolah" | "Klub";
  identifierLabel: "NPSN" | "Kode klub";
  items: OrganizationDirectoryItem[];
  regionNames: Map<string, string>;
  isLoading: boolean;
  isError: boolean;
  emptyMessage: string;
}

function DetailField({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{value?.trim() || "Belum diisi"}</dd>
    </div>
  );
}

export function OrganizationDirectoryTable({
  entityLabel,
  identifierLabel,
  items,
  regionNames,
  isLoading,
  isError,
  emptyMessage,
}: OrganizationDirectoryTableProps) {
  const [selectedItem, setSelectedItem] = useState<OrganizationDirectoryItem | null>(null);
  const createdAt = selectedItem ? new Date(selectedItem.createdAt) : null;
  const createdAtLabel =
    createdAt && !Number.isNaN(createdAt.getTime())
      ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(createdAt)
      : "Tidak tersedia";

  return (
    <>
      <div className="overflow-x-auto rounded-md border">
        <Table aria-label={`Direktori ${entityLabel}`}>
          <TableHeader>
            <TableRow>
              <TableHead>{entityLabel}</TableHead>
              <TableHead>{identifierLabel}</TableHead>
              <TableHead>Kabupaten/Kota</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-36 text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  role="status"
                  className="h-24 text-center text-muted-foreground"
                >
                  Memuat direktori...
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell colSpan={5} role="alert" className="h-24 text-center text-destructive">
                  Direktori gagal dimuat. Coba muat ulang halaman.
                </TableCell>
              </TableRow>
            ) : items.length ? (
              items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="min-w-52 font-medium">{item.name}</TableCell>
                  <TableCell>{item.identifier || "Belum tersedia"}</TableCell>
                  <TableCell>
                    {regionNames.get(item.regionId) ?? "Wilayah belum tersedia"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">Terverifikasi</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setSelectedItem(item)}>
                      <Eye className="mr-2 h-4 w-4" />
                      Lihat detail
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog
        open={Boolean(selectedItem)}
        onOpenChange={(open) => {
          if (!open) setSelectedItem(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detail {entityLabel}</DialogTitle>
            <DialogDescription>
              Informasi {entityLabel.toLowerCase()} resmi terverifikasi AFP Sulsel.
            </DialogDescription>
          </DialogHeader>
          {selectedItem && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                <h3 className="text-base font-semibold">{selectedItem.name}</h3>
                <Badge variant="secondary">Terverifikasi</Badge>
              </div>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                <DetailField label={identifierLabel} value={selectedItem.identifier} />
                <DetailField
                  label="Kabupaten/Kota"
                  value={regionNames.get(selectedItem.regionId)}
                />
                <DetailField label="Alamat" value={selectedItem.address} />
                <DetailField label="Telepon" value={selectedItem.phone} />
                <DetailField label="Email" value={selectedItem.email} />
                <DetailField label="Terdaftar sejak" value={createdAtLabel} />
              </dl>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
