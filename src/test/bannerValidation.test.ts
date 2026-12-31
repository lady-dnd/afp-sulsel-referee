import { describe, expect, it } from "vitest";
import { getBannerFormError, type BannerValidationInput } from "@/lib/banner-validation";

const validForm = (): BannerValidationInput => ({
  title: "Pengumuman turnamen",
  summary: "Pendaftaran telah dibuka.",
  category: "official",
  sponsor_label: "",
  placements: ["home"],
  start_at: "",
  end_at: "",
  priority: 100,
  cta_label: "Daftar",
  cta_url: "/events",
  is_popup: false,
  popup_frequency_hours: 24,
});

describe("banner form validation", () => {
  it("accepts internal paths and secure external links", () => {
    expect(getBannerFormError(validForm())).toBeNull();
    expect(getBannerFormError({ ...validForm(), cta_url: "https://example.org/info" })).toBeNull();
  });

  it("requires the CTA label and destination together", () => {
    expect(getBannerFormError({ ...validForm(), cta_url: "" })).toMatch(/bersama-sama/);
  });

  it("rejects unsafe CTA destinations", () => {
    expect(getBannerFormError({ ...validForm(), cta_url: "javascript:alert(1)" })).toMatch(/HTTPS/);
    expect(getBannerFormError({ ...validForm(), cta_url: "//example.org" })).toMatch(/HTTPS/);
  });

  it("requires a valid publication window and sponsor name", () => {
    expect(getBannerFormError({ ...validForm(), start_at: "2026-12-31T10:00", end_at: "2026-12-31T09:00" })).toMatch(/setelah waktu mulai/);
    expect(getBannerFormError({ ...validForm(), category: "sponsorship" })).toMatch(/Nama sponsor wajib/);
  });

  it("rejects unsupported or oversized images", () => {
    const unsupported = new File(["data"], "banner.svg", { type: "image/svg+xml" });
    expect(getBannerFormError(validForm(), [unsupported])).toMatch(/JPG, PNG, atau WebP/);
    const oversized = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "banner.png", { type: "image/png" });
    expect(getBannerFormError(validForm(), [oversized])).toMatch(/maksimal 10 MB/);
  });
});