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
    expect(route).toContain("const directPublish = canPublishDirect && submitForReview");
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
    expect(route).toContain("from(\"app-banners\")");
  });

  it("adds the banner menu to desktop and mobile navigation", () => {
    expect(read("src/components/layout/DesktopSidebar.tsx")).toContain("Banner & Pengumuman");
    expect(read("src/components/layout/MobileNav.tsx")).toContain("Banner & Pengumuman");
  });
});
