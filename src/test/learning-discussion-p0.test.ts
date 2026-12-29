import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();
const read = (path: string) => readFileSync(`${root}/${path}`, "utf8");

describe("learning and discussion P0 contracts", () => {
  it("authorizes all three admin roles for learning and discussion routes", () => {
    const learning = read("src/routes/admin.learning.tsx");
    const discussion = read("src/routes/admin.discussions.tsx");

    for (const source of [learning, discussion]) {
      expect(source).toContain('"super_admin"');
      expect(source).toContain('"admin_provinsi"');
      expect(source).toContain('"admin_kab_kota"');
    }
  });

  it("validates category and external media in the material form", () => {
    const form = read("src/components/admin/MaterialForm.tsx");

    expect(form).toContain("Kategori wajib dipilih");
    expect(form).toContain("validateHttpsUrl");
    expect(form).toContain("validateVideoUrl");
    expect(form).toContain("thumbnail_url");
    expect(form).toContain("duration_minutes");
  });

  it("mirrors database enforcement for locked replies and moderated fields", () => {
    const primary = read("supabase/migrations/20261230120000_harden_learning_discussion_p0.sql");
    const mirror = read("database/migrations/20261230120000_harden_learning_discussion_p0.sql");

    for (const migration of [primary, mirror]) {
      expect(migration).toContain("trg_guard_locked_discussion_reply");
      expect(migration).toContain("trg_guard_discussion_reply_solution");
      expect(migration).toContain("trg_guard_discussion_topic_moderation_fields");
      expect(migration).toContain("views_count");
      expect(migration).toContain("replies_count");
      expect(migration).toContain("trg_update_discussion_topic_activity");
      expect(migration).toContain("EXECUTE $sql$");
      expect(migration).not.toContain("WHEN views_count > 0");
      expect(migration).toContain("'super_admin'::public.app_role");
    }
  });

  it("allows forum detail members without restricting access to wasit only", () => {
    const detail = read("src/routes/referee.discussions.$id.tsx");

    expect(detail).toContain('"super_admin"');
    expect(detail).toContain('"admin_provinsi"');
    expect(detail).toContain('"panitia"');
    expect(detail).toContain('"wasit"');
  });
});
