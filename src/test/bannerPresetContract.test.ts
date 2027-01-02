import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BANNER_CATEGORY_PRESETS, BANNER_PLACEMENTS, BANNER_IMAGE_GUIDANCE } from "@/lib/banner-presets";

describe("banner presets", () => {
  it("provides a valid default for every category", () => {
    for (const preset of Object.values(BANNER_CATEGORY_PRESETS)) {
      expect(preset.label.length).toBeGreaterThan(0);
      expect(preset.description.length).toBeGreaterThan(0);
      expect(preset.priority).toBeGreaterThanOrEqual(0);
      for (const placement of [...preset.placements, ...preset.optionalPlacements]) {
        expect(BANNER_PLACEMENTS[placement]).toBeDefined();
      }
    }
  });

  it("uses the sponsorship preset for commercial banners", () => {
    expect(BANNER_CATEGORY_PRESETS.sponsorship.placements).toEqual(["home", "events"]);
    expect(BANNER_CATEGORY_PRESETS.sponsorship.isPopup).toBe(false);
    expect(BANNER_CATEGORY_PRESETS.sponsorship.isSponsor).toBe(true);
  });

  it("documents image guidance", () => {
    expect(BANNER_IMAGE_GUIDANCE.desktop).toContain("16:9");
    expect(BANNER_IMAGE_GUIDANCE.mobile).toContain("4:5");
    expect(BANNER_IMAGE_GUIDANCE.maxSizeMb).toBe(10);
  });

  it("normalizes banner uploads and reports storage errors clearly", () => {
    const hook = readFileSync("src/hooks/useAppBanners.ts", "utf8");
    expect(hook).toContain('file.type === "image/jpg" ? "image/jpeg" : file.type');
    expect(hook).toContain('Gagal mengunggah gambar banner');
  });

  it("adds public media and impression session contracts", () => {
    const hook = readFileSync("src/hooks/useAppBanners.ts", "utf8");
    const carousel = readFileSync("src/components/banners/BannerCarousel.tsx", "utf8");
    expect(hook).toContain("/api/public/banner-media/${banner.id}/${variant}");
    expect(hook).toContain("p_placement: placement");
    expect(carousel).toContain("document.visibilityState === \"visible\"");
    expect(carousel).toContain("afp-banner-popup-shown:");
  });
  it("keeps announcement cards bounded and separates detail from automatic popup dismissal", () => {
    const carousel = readFileSync("src/components/banners/BannerCarousel.tsx", "utf8");
    expect(carousel).toContain("line-clamp-2");
    expect(carousel).toContain("line-clamp-4");
    expect(carousel).toContain("Lihat Detail");
    expect(carousel).toContain("const [detailBanner, setDetailBanner]");
    expect(carousel).toContain('recordBannerMetric(popup.id, "dismiss", placement)');
  });

  it("separates homepage sponsor banners from the public event agenda slot", () => {
    const home = readFileSync("src/routes/index.tsx", "utf8");
    const calendar = readFileSync("src/components/home/PublicEventCalendar.tsx", "utf8");
    const carousel = readFileSync("src/components/banners/BannerCarousel.tsx", "utf8");
    expect(home).toContain('mode="non-sponsors"');
    expect(calendar).toContain('mode="sponsors"');
    expect(calendar).toContain('title="Sponsor"');
    expect(calendar).not.toContain("Monthly Event Agenda");
    expect(carousel).toContain('banner.is_sponsor || banner.category === "sponsorship"');
    expect(carousel).toContain("Belum ada sponsor aktif saat ini.");
  });

  it("memoizes filtered rows so media state updates do not restart the loading effect", () => {
    const carousel = readFileSync("src/components/banners/BannerCarousel.tsx", "utf8");
    expect(carousel).toContain("const rows = useMemo(() => mode === \"sponsors\"");
    expect(carousel).toContain("[activeRows, mode]);");
  });

  it("keeps banner management and carousel surfaces within mobile bounds", () => {
    const admin = readFileSync("src/routes/admin.banners.tsx", "utf8");
    const alertDialog = readFileSync("src/components/ui/alert-dialog.tsx", "utf8");
    const carousel = readFileSync("src/components/banners/BannerCarousel.tsx", "utf8");

    expect(admin).toContain("max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)]");
    expect(admin).toContain("grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 lg:grid-cols-5");
    expect(admin).toContain("renderActions(row, true)");
    expect(admin).toContain("formatScheduleRange(row.start_at, row.end_at)");
    expect(alertDialog).toContain("w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)]");
    expect(carousel).toContain("min-h-[320px] w-full flex-1 flex-col");
    expect(carousel).toContain("max-h-[calc(100dvh-2rem)] max-w-[calc(100%-2rem)] overflow-y-auto overscroll-contain");
  });
});
