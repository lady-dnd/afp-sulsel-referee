import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(`${process.cwd()}/${path}`, "utf8");

describe("banner and announcement module", () => {
  it("provides private banner storage and approval RPC contracts", () => {
    const migration = read("database/migrations/202612311600_banner_announcements.sql");
    expect(migration).toContain("public.app_banners");
    expect(migration).toContain("'app-banners'");
    expect(migration).toContain("public = false");
    expect(migration).toContain("get_active_banners");
    expect(migration).toContain("submit_banner_for_review");
    expect(migration).toContain("review_banner");
    expect(migration).toContain("record_banner_metric");
    const dismissMigration = read("database/migrations/202612311800_add_banner_dismiss_metrics.sql");
    expect(dismissMigration).toContain("dismissals bigint");
    expect(dismissMigration).toContain("p_metric = 'dismiss'");
    const userStateMigration = read("database/migrations/202612311900_add_banner_popup_user_state.sql");
    expect(userStateMigration).toContain("app_banner_interactions");
    expect(userStateMigration).toContain("get_banner_popup_last_seen");
  });

  it("uses direct approval for provincial admins and submission for restricted roles", () => {
    const route = read("src/routes/admin.banners.tsx");
    expect(route).toContain("Tayang Langsung");
    expect(route).toContain("Ajukan Penerbitan");
    expect(route).toContain("const directPublish = !editingBanner && canPublishDirect && submitForReview");
    expect(route).toContain("await submitBanner.mutateAsync(saved.id)");
    expect(route).toContain("await reviewBanner.mutateAsync({ bannerId: saved.id, decision: \"approved\" })");
    expect(route).toContain("Tolak pengajuan");
    expect(route).toContain("Simpan Perubahan");
  });

  it("renders banners on public and authenticated target slots", () => {
    expect(read("src/routes/index.tsx")).toContain('placement="home"');
    expect(read("src/routes/dashboard.tsx")).toContain('placement="dashboard"');
    expect(read("src/routes/referee.index.tsx")).toContain('placement="dashboard"');
    expect(read("src/routes/evaluations.index.tsx")).toContain('placement="dashboard"');
    expect(read("src/routes/events.index.tsx")).toContain('placement="events"');
    expect(read("src/routes/events.$id.index.tsx")).toContain('placement="events"');
    expect(read("src/routes/referee.learning.index.tsx")).toContain('placement="learning"');
  });

  it("serves private banner media only through an active banner route", () => {
    const route = read("src/routes/api/public/banner-media.$.ts");
    expect(route).toContain(".eq(\"approval_status\", \"approved\")");
    expect(route).toContain(".in(\"status\", [\"active\", \"scheduled\"])");
    expect(route).toContain(".eq(\"target_all\", true)");
    expect(route).toContain("from(\"app-banners\")");
  });

  it("documents the banner form and keeps server-side access boundaries", () => {
    const route = read("src/routes/admin.banners.tsx");
    const validation = read("src/lib/banner-validation.ts");
    const migration = read("database/migrations/202612312000_harden_banner_access_and_workflow.sql");
    expect(route).toContain("Pilih satu atau lebih halaman tempat banner akan muncul.");
    expect(validation).toContain("Waktu selesai harus setelah waktu mulai.");
    expect(validation).toContain("Tautan harus berupa alamat HTTPS atau path internal");
    expect(migration).toContain("enforce_app_banner_write_boundaries");
    expect(migration).toContain("banner_audience_matches");
    expect(migration).toContain("AUTHENTICATED_METRICS_ONLY");
  });

  it("adds the banner menu to desktop and mobile navigation", () => {
    expect(read("src/components/layout/DesktopSidebar.tsx")).toContain("Banner & Pengumuman");
    expect(read("src/components/layout/MobileNav.tsx")).toContain("Banner & Pengumuman");
  });
});
