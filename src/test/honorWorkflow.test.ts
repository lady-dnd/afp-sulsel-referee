import { describe, expect, it } from "vitest";
import {
  accountHolderMatchesReferee,
  calculateHonorTotal,
  canDisburseHonor,
  formatHonorAmount,
  isBankAccountComplete,
  isValidBankAccountNumber,
  isValidHonorTransition,
} from "@/lib/honorWorkflow";

describe("honor workflow", () => {
  it("calculates the total amount without propagating invalid numbers", () => {
    expect(calculateHonorTotal([{ amount: 125000 }, { amount: 275000 }, { amount: Number.NaN }])).toBe(400000);
  });

  it("allows the requested draft-to-disbursement progression", () => {
    expect(isValidHonorTransition("draft", "submitted")).toBe(true);
    expect(isValidHonorTransition("submitted", "verified")).toBe(true);
    expect(isValidHonorTransition("verified", "disbursed")).toBe(true);
  });

  it("rejects skipped, reversed, and terminal-state transitions", () => {
    expect(isValidHonorTransition("draft", "verified")).toBe(false);
    expect(isValidHonorTransition("disbursed", "verified")).toBe(false);
    expect(isValidHonorTransition("rejected", "submitted")).toBe(false);
    expect(isValidHonorTransition("legacy_pending", "disbursed")).toBe(false);
  });

  it("validates complete bank details and account numbers", () => {
    expect(isBankAccountComplete({
      bank_name: "Bank Sulselbar",
      bank_account_number: "1234567890",
      bank_account_holder: "Nama Wasit",
    })).toBe(true);
    expect(isBankAccountComplete({
      bank_name: "Bank Sulselbar",
      bank_account_number: "12345",
      bank_account_holder: "Nama Wasit",
    })).toBe(false);
    expect(isValidBankAccountNumber("12345678901234567890")).toBe(true);
    expect(isValidBankAccountNumber("12A456")).toBe(false);
  });

  it("matches account holder names independent of case and repeated spaces", () => {
    expect(accountHolderMatchesReferee("  BUDI   SANTOSO ", "Budi Santoso")).toBe(true);
    expect(accountHolderMatchesReferee("Nama Orang Lain", "Budi Santoso")).toBe(false);
  });

  it("formats rupiah and scopes regional disbursement permission", () => {
    expect(formatHonorAmount(125000)).toBe("Rp 125.000");
    expect(canDisburseHonor("admin_provinsi", null, null)).toBe(true);
    expect(canDisburseHonor("admin_kab_kota", "region-a", "region-a")).toBe(true);
    expect(canDisburseHonor("admin_kab_kota", "region-a", "region-b")).toBe(false);
    expect(canDisburseHonor("panitia", "region-a", "region-a")).toBe(false);
  });
});