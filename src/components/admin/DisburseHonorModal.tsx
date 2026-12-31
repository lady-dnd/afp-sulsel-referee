import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatHonorAmount } from "@/lib/honorWorkflow";

export interface DisbursementFormValues {
  transferDate: string;
  transferReference: string;
  proofFile: File;
  notes: string;
}

interface DisburseHonorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  honor: {
    amount: number;
    referee?: {
      full_name?: string | null;
      bank_name?: string | null;
      bank_account_number?: string | null;
      bank_account_holder?: string | null;
    } | null;
  } | null;
  isPending: boolean;
  onSubmit: (values: DisbursementFormValues) => Promise<void>;
}

function localDateValue(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function DisburseHonorModal({
  open,
  onOpenChange,
  honor,
  isPending,
  onSubmit,
}: DisburseHonorModalProps) {
  const [transferDate, setTransferDate] = useState(localDateValue);
  const [transferReference, setTransferReference] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setTransferDate(localDateValue());
    setTransferReference("");
    setProofFile(null);
    setProofError(null);
    setNotes("");
  }, [open]);

  const handleFileChange = (file: File | null) => {
    if (
      file &&
      (!("application/pdf,image/jpeg,image/png".split(",").includes(file.type)) ||
        file.size > 10 * 1024 * 1024)
    ) {
      setProofFile(null);
      setProofError("Pilih PDF, JPG, atau PNG berukuran maksimal 10 MB.");
      return;
    }
    setProofFile(file);
    setProofError(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Proses pencairan honor</DialogTitle>
          <DialogDescription>Catat rincian transfer dan unggah bukti pembayaran.</DialogDescription>
        </DialogHeader>
        {honor && (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!proofFile) return;
              void onSubmit({ transferDate, transferReference: transferReference.trim(), proofFile, notes: notes.trim() });
            }}
          >
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p className="font-semibold">{honor.referee?.full_name || "Wasit"}</p>
              <p>{honor.referee?.bank_name || "Bank belum tersedia"} · {honor.referee?.bank_account_number || "-"}</p>
              <p>{honor.referee?.bank_account_holder || "Nama pemilik belum tersedia"}</p>
              <p className="mt-2 font-semibold">{formatHonorAmount(honor.amount)}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="transfer-date">Tanggal transfer</Label>
              <DateInput id="transfer-date" value={transferDate} onChange={setTransferDate} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="transfer-reference">Referensi transfer</Label>
              <Input id="transfer-reference" value={transferReference} onChange={(event) => setTransferReference(event.target.value)} maxLength={120} autoComplete="off" placeholder="Nomor, URL, atau ID transaksi" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="transfer-proof">Bukti transfer (PDF/JPG/PNG, maks. 10 MB)</Label>
              <Input
                id="transfer-proof"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
              />
              <p className="text-xs text-muted-foreground">Opsional jika nomor referensi transfer sudah dicatat.</p>
              {proofError && <p className="text-sm text-destructive" role="alert">{proofError}</p>}
              {proofFile && <p className="text-xs text-muted-foreground">{proofFile.name}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="disbursement-notes">Catatan admin</Label>
              <Textarea id="disbursement-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>Batal</Button>
              <Button type="submit" disabled={isPending || !transferReference.trim() || !transferDate || !notes.trim()}>
                {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                Catat pencairan
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}