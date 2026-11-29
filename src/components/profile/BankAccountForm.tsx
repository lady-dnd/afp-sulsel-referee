import { useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useOwnBankAccount, useProfile, useUpdateBankAccount } from "@/hooks/useProfile";
import {
  accountHolderMatchesReferee,
  isBankAccountComplete,
} from "@/lib/honorWorkflow";

const bankOptions = [
  "BCA",
  "BRI",
  "Mandiri",
  "BNI",
  "Bank Sulselbar",
  "BSI",
  "BTN",
  "CIMB Niaga",
  "Permata",
  "Lainnya",
];

export function BankAccountForm() {
  const { data: profile } = useProfile();
  const { data: account, isLoading } = useOwnBankAccount();
  const updateAccount = useUpdateBankAccount();
  const [bankName, setBankName] = useState("");
  const [customBankName, setCustomBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    const storedName = account.bank_name || "";
    setBankName(bankOptions.includes(storedName) ? storedName : storedName ? "Lainnya" : "");
    setCustomBankName(bankOptions.includes(storedName) ? "" : storedName);
    setAccountNumber(account.bank_account_number || "");
    setAccountHolder(account.bank_account_holder || "");
  }, [account]);

  const handleSave = async () => {
    const effectiveBankName = bankName === "Lainnya" ? customBankName.trim() : bankName;
    const details = {
      bank_name: effectiveBankName,
      bank_account_number: accountNumber,
      bank_account_holder: accountHolder.trim(),
    };

    if (!isBankAccountComplete(details)) {
      setFormError("Lengkapi nama bank, nama pemilik, dan nomor rekening 6 sampai 20 digit.");
      return;
    }
    if (!profile?.full_name || !accountHolderMatchesReferee(details.bank_account_holder, profile.full_name)) {
      setFormError("Nama pemilik rekening harus sesuai dengan nama wasit pada profil.");
      return;
    }

    setFormError(null);
    try {
      await updateAccount.mutateAsync(details);
    } catch {
      // The mutation reports the save failure.
    }
  };

  return (
    <section className="border-t border-border p-5 sm:p-7" aria-labelledby="bank-account-heading">
      <div className="mb-4">
        <h3 id="bank-account-heading" className="text-lg font-semibold">Rekening pencairan honor</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Nama pemilik rekening harus sama dengan nama wasit pada profil.
        </p>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground" role="status">Memuat rekening...</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="bank-name">Nama bank</Label>
              <Select value={bankName} onValueChange={setBankName}>
                <SelectTrigger id="bank-name" className="h-11"><SelectValue placeholder="Pilih bank" /></SelectTrigger>
                <SelectContent>
                  {bankOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {bankName === "Lainnya" && (
              <div className="space-y-2">
                <Label htmlFor="custom-bank-name">Nama bank lainnya</Label>
                <Input id="custom-bank-name" value={customBankName} onChange={(event) => setCustomBankName(event.target.value)} maxLength={80} />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="bank-account-number">Nomor rekening</Label>
              <Input
                id="bank-account-number"
                value={accountNumber}
                onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, "").slice(0, 20))}
                inputMode="numeric"
                autoComplete="off"
                maxLength={20}
                placeholder="6-20 digit"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bank-account-holder">Nama pemilik rekening</Label>
              <Input
                id="bank-account-holder"
                value={accountHolder}
                onChange={(event) => setAccountHolder(event.target.value)}
                maxLength={160}
                autoComplete="name"
              />
              {profile?.full_name && <p className="text-xs text-muted-foreground">Nama profil: {profile.full_name}</p>}
            </div>
          </div>
          {formError && (
            <p className="mt-3 flex items-center gap-2 text-sm text-destructive" role="alert">
              <AlertCircle className="h-4 w-4" />{formError}
            </p>
          )}
          <Button className="mt-4" onClick={() => void handleSave()} disabled={updateAccount.isPending}>
            {updateAccount.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Menyimpan...</> : "Simpan rekening"}
          </Button>
        </>
      )}
    </section>
  );
}