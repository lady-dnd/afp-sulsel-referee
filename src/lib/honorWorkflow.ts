export type HonorWorkflowStatus = "draft" | "submitted" | "verified" | "rejected" | "disbursed";

export interface BankAccountDetails {
  bank_name: string | null | undefined;
  bank_account_number: string | null | undefined;
  bank_account_holder: string | null | undefined;
}

const allowedHonorTransitions: Record<HonorWorkflowStatus, readonly HonorWorkflowStatus[]> = {
  draft: ["submitted"],
  submitted: ["verified", "rejected"],
  verified: ["disbursed"],
  rejected: [],
  disbursed: [],
};

export function isValidHonorTransition(
  currentStatus: string,
  nextStatus: HonorWorkflowStatus,
): boolean {
  return (allowedHonorTransitions as Record<string, readonly HonorWorkflowStatus[]>)[currentStatus]?.includes(nextStatus) ?? false;
}

export function calculateHonorTotal(honors: readonly { amount: number }[]): number {
  return honors.reduce((total, honor) => total + (Number.isFinite(honor.amount) ? honor.amount : 0), 0);
}

export function isBankAccountComplete(account: BankAccountDetails): boolean {
  return Boolean(
    account.bank_name?.trim() &&
      account.bank_account_holder?.trim() &&
      isValidBankAccountNumber(account.bank_account_number),
  );
}

export function isValidBankAccountNumber(value: string | null | undefined): boolean {
  return Boolean(value && /^\d{6,20}$/.test(value));
}

export function normalizeAccountHolderName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");
}

export function accountHolderMatchesReferee(accountHolder: string, refereeName: string): boolean {
  const normalizedHolder = normalizeAccountHolderName(accountHolder);
  return Boolean(normalizedHolder && normalizedHolder === normalizeAccountHolderName(refereeName));
}

export function formatHonorAmount(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function canDisburseHonor(
  role: string | null | undefined,
  userRegionId: string | null | undefined,
  eventRegionId: string | null | undefined,
): boolean {
  if (role === "admin_provinsi") return true;
  return Boolean(
    role === "admin_kab_kota" &&
      userRegionId &&
      eventRegionId &&
      userRegionId === eventRegionId,
  );
}