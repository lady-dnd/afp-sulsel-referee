// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ImageUpload } from "@/components/ui/image-upload";

function source(relativePath: string) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

describe("registration stability contracts", () => {
  it("keeps same-user auth refresh silent and refreshProfile supports silent mode", () => {
    const authSource = source("../contexts/AuthContext.tsx");
    expect(authSource).toContain("useCallback(async (nextSession: Session | null, options?: { silent?: boolean })");
    expect(authSource).toContain("event === \"TOKEN_REFRESHED\"");
    expect(authSource).toContain("refreshProfile(options?: { silent?: boolean })");
    expect(authSource).toContain("if (!silent) setIsLoading(true)");
  });

  it("does not persist data URLs in the onboarding localStorage draft", () => {
    const onboardingSource = source("../routes/profile.complete.tsx");
    expect(onboardingSource).toContain("isDataUrl(formData.profilePhoto) ? null : formData.profilePhoto");
    expect(onboardingSource).toContain("isDataUrl(formData.licensePhoto) ? null : formData.licensePhoto");
    expect(onboardingSource).toContain("isDataUrl(formData.ktpPhoto) ? null : formData.ktpPhoto");
    expect(onboardingSource).toContain("isDataUrl(formData.roleDocument) ? null : formData.roleDocument");
  });

  it("persists the next step and restores every role document type", () => {
    const onboardingSource = source("../routes/profile.complete.tsx");
    expect(onboardingSource).toContain("step: nextStep ?? step");
    expect(onboardingSource).toContain("coach_license");
    expect(onboardingSource).toContain("coach_recommendation");
    expect(onboardingSource).toContain("observer_assignment");
    expect(onboardingSource).toContain("player_identity");
    expect(onboardingSource).toContain("birth_certificate");
  });

  it("renders a PDF document card instead of an image", () => {
    render(<ImageUpload value="/private/documents/test.pdf" label="Surat Tugas" onChange={() => undefined} />);
    expect(screen.getByText("Dokumen PDF terpilih")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });

  it("maps the active approval mutation rejection into an in-dialog toast", () => {
    const approvalSource = source("../routes/user-approvals.tsx");
    expect(approvalSource).toContain("code === \"42P10\"");
    expect(approvalSource).toContain("FORBIDDEN_OBSERVER_APPROVAL");
    expect(approvalSource).toContain("FORBIDDEN_REGION_SCOPE");
    expect(approvalSource).toContain("toast({ title: \"Gagal menyetujui\"");
  });
});
